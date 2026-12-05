// The web build has no folders to read and write, so `window.api` is backed by the browser's
// IndexedDB instead. Books are kept in this browser; a backup zip uses the same file layout as a
// desktop book folder, so it can be moved between the two.
import JSZip from 'jszip'
import {
  EXTENSION,
  MIME,
  buildDocx,
  buildEpub,
  buildExportBook,
  buildMarkdown,
  pdfHtml
} from '../../../shared/exportBuilders'
import type {
  BookMeta,
  ExportFormat,
  ExportResult,
  Library,
  LibraryEntry,
  OpenedBook
} from '../../../shared/types'
import type { Api } from '../../../preload/index'
import literataNormal from '../../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2?url'
import literataItalic from '../../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-italic.woff2?url'
import ebGaramondNormal from '../../../../node_modules/@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url'
import ebGaramondItalic from '../../../../node_modules/@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-italic.woff2?url'
import merriweatherNormal from '../../../../node_modules/@fontsource-variable/merriweather/files/merriweather-latin-opsz-normal.woff2?url'
import merriweatherItalic from '../../../../node_modules/@fontsource-variable/merriweather/files/merriweather-latin-opsz-italic.woff2?url'
import instrumentSansNormal from '../../../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url'
import courierPrimeNormal from '../../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2?url'
import courierPrimeItalic from '../../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-italic.woff2?url'

interface BookRecord {
  id: string
  meta: BookMeta
  bible: unknown[]
  updatedAt: number
}

const DB_NAME = 'quire'
const BOOKS = 'books'
const CHAPTERS = 'chapters'
const ID = /^[A-Za-z0-9-]+$/
const MAX_BACKUP_BYTES = 200 * 1024 * 1024

// ───────── IndexedDB helpers ─────────

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(BOOKS, { keyPath: 'id' })
      req.result.createObjectStore(CHAPTERS)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(new Error('This browser could not open its storage. Private windows may block it.'))
    }
  })
  return dbPromise
}

/** Runs `fn` inside one transaction and resolves once the transaction has committed. */
async function withTx<T>(
  stores: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | T
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    let result: T
    tx.oncomplete = () => resolve(result)
    tx.onerror = () => reject(tx.error ?? new Error('Storage failed'))
    tx.onabort = () => reject(tx.error ?? new Error('Storage was interrupted'))
    Promise.resolve(fn(tx)).then(
      (value) => {
        result = value
      },
      (e) => {
        reject(e)
        try {
          tx.abort()
        } catch {
          // Already finished.
        }
      }
    )
  })
}

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const chapterKey = (bookId: string, chapterId: string): string => {
  if (!ID.test(chapterId)) throw new Error('Invalid chapter id')
  return `${bookId}/${chapterId}`
}

// ───────── Downloads and backups ─────────

const safeName = (title: string): string =>
  title.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled book'

function download(data: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

const asNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

/** Keeps only the fields Quire knows about, so a hand-edited or foreign file cannot add others. */
function sanitizeMeta(raw: unknown): BookMeta {
  const r = (raw ?? {}) as Record<string, unknown>
  if (!Array.isArray(r.chapters)) throw new Error('This backup has no chapter list.')
  const chapters = r.chapters.map((c) => {
    const o = (c ?? {}) as Record<string, unknown>
    if (typeof o.id !== 'string' || !ID.test(o.id)) {
      throw new Error('This backup has a bad chapter id.')
    }
    const words = asNumber(o.words)
    return {
      id: o.id,
      title: typeof o.title === 'string' ? o.title : '',
      ...(words !== undefined ? { words } : {})
    }
  })
  const goals = (r.goals ?? {}) as Record<string, unknown>
  const writing: Record<string, number> = {}
  for (const [day, n] of Object.entries((r.writing ?? {}) as Record<string, unknown>)) {
    const value = asNumber(n)
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && value !== undefined) writing[day] = value
  }
  return {
    title: typeof r.title === 'string' && r.title.trim() ? r.title : 'Untitled book',
    ...(typeof r.author === 'string' && r.author ? { author: r.author } : {}),
    goals: { total: asNumber(goals.total), daily: asNumber(goals.daily) },
    ...(r.cover && typeof r.cover === 'object' ? { cover: r.cover as BookMeta['cover'] } : {}),
    ...(r.watermark && typeof r.watermark === 'object'
      ? { watermark: r.watermark as BookMeta['watermark'] }
      : {}),
    ...(r.typography && typeof r.typography === 'object'
      ? { typography: r.typography as BookMeta['typography'] }
      : {}),
    writing,
    chapters
  }
}

// ───────── The API ─────────

export function createWebApi(): Api & { library: Library } {
  let currentId: string | null = null

  const requireId = (): string => {
    if (!currentId) throw new Error('No book is open')
    return currentId
  }

  const getRecord = async (id: string): Promise<BookRecord> => {
    const rec = await withTx([BOOKS], 'readonly', (tx) =>
      request<BookRecord | undefined>(tx.objectStore(BOOKS).get(id))
    )
    if (!rec) throw new Error('That book is no longer in this browser.')
    return rec
  }

  const readChapter = (bookId: string, chapterId: string): Promise<unknown> =>
    withTx([CHAPTERS], 'readonly', (tx) =>
      request(tx.objectStore(CHAPTERS).get(chapterKey(bookId, chapterId)))
    )

  /** Reads the book and writes back whatever `change` returns, in a single transaction. */
  const updateRecord = (id: string, change: (rec: BookRecord) => BookRecord): Promise<void> =>
    withTx([BOOKS], 'readwrite', async (tx) => {
      const store = tx.objectStore(BOOKS)
      const rec = await request<BookRecord | undefined>(store.get(id))
      if (!rec) throw new Error('That book is no longer in this browser.')
      store.put({ ...change(rec), updatedAt: Date.now() })
    })

  const createRecord = async (
    meta: BookMeta,
    bible: unknown[],
    chapters: Map<string, unknown>
  ): Promise<OpenedBook> => {
    const id = crypto.randomUUID()
    await withTx([BOOKS, CHAPTERS], 'readwrite', (tx) => {
      tx.objectStore(BOOKS).put({ id, meta, bible, updatedAt: Date.now() } satisfies BookRecord)
      for (const [chapterId, doc] of chapters) {
        tx.objectStore(CHAPTERS).put(doc, chapterKey(id, chapterId))
      }
    })
    currentId = id
    // Ask the browser not to clear the books when it is short on space.
    void navigator.storage?.persist?.()
    return { book: meta, dir: id }
  }

  const backupZip = async (id: string): Promise<Uint8Array> => {
    const rec = await getRecord(id)
    const zip = new JSZip()
    zip.file('book.json', JSON.stringify(rec.meta, null, 2))
    zip.file('bible.json', JSON.stringify({ entries: rec.bible }, null, 2))
    for (const c of rec.meta.chapters) {
      const doc = await readChapter(id, c.id)
      if (doc) zip.file(`chapters/${c.id}.json`, JSON.stringify(doc))
    }
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  }

  const printPdf = async (html: string): Promise<void> => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    document.body.append(frame)
    const doc = frame.contentDocument!
    doc.open()
    doc.write(html)
    doc.close()
    await Promise.race([doc.fonts.ready, new Promise((resolve) => setTimeout(resolve, 8000))])
    frame.contentWindow!.focus()
    frame.contentWindow!.print()
    setTimeout(() => frame.remove(), 120_000)
  }

  const library: Library = {
    async list() {
      const all = await withTx([BOOKS], 'readonly', (tx) =>
        request<BookRecord[]>(tx.objectStore(BOOKS).getAll())
      )
      const entries: LibraryEntry[] = all.map((r) => ({
        id: r.id,
        title: r.meta.title,
        chapters: r.meta.chapters.length,
        words: r.meta.chapters.reduce((sum, c) => sum + (c.words ?? 0), 0),
        updatedAt: r.updatedAt
      }))
      return entries.sort((a, b) => b.updatedAt - a.updatedAt)
    },

    async open(id) {
      const rec = await getRecord(id)
      currentId = id
      return { book: rec.meta, dir: id }
    },

    async remove(id) {
      await withTx([BOOKS, CHAPTERS], 'readwrite', (tx) => {
        tx.objectStore(BOOKS).delete(id)
        tx.objectStore(CHAPTERS).delete(IDBKeyRange.bound(`${id}/`, `${id}/￿`))
      })
      if (currentId === id) currentId = null
    },

    async importBackup() {
      const file = await pickFile('.zip,application/zip')
      if (!file) return null
      if (file.size > MAX_BACKUP_BYTES) throw new Error('That file is too large to be a book.')
      let zip: JSZip
      try {
        zip = await JSZip.loadAsync(file)
      } catch {
        throw new Error('That file is not a zip archive.')
      }
      // Accept a zipped book folder too, where everything sits inside one top-level folder.
      const bookFile = zip
        .file(/(^|\/)book\.json$/)
        .sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0]
      if (!bookFile) throw new Error('No book.json found in that zip.')
      const prefix = bookFile.name.slice(0, -'book.json'.length)

      let meta: BookMeta
      try {
        meta = sanitizeMeta(JSON.parse(await bookFile.async('string')))
      } catch (e) {
        throw e instanceof SyntaxError ? new Error('book.json in that zip is not valid.') : e
      }

      let bible: unknown[] = []
      const bibleFile = zip.file(`${prefix}bible.json`)
      if (bibleFile) {
        try {
          const parsed = JSON.parse(await bibleFile.async('string'))
          if (Array.isArray(parsed?.entries)) bible = parsed.entries
        } catch {
          // A damaged story bible should not block opening the manuscript.
        }
      }

      const chapters = new Map<string, unknown>()
      for (const c of meta.chapters) {
        const entry = zip.file(`${prefix}chapters/${c.id}.json`)
        if (!entry) continue
        try {
          chapters.set(c.id, JSON.parse(await entry.async('string')))
        } catch {
          // Skip an unreadable chapter; it opens empty.
        }
      }
      return createRecord(meta, bible, chapters)
    }
  }

  return {
    library,

    async newBook(title) {
      const meta: BookMeta = {
        title: title || 'Untitled book',
        chapters: [{ id: crypto.randomUUID(), title: 'Chapter 1' }]
      }
      return createRecord(meta, [], new Map())
    },

    // Books are opened from the library list, not from a folder picker.
    openBook: async () => null,

    saveBookMeta: (book) => updateRecord(requireId(), (rec) => ({ ...rec, meta: book })),

    loadChapter: async (chapterId) => (await readChapter(requireId(), chapterId)) ?? null,

    saveChapter: (chapterId, doc) => {
      const id = requireId()
      return withTx([CHAPTERS], 'readwrite', (tx) => {
        tx.objectStore(CHAPTERS).put(doc, chapterKey(id, chapterId))
      })
    },

    deleteChapter: (chapterId) => {
      const id = requireId()
      return withTx([CHAPTERS], 'readwrite', (tx) => {
        tx.objectStore(CHAPTERS).delete(chapterKey(id, chapterId))
      })
    },

    loadBible: async () => (await getRecord(requireId())).bible,

    saveBible: (entries) => updateRecord(requireId(), (rec) => ({ ...rec, bible: entries })),

    async exportBook(format: ExportFormat): Promise<ExportResult | null> {
      const id = requireId()
      const rec = await getRecord(id)
      const name = safeName(rec.meta.title)

      if (format === 'backup') {
        const file = `${name} (Quire backup).zip`
        download(await backupZip(id), file, 'application/zip')
        return { path: file }
      }

      const book = await buildExportBook(rec.meta, async (chapterId) => {
        return ((await readChapter(id, chapterId)) as unknown) ?? null
      })
      if (format === 'pdf') {
        await printPdf(
          pdfHtml(book, {
            fontNormal: new URL(literataNormal, location.href).href,
            fontItalic: new URL(literataItalic, location.href).href,
            ebGaramondNormal: new URL(ebGaramondNormal, location.href).href,
            ebGaramondItalic: new URL(ebGaramondItalic, location.href).href,
            merriweatherNormal: new URL(merriweatherNormal, location.href).href,
            merriweatherItalic: new URL(merriweatherItalic, location.href).href,
            instrumentSansNormal: new URL(instrumentSansNormal, location.href).href,
            courierPrimeNormal: new URL(courierPrimeNormal, location.href).href,
            courierPrimeItalic: new URL(courierPrimeItalic, location.href).href,
            csp: `default-src 'none'; style-src 'unsafe-inline'; font-src ${location.origin}; img-src data:`
          })
        )
        return { path: `${name}.pdf`, note: 'Choose "Save as PDF" in the print window.' }
      }

      const data =
        format === 'docx'
          ? await buildDocx(book)
          : format === 'epub'
            ? await buildEpub(book)
            : buildMarkdown(book)
      const file = `${name}.${EXTENSION[format]}`
      download(data, file, MIME[format])
      return { path: file }
    },

    revealPath: async () => {}
  }
}
