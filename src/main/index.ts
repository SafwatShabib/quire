import { app, shell, BrowserWindow, ipcMain, dialog, nativeTheme } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import * as storage from './storage'
import * as exporter from './exporter'

// Only paths the user picked through a native dialog are allowed as book roots.
let currentBookDir: string | null = null

function requireDir(): string {
  if (!currentBookDir) throw new Error('No book is open')
  return currentBookDir
}

function registerBookIpc(): void {
  ipcMain.handle('book:new', async (_e, title: string) => {
    const res = await dialog.showOpenDialog({
      title: 'Choose an empty folder for the new book',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const dir = res.filePaths[0]
    if (await storage.isBookDir(dir)) throw new Error('That folder already contains a book')
    const book = await storage.createBook(dir, title || 'Untitled Book')
    currentBookDir = dir
    return { book, dir }
  })

  ipcMain.handle('book:open', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Open a book folder',
      properties: ['openDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const dir = res.filePaths[0]
    if (!(await storage.isBookDir(dir))) throw new Error('No book.json found in that folder')
    currentBookDir = dir
    return { book: await storage.loadBook(dir), dir }
  })

  ipcMain.handle('book:saveMeta', (_e, book: storage.BookMeta) =>
    storage.saveBookMeta(requireDir(), book)
  )
  ipcMain.handle('chapter:load', (_e, id: string) => storage.loadChapter(requireDir(), id))
  ipcMain.handle('export:run', (e, format: exporter.ExportFormat) => {
    if (!['docx', 'pdf', 'epub', 'markdown'].includes(format)) throw new Error('Unknown format')
    return exporter.exportBook(BrowserWindow.fromWebContents(e.sender), requireDir(), format)
  })
  ipcMain.handle('export:reveal', (_e, path: string) => {
    if (typeof path === 'string') shell.showItemInFolder(path)
  })
  ipcMain.handle('bible:load', () => storage.loadBible(requireDir()))
  ipcMain.handle('bible:save', (_e, entries: unknown[]) => storage.saveBible(requireDir(), entries))
  ipcMain.handle('chapter:delete', (_e, id: string) => storage.deleteChapter(requireDir(), id))
  ipcMain.handle('chapter:save', (_e, id: string, doc: unknown) =>
    storage.saveChapter(requireDir(), id, doc)
  )
}

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 820,
    minHeight: 560,
    title: 'Quire',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f151b' : '#dce1de',
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerBookIpc()

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
