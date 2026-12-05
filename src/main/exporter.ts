import { app, BrowserWindow, dialog } from 'electron'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { randomUUID } from 'crypto'
import JSZip from 'jszip'
import {
  AlignmentType,
  Document,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  TabStopType,
  TextRun
} from 'docx'
import * as storage from './storage'
import literataNormal from '../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2?asset'
import literataItalic from '../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-italic.woff2?asset'

export type ExportFormat = 'docx' | 'pdf' | 'epub' | 'markdown'

const EXTENSION: Record<ExportFormat, string> = {
  docx: 'docx',
  pdf: 'pdf',
  epub: 'epub',
  markdown: 'md'
}

const FILTER_NAME: Record<ExportFormat, string> = {
  docx: 'Word document',
  pdf: 'PDF',
  epub: 'EPUB e-book',
  markdown: 'Markdown'
}

// ───────── Document model ─────────

interface Mark {
  type: string
  attrs?: { href?: string }
}

interface DocNode {
  type?: string
  text?: string
  marks?: Mark[]
  attrs?: { level?: number; start?: number }
  content?: DocNode[]
}

interface ExportChapter {
  /** "Chapter 3" */
  label: string
  /** The author's own title, or '' when it is just a default like "Chapter 3". */
  title: string
  /** "Chapter 3" or "Chapter 3: The tide". */
  heading: string
  doc: DocNode
}

interface ExportBook {
  title: string
  author: string
  chapters: ExportChapter[]
  words: number
}

function docText(node: DocNode | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (!node.content) return node.type === 'hardBreak' ? ' ' : ''
  const parts = node.content.map(docText)
  const inline = node.content.every((c) => c.type === 'text' || c.type === 'hardBreak')
  return inline ? parts.join('') : parts.join(' ')
}

const countWords = (node: DocNode): number => docText(node).split(/\s+/).filter(Boolean).length

async function loadExportBook(dir: string): Promise<ExportBook> {
  const meta = await storage.loadBook(dir)
  const chapters: ExportChapter[] = []
  let words = 0
  for (const [i, c] of meta.chapters.entries()) {
    const doc = ((await storage.loadChapter(dir, c.id)) as DocNode | null) ?? { type: 'doc' }
    const label = `Chapter ${i + 1}`
    const raw = (c.title ?? '').trim()
    const title = raw && !/^chapter\s+\d+$/i.test(raw) ? raw : ''
    chapters.push({ label, title, heading: title ? `${label}: ${title}` : label, doc })
    words += countWords(doc)
  }
  return {
    title: (meta.title ?? '').trim() || 'Untitled book',
    author: (meta.author ?? '').trim(),
    chapters,
    words
  }
}

// ───────── HTML (PDF and EPUB) ─────────

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const safeHref = (href: string | undefined): string | null =>
  href && /^(https?:|mailto:)/i.test(href) ? href : null

function inlineHtml(nodes: DocNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '<br/>'
      if (n.type !== 'text') return inlineHtml(n.content)
      let out = esc(n.text ?? '')
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') out = `<strong>${out}</strong>`
        else if (m.type === 'italic') out = `<em>${out}</em>`
        else if (m.type === 'underline') out = `<u>${out}</u>`
        else if (m.type === 'strike') out = `<s>${out}</s>`
        else if (m.type === 'code') out = `<code>${out}</code>`
        else if (m.type === 'link') {
          const href = safeHref(m.attrs?.href)
          if (href) out = `<a href="${esc(href)}">${out}</a>`
        }
      }
      return out
    })
    .join('')
}

function blocksHtml(nodes: DocNode[] = []): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'paragraph': {
          const inner = inlineHtml(n.content)
          return inner ? `<p>${inner}</p>` : ''
        }
        case 'heading': {
          // Chapter titles are <h2>, so headings written inside a chapter sit below them.
          const level = Math.min(6, (n.attrs?.level ?? 1) + 2)
          return `<h${level}>${inlineHtml(n.content)}</h${level}>`
        }
        case 'blockquote':
          return `<blockquote>${blocksHtml(n.content)}</blockquote>`
        case 'horizontalRule':
          return '<hr class="scene"/>'
        case 'bulletList':
          return `<ul>${blocksHtml(n.content)}</ul>`
        case 'orderedList': {
          const start = n.attrs?.start && n.attrs.start !== 1 ? ` start="${n.attrs.start}"` : ''
          return `<ol${start}>${blocksHtml(n.content)}</ol>`
        }
        case 'listItem':
          return `<li>${blocksHtml(n.content)}</li>`
        case 'codeBlock':
          return `<pre><code>${esc(docText(n))}</code></pre>`
        default:
          return blocksHtml(n.content)
      }
    })
    .join('\n')
}

function chapterHtml(c: ExportChapter): string {
  return `<header><p class="label">${esc(c.label)}</p>${c.title ? `<h2>${esc(c.title)}</h2>` : ''}</header>\n${blocksHtml(c.doc.content)}`
}

// ───────── Markdown ─────────

const escMd = (s: string): string => s.replace(/([\\`*_[\]<])/g, '\\$1')

/** Stops a paragraph that starts like "# ", "> ", "- " or "1. " from turning into markup. */
const escapeLineStart = (t: string): string =>
  t
    .replace(/^(\s{0,3})(#{1,6}(?=\s)|>|[-+](?=\s))/, '$1\\$2')
    .replace(/^(\s{0,3}\d+)([.)])(?=\s)/, '$1\\$2')

function inlineMd(nodes: DocNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '  \n'
      if (n.type !== 'text') return inlineMd(n.content)
      const raw = n.text ?? ''
      const isCode = (n.marks ?? []).some((m) => m.type === 'code')
      // Marks must hug the words, so keep any outer spaces outside them.
      const [, lead, core, trail] = raw.match(/^(\s*)([\s\S]*?)(\s*)$/)!
      if (!core) return raw
      let out = isCode ? `\`${core}\`` : escMd(core)
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') out = `**${out}**`
        else if (m.type === 'italic') out = `*${out}*`
        else if (m.type === 'strike') out = `~~${out}~~`
        else if (m.type === 'link') {
          const href = safeHref(m.attrs?.href)
          if (href) out = `[${out}](${href})`
        }
      }
      return lead + out + trail
    })
    .join('')
}

function blocksMd(nodes: DocNode[] = []): string {
  const out: string[] = []
  for (const n of nodes) {
    switch (n.type) {
      case 'paragraph': {
        const t = inlineMd(n.content)
        if (t.trim()) out.push(escapeLineStart(t))
        break
      }
      case 'heading':
        out.push(`${'#'.repeat(Math.min(6, (n.attrs?.level ?? 1) + 2))} ${inlineMd(n.content)}`)
        break
      case 'blockquote':
        out.push(
          blocksMd(n.content)
            .split('\n')
            .map((l) => (l ? `> ${l}` : '>'))
            .join('\n')
        )
        break
      case 'horizontalRule':
        out.push('* * *')
        break
      case 'bulletList':
      case 'orderedList': {
        const start = n.attrs?.start ?? 1
        const items = (n.content ?? []).map((li, i) => {
          const marker = n.type === 'bulletList' ? '-' : `${start + i}.`
          const [first, ...rest] = blocksMd(li.content).split('\n')
          const pad = ' '.repeat(marker.length + 1)
          return [`${marker} ${first}`, ...rest.map((l) => (l ? pad + l : l))].join('\n')
        })
        out.push(items.join('\n'))
        break
      }
      case 'codeBlock':
        out.push('```\n' + docText(n) + '\n```')
        break
      default: {
        const inner = blocksMd(n.content)
        if (inner) out.push(inner)
      }
    }
  }
  return out.join('\n\n')
}

function buildMarkdown(book: ExportBook): Buffer {
  const parts = [`# ${escMd(book.title)}`]
  if (book.author) parts.push(`*by ${escMd(book.author)}*`)
  for (const c of book.chapters) {
    parts.push(`## ${escMd(c.heading)}`)
    const body = blocksMd(c.doc.content)
    if (body) parts.push(body)
  }
  return Buffer.from(parts.join('\n\n') + '\n', 'utf8')
}

// ───────── DOCX (standard manuscript format) ─────────

function docxInline(nodes: DocNode[] = [], forceBold = false): TextRun[] {
  const runs: TextRun[] = []
  for (const n of nodes) {
    if (n.type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }))
    } else if (n.type === 'text') {
      const marks = new Set((n.marks ?? []).map((m) => m.type))
      runs.push(
        new TextRun({
          text: n.text ?? '',
          bold: forceBold || marks.has('bold') || undefined,
          italics: marks.has('italic') || undefined,
          strike: marks.has('strike') || undefined,
          underline: marks.has('underline') ? {} : undefined,
          font: marks.has('code') ? 'Courier New' : undefined
        })
      )
    } else {
      runs.push(...docxInline(n.content, forceBold))
    }
  }
  return runs
}

const DOUBLE = { line: 480 }
const HALF_INCH = 720

function docxChapter(c: ExportChapter): Paragraph[] {
  const out: Paragraph[] = []
  // Manuscript convention: a chapter opens a third of the way down a fresh page.
  out.push(
    new Paragraph({
      children: [new TextRun({ text: c.label, bold: true })],
      alignment: AlignmentType.CENTER,
      pageBreakBefore: true,
      spacing: { before: 2880, after: c.title ? 120 : 480 }
    })
  )
  if (c.title) {
    out.push(
      new Paragraph({
        children: [new TextRun({ text: c.title, bold: true })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 480 }
      })
    )
  }

  let indentNext = false
  const walk = (nodes: DocNode[] = [], quote = false): void => {
    for (const n of nodes) {
      switch (n.type) {
        case 'paragraph': {
          const runs = docxInline(n.content)
          if (runs.length === 0) break
          out.push(
            new Paragraph({
              children: runs,
              spacing: DOUBLE,
              indent: quote
                ? { left: HALF_INCH, right: HALF_INCH }
                : { firstLine: indentNext ? HALF_INCH : 0 }
            })
          )
          if (!quote) indentNext = true
          break
        }
        case 'heading':
          out.push(
            new Paragraph({
              children: docxInline(n.content, true),
              alignment: AlignmentType.CENTER,
              spacing: { ...DOUBLE, before: 240 }
            })
          )
          indentNext = false
          break
        case 'blockquote':
          walk(n.content, true)
          break
        case 'horizontalRule':
          out.push(
            new Paragraph({
              children: [new TextRun('#')],
              alignment: AlignmentType.CENTER,
              spacing: DOUBLE
            })
          )
          indentNext = false
          break
        case 'bulletList':
        case 'orderedList':
          for (const [i, li] of (n.content ?? []).entries()) {
            const runs = docxInline(li.content?.flatMap((p) => p.content ?? []))
            const prefix = n.type === 'orderedList' ? `${(n.attrs?.start ?? 1) + i}. ` : ''
            out.push(
              new Paragraph({
                children: [...(prefix ? [new TextRun(prefix)] : []), ...runs],
                bullet: n.type === 'bulletList' ? { level: 0 } : undefined,
                indent: n.type === 'orderedList' ? { left: HALF_INCH } : undefined,
                spacing: DOUBLE
              })
            )
          }
          indentNext = false
          break
        case 'codeBlock':
          out.push(
            new Paragraph({
              children: [new TextRun({ text: docText(n), font: 'Courier New' })],
              spacing: DOUBLE
            })
          )
          break
        default:
          walk(n.content, quote)
      }
    }
  }
  walk(c.doc.content)
  return out
}

async function buildDocx(book: ExportBook): Promise<Buffer> {
  const surname = book.author.split(/\s+/).filter(Boolean).pop() ?? ''
  const rounded = Math.max(100, Math.round(book.words / 100) * 100)

  const titlePage = [
    new Paragraph({
      children: [
        new TextRun({
          children: [book.author, new Tab(), `About ${rounded.toLocaleString('en-US')} words`]
        })
      ],
      tabStops: [{ type: TabStopType.RIGHT, position: 9360 }]
    }),
    new Paragraph({
      children: [new TextRun({ text: book.title.toUpperCase(), bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 4320, after: 240 }
    }),
    ...(book.author
      ? [
          new Paragraph({
            children: [new TextRun(`by ${book.author}`)],
            alignment: AlignmentType.CENTER
          })
        ]
      : [])
  ]

  const header = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            children: [
              `${surname ? `${surname} / ` : ''}${book.title.toUpperCase()} / `,
              PageNumber.CURRENT
            ]
          })
        ]
      })
    ]
  })

  const doc = new Document({
    title: book.title,
    creator: book.author || undefined,
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
          }
        },
        headers: { default: header, first: new Header({ children: [new Paragraph('')] }) },
        children: [...titlePage, ...book.chapters.flatMap(docxChapter)]
      }
    ]
  })
  return Packer.toBuffer(doc)
}

// ───────── EPUB ─────────

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; margin: 0 5%; }
p { margin: 0; text-indent: 1.4em; }
header { margin: 3em 0 2em; text-align: center; page-break-before: always; }
header .label { margin: 0; text-indent: 0; font-size: 0.8em; letter-spacing: 0.15em; text-transform: uppercase; }
h1, h2 { font-weight: normal; margin: 0.4em 0; }
h2 + p, header + p, hr + p, blockquote p, li p { text-indent: 0; }
h3, h4, h5, h6 { text-align: center; font-weight: bold; }
blockquote { margin: 1em 1.5em; font-style: italic; }
hr.scene { border: 0; text-align: center; margin: 1.4em 0; }
hr.scene::after { content: "*   *   *"; }
.titlepage { text-align: center; margin-top: 30%; }
.titlepage .by { text-indent: 0; margin-top: 1em; }
pre { white-space: pre-wrap; }
`

const xhtml = (title: string, body: string): string => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>
`

async function buildEpub(book: ExportBook): Promise<Buffer> {
  const id = `urn:uuid:${randomUUID()}`
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  const zip = new JSZip()
  const addFile = (path: string, data: string, options: JSZip.JSZipFileOptions = {}): void => {
    zip.file(path, data, { createFolders: false, ...options })
  }
  // The mimetype entry must come first and be stored uncompressed.
  addFile('mimetype', 'application/epub+zip', { compression: 'STORE' })
  addFile(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`
  )

  const names = book.chapters.map((_, i) => `chapter-${String(i + 1).padStart(3, '0')}.xhtml`)
  addFile('OEBPS/style.css', EPUB_CSS)
  addFile(
    'OEBPS/title.xhtml',
    xhtml(
      book.title,
      `<section class="titlepage"><h1>${esc(book.title)}</h1>${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}</section>`
    )
  )
  book.chapters.forEach((c, i) => {
    addFile(`OEBPS/${names[i]}`, xhtml(c.heading, `<section>\n${chapterHtml(c)}\n</section>`))
  })
  addFile(
    'OEBPS/nav.xhtml',
    xhtml(
      'Contents',
      `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${book.chapters
        .map((c, i) => `<li><a href="${names[i]}">${esc(c.heading)}</a></li>`)
        .join('')}</ol></nav>`
    )
  )
  addFile(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">${id}</dc:identifier>
    <dc:title>${esc(book.title)}</dc:title>
    <dc:language>en</dc:language>
${book.author ? `    <dc:creator>${esc(book.author)}</dc:creator>\n` : ''}    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="style.css" media-type="text/css"/>
    <item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>
${names.map((n, i) => `    <item id="c${i + 1}" href="${n}" media-type="application/xhtml+xml"/>`).join('\n')}
  </manifest>
  <spine>
    <itemref idref="title"/>
${names.map((_, i) => `    <itemref idref="c${i + 1}"/>`).join('\n')}
  </spine>
</package>
`
  )
  return zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip' })
}

// ───────── PDF (6 x 9 in book layout) ─────────

function pdfHtml(book: ExportBook): string {
  const fontNormal = pathToFileURL(literataNormal).href
  const fontItalic = pathToFileURL(literataItalic).href
  const chapters = book.chapters
    .map((c) => `<section class="chapter">\n${chapterHtml(c)}\n</section>`)
    .join('\n')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src file:"/>
<title>${esc(book.title)}</title>
<style>
@font-face { font-family: 'Literata'; src: url('${fontNormal}') format('woff2'); font-weight: 200 900; font-style: normal; }
@font-face { font-family: 'Literata'; src: url('${fontItalic}') format('woff2'); font-weight: 200 900; font-style: italic; }
@page { size: 6in 9in; margin: 0.8in 0.7in 0.9in; @bottom-center { content: counter(page); font: 9pt 'Literata', serif; color: #555; } }
@page :first { @bottom-center { content: none; } }
html { font-family: 'Literata', Georgia, serif; font-size: 10.5pt; line-height: 1.5; color: #111; }
body { margin: 0; text-align: justify; hyphens: auto; orphans: 3; widows: 3; }
p { margin: 0; text-indent: 1.4em; }
.titlepage { height: 7.2in; display: flex; flex-direction: column; justify-content: center; text-align: center; }
.titlepage h1 { font-size: 26pt; font-weight: 400; line-height: 1.15; margin: 0; }
.titlepage .by { margin-top: 1.2em; text-indent: 0; font-style: italic; }
.chapter { break-before: page; }
.chapter header { margin: 1.4in 0 0.5in; text-align: center; }
.chapter header .label { margin: 0; text-indent: 0; font-size: 8.5pt; letter-spacing: 0.22em; text-transform: uppercase; color: #555; }
.chapter header h2 { margin: 0.4em 0 0; font-size: 19pt; font-weight: 400; line-height: 1.2; }
.chapter header + p, hr.scene + p, h3 + p, h4 + p, blockquote p, li p { text-indent: 0; }
a { color: inherit; }
h3, h4, h5, h6 { text-align: center; font-weight: 600; margin: 1.4em 0 0.6em; break-after: avoid; }
blockquote { margin: 1em 1.4em; font-style: italic; }
hr.scene { border: 0; margin: 1em 0; text-align: center; height: 1em; }
hr.scene::after { content: '*  *  *'; color: #555; }
pre { white-space: pre-wrap; font-size: 9pt; }
</style></head>
<body>
<section class="titlepage"><h1>${esc(book.title)}</h1>${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}</section>
${chapters}
</body></html>`
}

async function buildPdf(book: ExportBook): Promise<Buffer> {
  const workDir = await fs.mkdtemp(join(tmpdir(), 'quire-pdf-'))
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    const file = join(workDir, 'book.html')
    await fs.writeFile(file, pdfHtml(book), 'utf8')
    await win.loadFile(file)
    // Wait for the bundled font before laying out pages (but never hang on it).
    await Promise.race([
      win.webContents.executeJavaScript('document.fonts.ready.then(() => true)'),
      new Promise((resolve) => setTimeout(resolve, 8000))
    ])
    return await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })
  } finally {
    win.destroy()
    await fs.rm(workDir, { recursive: true, force: true })
  }
}

// ───────── Entry point ─────────

export async function exportBook(
  parent: BrowserWindow | null,
  dir: string,
  format: ExportFormat
): Promise<{ path: string } | null> {
  const book = await loadExportBook(dir)
  const ext = EXTENSION[format]
  const safeName = book.title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled book'

  const options = {
    title: `Export as ${FILTER_NAME[format]}`,
    defaultPath: join(app.getPath('documents'), `${safeName}.${ext}`),
    filters: [{ name: FILTER_NAME[format], extensions: [ext] }]
  }
  const res = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)
  if (res.canceled || !res.filePath) return null
  const path = res.filePath.toLowerCase().endsWith(`.${ext}`)
    ? res.filePath
    : `${res.filePath}.${ext}`

  const data =
    format === 'docx'
      ? await buildDocx(book)
      : format === 'pdf'
        ? await buildPdf(book)
        : format === 'epub'
          ? await buildEpub(book)
          : buildMarkdown(book)
  await fs.writeFile(path, data)
  return { path }
}
