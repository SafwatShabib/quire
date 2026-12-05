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

export interface CoverSettings {
  /** Base64 data URL of a custom cover image, if uploaded. */
  image?: string
  /** Optional subtitle shown on the cover & title page. */
  subtitle?: string
  /** Typographic cover style when no image is used (or as fallback). */
  style?: 'classic' | 'modern' | 'minimal'
  /** Background color for typographic covers. */
  bgColor?: string
  /** Text color for typographic covers. */
  textColor?: string
}

export interface WatermarkSettings {
  enabled: boolean
  text: string
  /** Opacity from 0.04 to 0.4. */
  opacity?: number
  /** Rotation angle in degrees, e.g. -45. */
  angle?: number
  size?: 'small' | 'medium' | 'large'
  color?: string
}

export type BookFontKey =
  | 'literata'
  | 'eb-garamond'
  | 'merriweather'
  | 'instrument-sans'
  | 'courier-prime'
  | 'georgia'
  | 'times'

export interface TypographySettings {
  font?: BookFontKey
  /** Base font size in px for the editor (14–26, default 19). */
  fontSize?: number
  /** Line height multiplier (1.3–2.2, default 1.8). */
  lineHeight?: number
  /** Paragraph style: classic first-line indent or modern block spacing. */
  paragraphStyle?: 'indent' | 'block'
  /** Sheet width: narrow, standard, wide. */
  pageWidth?: 'narrow' | 'standard' | 'wide'
}

export interface BookMeta {
  title: string
  author?: string
  goals?: Goals
  cover?: CoverSettings
  watermark?: WatermarkSettings
  typography?: TypographySettings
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
