import { app, BrowserWindow, dialog } from 'electron'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { pathToFileURL } from 'url'
import * as storage from './storage'
import {
  EXTENSION,
  buildDocx,
  buildEpub,
  buildExportBook,
  buildMarkdown,
  pdfHtml,
  type ExportBook,
  type ExportFormat
} from '../shared/exportBuilders'
import literataNormal from '../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2?asset'
import literataItalic from '../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-italic.woff2?asset'
import ebGaramondNormal from '../../node_modules/@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?asset'
import ebGaramondItalic from '../../node_modules/@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-italic.woff2?asset'
import merriweatherNormal from '../../node_modules/@fontsource-variable/merriweather/files/merriweather-latin-opsz-normal.woff2?asset'
import merriweatherItalic from '../../node_modules/@fontsource-variable/merriweather/files/merriweather-latin-opsz-italic.woff2?asset'
import instrumentSansNormal from '../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?asset'
import courierPrimeNormal from '../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2?asset'
import courierPrimeItalic from '../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-italic.woff2?asset'

export type { ExportFormat }

const FILTER_NAME: Record<ExportFormat, string> = {
  docx: 'Word document',
  pdf: 'PDF',
  epub: 'EPUB e-book',
  markdown: 'Markdown'
}

async function loadExportBook(dir: string): Promise<ExportBook> {
  const meta = await storage.loadBook(dir)
  return buildExportBook(meta, (id) => storage.loadChapter(dir, id))
}

// ───────── PDF (rendered by a hidden window) ─────────

async function buildPdf(book: ExportBook): Promise<Uint8Array> {
  const workDir = await fs.mkdtemp(join(tmpdir(), 'quire-pdf-'))
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    const file = join(workDir, 'book.html')
    const html = pdfHtml(book, {
      fontNormal: pathToFileURL(literataNormal).href,
      fontItalic: pathToFileURL(literataItalic).href,
      ebGaramondNormal: pathToFileURL(ebGaramondNormal).href,
      ebGaramondItalic: pathToFileURL(ebGaramondItalic).href,
      merriweatherNormal: pathToFileURL(merriweatherNormal).href,
      merriweatherItalic: pathToFileURL(merriweatherItalic).href,
      instrumentSansNormal: pathToFileURL(instrumentSansNormal).href,
      courierPrimeNormal: pathToFileURL(courierPrimeNormal).href,
      courierPrimeItalic: pathToFileURL(courierPrimeItalic).href,
      csp: "default-src 'none'; style-src 'unsafe-inline'; font-src file:; img-src data:"
    })
    await fs.writeFile(file, html, 'utf8')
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
