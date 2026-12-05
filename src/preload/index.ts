import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

export interface ChapterMeta {
  id: string
  title: string
  words?: number
}
export interface Goals {
  total?: number
  daily?: number
}
export interface BookMeta {
  title: string
  author?: string
  goals?: Goals
  writing?: Record<string, number>
  chapters: ChapterMeta[]
}
export type ExportFormat = 'docx' | 'pdf' | 'epub' | 'markdown'
export interface OpenedBook {
  book: BookMeta
  dir: string
}

const api = {
  newBook: (title: string): Promise<OpenedBook | null> => ipcRenderer.invoke('book:new', title),
  openBook: (): Promise<OpenedBook | null> => ipcRenderer.invoke('book:open'),
  saveBookMeta: (book: BookMeta): Promise<void> => ipcRenderer.invoke('book:saveMeta', book),
  loadChapter: (id: string): Promise<unknown | null> => ipcRenderer.invoke('chapter:load', id),
  exportBook: (format: ExportFormat): Promise<{ path: string } | null> =>
    ipcRenderer.invoke('export:run', format),
  revealPath: (path: string): Promise<void> => ipcRenderer.invoke('export:reveal', path),
  loadBible: (): Promise<unknown[]> => ipcRenderer.invoke('bible:load'),
  saveBible: (entries: unknown[]): Promise<void> => ipcRenderer.invoke('bible:save', entries),
  deleteChapter: (id: string): Promise<void> => ipcRenderer.invoke('chapter:delete', id),
  saveChapter: (id: string, doc: unknown): Promise<void> =>
    ipcRenderer.invoke('chapter:save', id, doc)
}

export type Api = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
