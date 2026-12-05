// Builds every export format from a plain in-memory book. This module has no Node or
// Electron dependencies, so the desktop app and the web app share it.
import JSZip from 'jszip'
import {
  AlignmentType,
  Document,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  TabStopType,
  TextRun
} from 'docx'
import { getBookFont } from './fonts'
import type { CoverSettings, TypographySettings, WatermarkSettings } from './types'

export type ExportFormat = 'docx' | 'pdf' | 'epub' | 'markdown'

export const EXTENSION: Record<ExportFormat, string> = {
  docx: 'docx',
  pdf: 'pdf',
  epub: 'epub',
  markdown: 'md'
}

export const MIME: Record<ExportFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  markdown: 'text/markdown'
}

// ───────── Document model ─────────

export interface Mark {
  type: string
  attrs?: {
    href?: string
    color?: string
    fontFamily?: string
    fontSize?: string
  }
}

export interface DocNode {
  type?: string
  text?: string
  marks?: Mark[]
  attrs?: {
    level?: number
    start?: number
    src?: string
    alt?: string
    caption?: string
    width?: 'small' | 'medium' | 'full' | string
    align?: 'left' | 'center' | 'right' | string
    textAlign?: 'left' | 'center' | 'right' | 'justify' | string
  }
  content?: DocNode[]
}

export interface ExportChapter {
  /** "Chapter 3" */
  label: string
  /** The author's own title, or '' when it is just a default like "Chapter 3". */
  title: string
  /** "Chapter 3" or "Chapter 3: The tide". */
  heading: string
  doc: DocNode
}

export interface ExportBook {
  title: string
  author: string
  cover?: CoverSettings
  watermark?: WatermarkSettings
  typography?: TypographySettings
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

/** The parts of a book's metadata the exporters need. */
export interface BookLike {
  title?: string
  author?: string
  cover?: CoverSettings
  watermark?: WatermarkSettings
  typography?: TypographySettings
  chapters: { id: string; title?: string }[]
}

export async function buildExportBook(
  meta: BookLike,
  loadChapter: (id: string) => Promise<unknown | null>
): Promise<ExportBook> {
  const chapters: ExportChapter[] = []
  let words = 0
  for (const [i, c] of meta.chapters.entries()) {
    const doc = ((await loadChapter(c.id)) as DocNode | null) ?? { type: 'doc' }
    const label = `Chapter ${i + 1}`
    const raw = (c.title ?? '').trim()
    const title = raw && !/^chapter\s+\d+$/i.test(raw) ? raw : ''
    chapters.push({ label, title, heading: title ? `${label}: ${title}` : label, doc })
    words += countWords(doc)
  }
  return {
    title: (meta.title ?? '').trim() || 'Untitled book',
    author: (meta.author ?? '').trim(),
    cover: meta.cover,
    watermark: meta.watermark,
    typography: meta.typography,
    chapters,
    words
  }
}

// ───────── Data-URL image helpers ─────────

interface ParsedImage {
  mime: string
  ext: string
  bytes: Uint8Array
}

function parseDataUrl(src: string | undefined): ParsedImage | null {
  if (!src) return null
  const m = src.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/)
  if (!m) return null
  const mime = m[1].toLowerCase()
  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp'
  }
  const ext = extMap[mime]
  if (!ext) return null
  const bin = atob(m[2].replace(/\s+/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { mime, ext, bytes }
}

// ───────── HTML (PDF and EPUB) ─────────

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const safeHref = (href: string | undefined): string | null =>
  href && /^(https?:|mailto:)/i.test(href) ? href : null

const safeCssValue = (v: string | undefined): string | null =>
  v && /^[a-zA-Z0-9\s,'"#().,%-]+$/.test(v) ? v : null

function inlineHtml(nodes: DocNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === 'hardBreak') return '<br/>'
      if (n.type !== 'text') return inlineHtml(n.content)
      let out = esc(n.text ?? '')
      const styles: string[] = []
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') out = `<strong>${out}</strong>`
        else if (m.type === 'italic') out = `<em>${out}</em>`
        else if (m.type === 'underline') out = `<u>${out}</u>`
        else if (m.type === 'strike') out = `<s>${out}</s>`
        else if (m.type === 'code') out = `<code>${out}</code>`
        else if (m.type === 'highlight') {
          const c = safeCssValue(m.attrs?.color)
          out = `<mark${c ? ` style="background-color:${esc(c)}"` : ''}>${out}</mark>`
        } else if (m.type === 'textStyle') {
          const color = safeCssValue(m.attrs?.color)
          const ff = safeCssValue(m.attrs?.fontFamily)
          const fs = safeCssValue(m.attrs?.fontSize)
          if (color) styles.push(`color:${esc(color)}`)
          if (ff) styles.push(`font-family:${esc(ff)}`)
          if (fs) styles.push(`font-size:${esc(fs)}`)
        } else if (m.type === 'link') {
          const href = safeHref(m.attrs?.href)
          if (href) out = `<a href="${esc(href)}">${out}</a>`
        }
      }
      if (styles.length > 0) {
        out = `<span style="${styles.join(';')}">${out}</span>`
      }
      return out
    })
    .join('')
}

function alignAttr(textAlign: string | undefined): string {
  if (
    textAlign === 'left' ||
    textAlign === 'center' ||
    textAlign === 'right' ||
    textAlign === 'justify'
  ) {
    return ` style="text-align:${textAlign}"`
  }
  return ''
}

type ImageResolver = (src: string) => string

function blocksHtml(nodes: DocNode[] = [], resolveImage: ImageResolver = (s) => s): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'paragraph': {
          const inner = inlineHtml(n.content)
          return inner ? `<p${alignAttr(n.attrs?.textAlign)}>${inner}</p>` : ''
        }
        case 'heading': {
          // Chapter titles are <h2>, so headings written inside a chapter sit below them.
          const level = Math.min(6, (n.attrs?.level ?? 1) + 2)
          return `<h${level}${alignAttr(n.attrs?.textAlign)}>${inlineHtml(n.content)}</h${level}>`
        }
        case 'blockquote':
          return `<blockquote>${blocksHtml(n.content, resolveImage)}</blockquote>`
        case 'horizontalRule':
          return '<hr class="scene"/>'
        case 'bulletList':
          return `<ul>${blocksHtml(n.content, resolveImage)}</ul>`
        case 'orderedList': {
          const start = n.attrs?.start && n.attrs.start !== 1 ? ` start="${n.attrs.start}"` : ''
          return `<ol${start}>${blocksHtml(n.content, resolveImage)}</ol>`
        }
        case 'listItem':
          return `<li>${blocksHtml(n.content, resolveImage)}</li>`
        case 'codeBlock':
          return `<pre><code>${esc(docText(n))}</code></pre>`
        case 'image': {
          const rawSrc = n.attrs?.src
          if (!rawSrc) return ''
          const src = resolveImage(rawSrc)
          const alt = esc(n.attrs?.alt ?? n.attrs?.caption ?? 'Illustration')
          const caption = n.attrs?.caption?.trim()
          const width = n.attrs?.width ?? 'medium'
          const align = n.attrs?.align ?? 'center'
          return `<figure class="illustration size-${esc(String(width))} align-${esc(String(align))}"><img src="${esc(src)}" alt="${alt}"/>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`
        }
        default:
          return blocksHtml(n.content, resolveImage)
      }
    })
    .join('\n')
}

function chapterHtml(c: ExportChapter, resolveImage?: ImageResolver): string {
  return `<header><p class="label">${esc(c.label)}</p>${c.title ? `<h2>${esc(c.title)}</h2>` : ''}</header>\n${blocksHtml(c.doc.content, resolveImage)}`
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
      case 'image': {
        const src = n.attrs?.src
        if (!src) break
        const alt = n.attrs?.alt || n.attrs?.caption || 'Illustration'
        out.push(`![${escMd(alt)}](${src})`)
        if (n.attrs?.caption?.trim()) {
          out.push(`*${escMd(n.attrs.caption.trim())}*`)
        }
        break
      }
      default: {
        const inner = blocksMd(n.content)
        if (inner) out.push(inner)
      }
    }
  }
  return out.join('\n\n')
}

export function chapterToMarkdown(nodes: DocNode[] = []): string {
  return blocksMd(nodes)
}

export function buildMarkdown(book: ExportBook): Uint8Array {
  const parts = [`# ${escMd(book.title)}`]
  if (book.cover?.subtitle) parts.push(`*${escMd(book.cover.subtitle)}*`)
  if (book.author) parts.push(`*by ${escMd(book.author)}*`)
  for (const c of book.chapters) {
    parts.push(`## ${escMd(c.heading)}`)
    const body = blocksMd(c.doc.content)
    if (body) parts.push(body)
  }
  return new TextEncoder().encode(parts.join('\n\n') + '\n')
}

// ───────── DOCX (standard manuscript format) ─────────

function docxFontSize(fontSize: string | undefined): number | undefined {
  if (!fontSize) return undefined
  const m = fontSize.trim().match(/^(\d+(?:\.\d+)?)(px|pt)?$/i)
  if (!m) return undefined
  const num = Number(m[1])
  if (!Number.isFinite(num) || num <= 0) return undefined
  const pt = m[2]?.toLowerCase() === 'pt' ? num : num * 0.75
  return Math.max(12, Math.min(144, Math.round(pt * 2)))
}

function docxInline(nodes: DocNode[] = [], forceBold = false): TextRun[] {
  const runs: TextRun[] = []
  for (const n of nodes) {
    if (n.type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }))
    } else if (n.type === 'text') {
      const marks = new Set((n.marks ?? []).map((m) => m.type))
      const textStyle = (n.marks ?? []).find((m) => m.type === 'textStyle')?.attrs
      const color = textStyle?.color?.replace(/^#/, '')
      runs.push(
        new TextRun({
          text: n.text ?? '',
          bold: forceBold || marks.has('bold') || undefined,
          italics: marks.has('italic') || undefined,
          strike: marks.has('strike') || undefined,
          underline: marks.has('underline') ? {} : undefined,
          color: color && /^[0-9a-fA-F]{6}$/.test(color) ? color : undefined,
          size: docxFontSize(textStyle?.fontSize),
          font: marks.has('code') ? 'Courier New' : textStyle?.fontFamily || undefined
        })
      )
    } else {
      runs.push(...docxInline(n.content, forceBold))
    }
  }
  return runs
}

function docxAlign(
  align: string | undefined
): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  if (align === 'center') return AlignmentType.CENTER
  if (align === 'right') return AlignmentType.RIGHT
  if (align === 'justify') return AlignmentType.JUSTIFIED
  if (align === 'left') return AlignmentType.LEFT
  return undefined
}

function docxImageRun(src: string | undefined, maxWidthPx = 420): ImageRun | null {
  const parsed = parseDataUrl(src)
  if (!parsed) return null
  const type =
    parsed.ext === 'png' || parsed.ext === 'jpg' || parsed.ext === 'gif' || parsed.ext === 'bmp'
      ? parsed.ext
      : null
  if (!type) return null
  return new ImageRun({
    type,
    data: parsed.bytes,
    transformation: {
      width: maxWidthPx,
      height: Math.round(maxWidthPx * 0.65)
    }
  })
}

const DOUBLE = { line: 480 }
const HALF_INCH = 720

function docxChapter(c: ExportChapter, blockSpacing = false): Paragraph[] {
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
              alignment: docxAlign(n.attrs?.textAlign),
              spacing: blockSpacing ? { ...DOUBLE, after: 200 } : DOUBLE,
              indent: quote
                ? { left: HALF_INCH, right: HALF_INCH }
                : { firstLine: !blockSpacing && indentNext ? HALF_INCH : 0 }
            })
          )
          if (!quote) indentNext = true
          break
        }
        case 'heading':
          out.push(
            new Paragraph({
              children: docxInline(n.content, true),
              alignment: docxAlign(n.attrs?.textAlign) ?? AlignmentType.CENTER,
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
        case 'image': {
          const widthMap: Record<string, number> = { small: 240, medium: 360, full: 460 }
          const w = widthMap[String(n.attrs?.width ?? 'medium')] ?? 360
          const run = docxImageRun(n.attrs?.src, w)
          if (run) {
            out.push(
              new Paragraph({
                children: [run],
                alignment: docxAlign(n.attrs?.align) ?? AlignmentType.CENTER,
                spacing: { before: 240, after: n.attrs?.caption ? 80 : 240 }
              })
            )
            if (n.attrs?.caption?.trim()) {
              out.push(
                new Paragraph({
                  children: [
                    new TextRun({ text: n.attrs.caption.trim(), italics: true, size: 20 })
                  ],
                  alignment: docxAlign(n.attrs?.align) ?? AlignmentType.CENTER,
                  spacing: { after: 240 }
                })
              )
            }
          }
          indentNext = false
          break
        }
        default:
          walk(n.content, quote)
      }
    }
  }
  walk(c.doc.content)
  return out
}

export async function buildDocx(book: ExportBook): Promise<Uint8Array> {
  const surname = book.author.split(/\s+/).filter(Boolean).pop() ?? ''
  const rounded = Math.max(100, Math.round(book.words / 100) * 100)
  const fontOpt = getBookFont(book.typography?.font)
  const docxFont = book.typography?.font ? fontOpt.docxFamily : 'Times New Roman'
  const docxSize = book.typography?.fontSize
    ? Math.max(18, Math.min(36, Math.round((book.typography.fontSize / 1.58) * 2)))
    : 24

  const coverImageRun = book.cover?.image ? docxImageRun(book.cover.image, 440) : null
  const coverPage: Paragraph[] = coverImageRun
    ? [
        new Paragraph({
          children: [coverImageRun],
          alignment: AlignmentType.CENTER,
          spacing: { before: 720, after: 240 }
        }),
        new Paragraph({
          children: [new TextRun('')],
          pageBreakBefore: true
        })
      ]
    : []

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
      spacing: { before: 4320, after: book.cover?.subtitle ? 160 : 240 }
    }),
    ...(book.cover?.subtitle
      ? [
          new Paragraph({
            children: [new TextRun({ text: book.cover.subtitle, italics: true })],
            alignment: AlignmentType.CENTER,
            spacing: { after: 240 }
          })
        ]
      : []),
    ...(book.author
      ? [
          new Paragraph({
            children: [new TextRun(`by ${book.author}`)],
            alignment: AlignmentType.CENTER
          })
        ]
      : [])
  ]

  const wmPrefix =
    book.watermark?.enabled && book.watermark.text.trim()
      ? `[${book.watermark.text.trim()}]   `
      : ''

  const header = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            children: [
              `${wmPrefix}${surname ? `${surname} / ` : ''}${book.title.toUpperCase()} / `,
              PageNumber.CURRENT
            ]
          })
        ]
      })
    ]
  })

  const blockSpacing = book.typography?.paragraphStyle === 'block'

  const doc = new Document({
    title: book.title,
    creator: book.author || undefined,
    styles: { default: { document: { run: { font: docxFont, size: docxSize } } } },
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
        children: [
          ...coverPage,
          ...titlePage,
          ...book.chapters.flatMap((c) => docxChapter(c, blockSpacing))
        ]
      }
    ]
  })
  return new Uint8Array(await Packer.toArrayBuffer(doc))
}

// ───────── EPUB ─────────

function buildEpubCss(typography?: TypographySettings): string {
  const font = getBookFont(typography?.font)
  const lh = typography?.lineHeight ?? 1.5
  const block = typography?.paragraphStyle === 'block'
  return `body { font-family: ${font.cssFamily}; line-height: ${lh}; margin: 0 5%; }
p { margin: ${block ? '0 0 0.85em' : '0'}; text-indent: ${block ? '0' : '1.4em'}; }
header { margin: 3em 0 2em; text-align: center; page-break-before: always; }
header .label { margin: 0; text-indent: 0; font-size: 0.8em; letter-spacing: 0.15em; text-transform: uppercase; }
h1, h2 { font-weight: normal; margin: 0.4em 0; }
h2 + p, header + p, hr + p, blockquote p, li p { text-indent: 0; }
h3, h4, h5, h6 { text-align: center; font-weight: bold; }
blockquote { margin: 1em 1.5em; font-style: italic; }
hr.scene { border: 0; text-align: center; margin: 1.4em 0; }
hr.scene::after { content: "*   *   *"; }
.titlepage { text-align: center; margin-top: 30%; }
.titlepage .subtitle { text-indent: 0; font-style: italic; margin-top: 0.5em; opacity: 0.8; }
.titlepage .by { text-indent: 0; margin-top: 1em; }
.coverpage { text-align: center; margin: 0; padding: 0; }
.coverpage img { max-width: 100%; max-height: 95vh; object-fit: contain; }
.cover-typo { padding: 12% 10%; text-align: center; min-height: 80vh; box-sizing: border-box; }
.cover-typo h1 { font-size: 2.2em; margin: 0.4em 0; }
.cover-typo .cover-author { text-indent: 0; font-size: 0.9em; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.85; }
.cover-typo .cover-subtitle { text-indent: 0; font-style: italic; opacity: 0.85; }
figure.illustration { margin: 1.5em auto; text-align: center; page-break-inside: avoid; }
figure.illustration.size-small img { max-width: 45%; }
figure.illustration.size-medium img { max-width: 72%; }
figure.illustration.size-full img { max-width: 100%; }
figure.illustration.align-left { text-align: left; }
figure.illustration.align-right { text-align: right; }
figure.illustration img { height: auto; border-radius: 3px; }
figure.illustration figcaption { font-size: 0.85em; font-style: italic; margin-top: 0.4em; opacity: 0.78; }
pre { white-space: pre-wrap; }
`
}

const xhtml = (title: string, body: string): string => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>
`

export async function buildEpub(book: ExportBook): Promise<Uint8Array> {
  const id = `urn:uuid:${crypto.randomUUID()}`
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  const zip = new JSZip()
  const addFile = (
    path: string,
    data: string | Uint8Array,
    options: JSZip.JSZipFileOptions = {}
  ): void => {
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

  const epubImages: { id: string; href: string; mime: string }[] = []
  const seenImages = new Map<string, string>()

  const registerImage = (src: string): string => {
    const existing = seenImages.get(src)
    if (existing) return existing
    const parsed = parseDataUrl(src)
    if (!parsed) return src
    const imgId = `img-${epubImages.length + 1}`
    const href = `images/${imgId}.${parsed.ext}`
    addFile(`OEBPS/${href}`, parsed.bytes)
    epubImages.push({ id: imgId, href, mime: parsed.mime })
    seenImages.set(src, href)
    return href
  }

  let coverItem: { id: string; href: string; mime: string } | null = null
  let hasCoverPage = false
  if (book.cover?.image) {
    const parsed = parseDataUrl(book.cover.image)
    if (parsed) {
      const href = `images/cover.${parsed.ext}`
      addFile(`OEBPS/${href}`, parsed.bytes)
      coverItem = { id: 'cover-image', href, mime: parsed.mime }
      addFile(
        'OEBPS/cover.xhtml',
        xhtml(book.title, `<section class="coverpage"><img src="${href}" alt="Cover"/></section>`)
      )
      hasCoverPage = true
    }
  } else if (book.cover?.style) {
    const bg = safeCssValue(book.cover.bgColor) || '#1c2530'
    const fg = safeCssValue(book.cover.textColor) || '#f6f2e9'
    addFile(
      'OEBPS/cover.xhtml',
      xhtml(
        book.title,
        `<section class="cover-typo" style="background:${esc(bg)};color:${esc(fg)}">${book.author ? `<p class="cover-author">${esc(book.author)}</p>` : ''}<h1>${esc(book.title)}</h1>${book.cover.subtitle ? `<p class="cover-subtitle">${esc(book.cover.subtitle)}</p>` : ''}</section>`
      )
    )
    hasCoverPage = true
  }

  const names = book.chapters.map((_, i) => `chapter-${String(i + 1).padStart(3, '0')}.xhtml`)
  addFile('OEBPS/style.css', buildEpubCss(book.typography))
  addFile(
    'OEBPS/title.xhtml',
    xhtml(
      book.title,
      `<section class="titlepage"><h1>${esc(book.title)}</h1>${book.cover?.subtitle ? `<p class="subtitle">${esc(book.cover.subtitle)}</p>` : ''}${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}</section>`
    )
  )
  book.chapters.forEach((c, i) => {
    addFile(
      `OEBPS/${names[i]}`,
      xhtml(c.heading, `<section>\n${chapterHtml(c, registerImage)}\n</section>`)
    )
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
${book.author ? `    <dc:creator>${esc(book.author)}</dc:creator>\n` : ''}${coverItem ? `    <meta name="cover" content="${coverItem.id}"/>\n` : ''}    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="style.css" media-type="text/css"/>
${coverItem ? `    <item id="${coverItem.id}" href="${coverItem.href}" media-type="${coverItem.mime}" properties="cover-image"/>\n` : ''}${hasCoverPage ? `    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>\n` : ''}    <item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>
${names.map((n, i) => `    <item id="c${i + 1}" href="${n}" media-type="application/xhtml+xml"/>`).join('\n')}
${epubImages.map((img) => `    <item id="${img.id}" href="${img.href}" media-type="${img.mime}"/>`).join('\n')}
  </manifest>
  <spine>
${hasCoverPage ? '    <itemref idref="cover"/>\n' : ''}    <itemref idref="title"/>
${names.map((_, i) => `    <itemref idref="c${i + 1}"/>`).join('\n')}
  </spine>
</package>
`
  )
  return zip.generateAsync({ type: 'uint8array', mimeType: 'application/epub+zip' })
}

// ───────── PDF (6 x 9 in book layout) ─────────

export interface PdfFontUrls {
  fontNormal: string
  fontItalic: string
  ebGaramondNormal?: string
  ebGaramondItalic?: string
  merriweatherNormal?: string
  merriweatherItalic?: string
  instrumentSansNormal?: string
  courierPrimeNormal?: string
  courierPrimeItalic?: string
}

export interface PdfOptions extends PdfFontUrls {
  /** Content-Security-Policy for the rendering page. */
  csp: string
}

function coverHtml(book: ExportBook): string {
  const c = book.cover
  if (!c) return ''
  if (c.image) {
    return `<section class="cover-page cover-image-page"><img src="${esc(c.image)}" alt="Book cover"/></section>`
  }
  if (!c.style) return ''
  const bg = safeCssValue(c.bgColor) || '#1c2530'
  const fg = safeCssValue(c.textColor) || '#f6f2e9'
  return `<section class="cover-page cover-typo cover-style-${esc(c.style)}" style="background:${esc(bg)};color:${esc(fg)}">
  <div class="cover-frame">
    ${book.author ? `<p class="cover-author">${esc(book.author)}</p>` : ''}
    <h1>${esc(book.title)}</h1>
    ${c.subtitle ? `<p class="cover-subtitle">${esc(c.subtitle)}</p>` : ''}
  </div>
</section>`
}

export function pdfHtml(book: ExportBook, opts: PdfOptions): string {
  const fontOpt = getBookFont(book.typography?.font)
  const ptSize = book.typography?.fontSize
    ? Math.max(8.5, Math.min(16, Number((book.typography.fontSize / 1.8).toFixed(1))))
    : 10.5
  const lh = book.typography?.lineHeight ?? 1.5
  const blockStyle = book.typography?.paragraphStyle === 'block'

  const fontFaces = [
    `@font-face { font-family: 'Literata Variable'; src: url('${opts.fontNormal}') format('woff2'); font-weight: 200 900; font-style: normal; }`,
    `@font-face { font-family: 'Literata Variable'; src: url('${opts.fontItalic}') format('woff2'); font-weight: 200 900; font-style: italic; }`,
    opts.ebGaramondNormal
      ? `@font-face { font-family: 'EB Garamond Variable'; src: url('${opts.ebGaramondNormal}') format('woff2'); font-weight: 400 800; font-style: normal; }`
      : '',
    opts.ebGaramondItalic
      ? `@font-face { font-family: 'EB Garamond Variable'; src: url('${opts.ebGaramondItalic}') format('woff2'); font-weight: 400 800; font-style: italic; }`
      : '',
    opts.merriweatherNormal
      ? `@font-face { font-family: 'Merriweather Variable'; src: url('${opts.merriweatherNormal}') format('woff2'); font-weight: 300 900; font-style: normal; }`
      : '',
    opts.merriweatherItalic
      ? `@font-face { font-family: 'Merriweather Variable'; src: url('${opts.merriweatherItalic}') format('woff2'); font-weight: 300 900; font-style: italic; }`
      : '',
    opts.instrumentSansNormal
      ? `@font-face { font-family: 'Instrument Sans Variable'; src: url('${opts.instrumentSansNormal}') format('woff2'); font-weight: 400 700; font-style: normal; }`
      : '',
    opts.courierPrimeNormal
      ? `@font-face { font-family: 'Courier Prime'; src: url('${opts.courierPrimeNormal}') format('woff2'); font-weight: 400; font-style: normal; }`
      : '',
    opts.courierPrimeItalic
      ? `@font-face { font-family: 'Courier Prime'; src: url('${opts.courierPrimeItalic}') format('woff2'); font-weight: 400; font-style: italic; }`
      : ''
  ]
    .filter(Boolean)
    .join('\n')

  const wm = book.watermark
  const wmSizeMap = { small: '28pt', medium: '44pt', large: '64pt' }
  const wmHtml =
    wm?.enabled && wm.text.trim()
      ? `<div class="watermark" style="opacity:${wm.opacity ?? 0.12};transform:rotate(${wm.angle ?? -45}deg);font-size:${wmSizeMap[wm.size ?? 'medium']};color:${esc(safeCssValue(wm.color) || '#333333')}">${esc(wm.text.trim())}</div>`
      : ''

  const cover = coverHtml(book)
  const chapters = book.chapters
    .map((c) => `<section class="chapter">\n${chapterHtml(c)}\n</section>`)
    .join('\n')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<meta http-equiv="Content-Security-Policy" content="${opts.csp}"/>
<title>${esc(book.title)}</title>
<style>
${fontFaces}
@page { size: 6in 9in; margin: 0.8in 0.7in 0.9in; @bottom-center { content: counter(page); font: 9pt ${fontOpt.cssFamily}; color: #555; } }
@page :first { @bottom-center { content: none; } }
@page cover { margin: 0; @bottom-center { content: none; } }
html { font-family: ${fontOpt.cssFamily}; font-size: ${ptSize}pt; line-height: ${lh}; color: #111; }
body { margin: 0; text-align: justify; hyphens: auto; orphans: 3; widows: 3; }
p { margin: ${blockStyle ? '0 0 0.85em' : '0'}; text-indent: ${blockStyle ? '0' : '1.4em'}; }
.cover-page { page: cover; width: 6in; height: 9in; break-after: page; display: flex; align-items: center; justify-content: center; overflow: hidden; box-sizing: border-box; }
.cover-image-page img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-typo { padding: 0.85in; text-align: center; }
.cover-frame { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: center; box-sizing: border-box; padding: 0.5in; }
.cover-style-classic .cover-frame { border: 1.5pt solid currentColor; }
.cover-style-modern .cover-frame { align-items: flex-start; text-align: left; border-left: 4pt solid currentColor; padding-left: 0.45in; }
.cover-typo h1 { font-size: 30pt; font-weight: 500; line-height: 1.15; margin: 0.3em 0; }
.cover-author { text-indent: 0; font-size: 11pt; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.85; margin: 0; }
.cover-subtitle { text-indent: 0; font-size: 13pt; font-style: italic; opacity: 0.85; margin: 0.4em 0 0; }
.titlepage { height: 7.2in; display: flex; flex-direction: column; justify-content: center; text-align: center; }
.titlepage h1 { font-size: 26pt; font-weight: 400; line-height: 1.15; margin: 0; }
.titlepage .subtitle { margin: 0.6em 0 0; text-indent: 0; font-style: italic; font-size: 12pt; color: #444; }
.titlepage .by { margin-top: 1.2em; text-indent: 0; font-style: italic; }
.chapter { break-before: page; }
.chapter header { margin: 1.4in 0 0.5in; text-align: center; }
.chapter header .label { margin: 0; text-indent: 0; font-size: 8.5pt; letter-spacing: 0.22em; text-transform: uppercase; color: #555; }
.chapter header h2 { margin: 0.4em 0 0; font-size: 19pt; font-weight: 400; line-height: 1.2; }
.chapter header + p, hr.scene + p, h3 + p, h4 + p, blockquote p, li p, figure + p { text-indent: 0; }
a { color: inherit; }
h3, h4, h5, h6 { text-align: center; font-weight: 600; margin: 1.4em 0 0.6em; break-after: avoid; }
blockquote { margin: 1em 1.4em; font-style: italic; }
hr.scene { border: 0; margin: 1em 0; text-align: center; height: 1em; }
hr.scene::after { content: '*  *  *'; color: #555; }
figure.illustration { margin: 1.2em auto; text-align: center; break-inside: avoid; }
figure.illustration.size-small img { max-width: 45%; }
figure.illustration.size-medium img { max-width: 72%; }
figure.illustration.size-full img { max-width: 100%; }
figure.illustration.align-left { text-align: left; }
figure.illustration.align-right { text-align: right; }
figure.illustration img { height: auto; max-height: 6.2in; border-radius: 2pt; }
figure.illustration figcaption { margin-top: 0.4em; font-size: 9pt; font-style: italic; color: #555; text-indent: 0; }
pre { white-space: pre-wrap; font-size: 9pt; }
.watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; font-family: sans-serif; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; white-space: nowrap; }
</style></head>
<body>
${wmHtml}
${cover}
<section class="titlepage"><h1>${esc(book.title)}</h1>${book.cover?.subtitle ? `<p class="subtitle">${esc(book.cover.subtitle)}</p>` : ''}${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}</section>
${chapters}
</body></html>`
}
