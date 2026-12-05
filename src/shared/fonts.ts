import type { BookFontKey } from './types'

export interface FontOption {
  key: BookFontKey
  label: string
  category: 'serif' | 'sans' | 'mono'
  cssFamily: string
  docxFamily: string
}

export const BOOK_FONTS: FontOption[] = [
  {
    key: 'literata',
    label: 'Literata',
    category: 'serif',
    cssFamily: "'Literata Variable', 'Literata', Georgia, serif",
    docxFamily: 'Georgia'
  },
  {
    key: 'eb-garamond',
    label: 'EB Garamond',
    category: 'serif',
    cssFamily: "'EB Garamond Variable', 'EB Garamond', Garamond, Georgia, serif",
    docxFamily: 'Garamond'
  },
  {
    key: 'merriweather',
    label: 'Merriweather',
    category: 'serif',
    cssFamily: "'Merriweather Variable', 'Merriweather', Georgia, serif",
    docxFamily: 'Georgia'
  },
  {
    key: 'georgia',
    label: 'Georgia',
    category: 'serif',
    cssFamily: "Georgia, 'Times New Roman', serif",
    docxFamily: 'Georgia'
  },
  {
    key: 'times',
    label: 'Times New Roman',
    category: 'serif',
    cssFamily: "'Times New Roman', Times, serif",
    docxFamily: 'Times New Roman'
  },
  {
    key: 'instrument-sans',
    label: 'Instrument Sans',
    category: 'sans',
    cssFamily: "'Instrument Sans Variable', 'Instrument Sans', system-ui, sans-serif",
    docxFamily: 'Calibri'
  },
  {
    key: 'courier-prime',
    label: 'Courier Prime',
    category: 'mono',
    cssFamily: "'Courier Prime', 'Courier New', monospace",
    docxFamily: 'Courier New'
  }
]

export function getBookFont(key?: BookFontKey): FontOption {
  return BOOK_FONTS.find((f) => f.key === key) ?? BOOK_FONTS[0]
}
