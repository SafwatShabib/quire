// Types shared by the desktop main process, the preload bridge and the web build.
import type { ExportFormat as BuiltFormat } from './exportBuilders'

export interface ChapterMeta {
  id: string
  title: string
  /** Last known word count; optional so books created earlier still load. */
  words?: number
}

export interface Goals {
  /** Target length of the whole book, in words. */
  total?: number
  /** Words to write each day. */
  daily?: number
}

export interface BookMeta {
  title: string
  author?: string
  goals?: Goals
  /** Net words written per local day, keyed "YYYY-MM-DD". */
  writing?: Record<string, number>
  chapters: ChapterMeta[]
}

/** `backup` (a zip of the book's files) is only offered by the web app. */
export type ExportFormat = BuiltFormat | 'backup'

export interface ExportResult {
  /** The saved file's path (desktop) or file name (web). */
  path: string
  /** Shown instead of the path, when there is no single saved file. */
  note?: string
}

export interface OpenedBook {
  book: BookMeta
  /** The book folder on desktop; the book's id in the web app. */
  dir: string
}

export interface LibraryEntry {
  id: string
  title: string
  chapters: number
  words: number
  updatedAt: number
}

/** Books kept in the browser. Only the web app provides this. */
export interface Library {
  list: () => Promise<LibraryEntry[]>
  open: (id: string) => Promise<OpenedBook | null>
  remove: (id: string) => Promise<void>
  importBackup: () => Promise<OpenedBook | null>
}
