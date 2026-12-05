import { useCallback, useEffect, useRef, useState } from 'react'
import Binder, { type Mode } from './components/Binder'
import BibleEntryView, { type Mention } from './components/BibleEntry'
import BibleList from './components/BibleList'
import BookDesignDialog from './components/BookDesignDialog'
import Editor from './components/Editor'
import ExportDialog from './components/ExportDialog'
import Welcome from './components/Welcome'
import type { Goals } from './components/GoalsPanel'
import type { CoverSettings, TypographySettings, WatermarkSettings } from '../../shared/types'
import { KINDS, useBible, type BibleEntry, type EntryKind } from './useBible'

type Book = NonNullable<Awaited<ReturnType<typeof window.api.openBook>>>['book']

interface DocNode {
  type?: string
  text?: string
  content?: DocNode[]
}

/** Plain text of a stored TipTap document, with a space between blocks. */
function docText(doc: unknown): string {
  const walk = (n: DocNode): string => {
    if (n.type === 'text') return n.text ?? ''
    if (!n.content) return n.type === 'hardBreak' ? ' ' : ''
    const parts = n.content.map(walk)
    const inline = n.content.every((c) => c.type === 'text' || c.type === 'hardBreak')
    return inline ? parts.join('') : parts.join(' ')
  }
  if (!doc || typeof doc !== 'object') return ''
  return walk(doc as DocNode)
}

/** Word count of a stored TipTap document, matching the editor's own count closely. */
function countWords(doc: unknown): number {
  return docText(doc).split(/\s+/).filter(Boolean).length
}

/** Today's date in the writer's own time zone, as YYYY-MM-DD. */
function localDate(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function App(): React.JSX.Element {
  const [book, setBook] = useState<Book | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [doc, setDoc] = useState<unknown | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState<Mode>('manuscript')
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [designing, setDesigning] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  // Changes when another book is opened, so the binder's local state starts fresh.
  const [bookKey, setBookKey] = useState(0)
  const bible = useBible(setError)
  const { flush: flushBible, load: loadBible } = bible

  // Lower-cased chapter text by id, so "appears in" scans do not re-read every chapter.
  const textCache = useRef(new Map<string, string>())

  // The latest book, readable from async code without stale closures.
  const bookRef = useRef<Book | null>(null)
  // book.json writes run one at a time, always writing the latest state.
  const metaQueue = useRef<Promise<void>>(Promise.resolve())
  // Bumped each time a book is opened so background work can tell it is stale.
  const openToken = useRef(0)

  // Pending autosave state, flushed on debounce and before switching chapters.
  const pending = useRef<{ id: string; doc: unknown; words: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const updateBook = useCallback((fn: (b: Book) => Book, persist = true): void => {
    const current = bookRef.current
    if (!current) return
    const next = fn(current)
    bookRef.current = next
    setBook(next)
    if (!persist) return
    metaQueue.current = metaQueue.current
      .then(() => window.api.saveBookMeta(bookRef.current!))
      .catch((e: Error) => setError(`Could not save book: ${e.message}`))
  }, [])

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const p = pending.current
    if (!p) return
    pending.current = null
    try {
      await window.api.saveChapter(p.id, p.doc)
      textCache.current.delete(p.id)
      setStatus('Saved')
      setError('')
      updateBook((b) => {
        // Net words since the last save count toward today; the first count for a
        // chapter has nothing to compare with, so it adds nothing.
        const prior = b.chapters.find((c) => c.id === p.id)?.words
        const delta = prior === undefined ? 0 : p.words - prior
        const day = localDate()
        return {
          ...b,
          writing:
            delta === 0
              ? b.writing
              : { ...b.writing, [day]: Math.max(0, (b.writing?.[day] ?? 0) + delta) },
          chapters: b.chapters.map((c) => (c.id === p.id ? { ...c, words: p.words } : c))
        }
      })
    } catch (e) {
      setStatus('')
      setError(`Save failed: ${(e as Error).message}`)
    }
  }, [updateBook])

  const scheduleSave = useCallback(
    (id: string, d: unknown, words: number) => {
      pending.current = { id, doc: d, words }
      setStatus('Saving…')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, 800)
    },
    [flush]
  )

  useEffect(() => {
    const onUnload = (): void => {
      void flush()
      void flushBible()
    }
    // Browsers may skip beforeunload (phones, tab discards), so also save when the page hides.
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') onUnload()
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [flush, flushBible])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        setFocusMode((f) => !f)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const selectChapter = useCallback(
    async (id: string) => {
      await flush()
      // A new chapter has nothing saved or pending yet, so drop the old chapter's "Saved".
      setStatus('')
      setLoaded(false)
      setActiveId(id)
      try {
        setDoc(await window.api.loadChapter(id))
      } catch (e) {
        setError(`Could not load chapter: ${(e as Error).message}`)
        setDoc(null)
      }
      setLoaded(true)
    },
    [flush]
  )

  // Chapters written before word counts existed get one in memory only;
  // it is saved the next time the book is saved for another reason.
  const backfillWords = useCallback(
    async (b: Book, token: number) => {
      for (const c of b.chapters) {
        if (c.words !== undefined) continue
        try {
          const words = countWords(await window.api.loadChapter(c.id))
          if (token !== openToken.current) return
          updateBook(
            (cur) => ({
              ...cur,
              chapters: cur.chapters.map((x) => (x.id === c.id ? { ...x, words } : x))
            }),
            false
          )
        } catch {
          // A chapter that cannot be read keeps showing no count.
        }
      }
    },
    [updateBook]
  )

  const enterBook = useCallback(
    async (b: Book) => {
      const token = ++openToken.current
      bookRef.current = b
      setBook(b)
      setError('')
      setStatus('')
      setMode('manuscript')
      setActiveEntryId(null)
      setExporting(false)
      setDesigning(false)
      setDrawerOpen(false)
      setBookKey(token)
      textCache.current.clear()
      void loadBible()
      void backfillWords(b, token)
      if (b.chapters[0]) await selectChapter(b.chapters[0].id)
    },
    [backfillWords, selectChapter, loadBible]
  )

  const run = async (fn: () => Promise<{ book: Book } | null>): Promise<void> => {
    try {
      await flush()
      await bible.flush()
      await metaQueue.current
      const res = await fn()
      if (res) await enterBook(res.book)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // Back to the welcome screen, with everything saved first.
  const closeBook = async (): Promise<void> => {
    await flush()
    await bible.flush()
    await metaQueue.current
    openToken.current++
    bookRef.current = null
    setBook(null)
    setActiveId(null)
    setDoc(null)
    setLoaded(false)
    setMode('manuscript')
    setActiveEntryId(null)
    setExporting(false)
    setDesigning(false)
    setDrawerOpen(false)
    setStatus('')
    setError('')
  }

  const addChapter = async (): Promise<void> => {
    const id = crypto.randomUUID()
    updateBook((b) => ({
      ...b,
      chapters: [...b.chapters, { id, title: `Chapter ${b.chapters.length + 1}`, words: 0 }]
    }))
    await selectChapter(id)
  }

  const renameChapter = (id: string, title: string): void =>
    updateBook((b) => ({
      ...b,
      chapters: b.chapters.map((c) => (c.id === id ? { ...c, title } : c))
    }))

  const renameBook = (title: string): void => updateBook((b) => ({ ...b, title }))

  const setGoals = (goals: Goals): void => updateBook((b) => ({ ...b, goals }))

  const setAuthor = (author: string): void => updateBook((b) => ({ ...b, author }))

  const setCover = (cover: CoverSettings): void => updateBook((b) => ({ ...b, cover }))

  const setWatermark = (watermark: WatermarkSettings): void =>
    updateBook((b) => ({ ...b, watermark }))

  const setTypography = (typography: TypographySettings): void =>
    updateBook((b) => ({ ...b, typography }))

  // Everything the exporter reads comes from disk, so write it all out first.
  const prepareExport = async (): Promise<void> => {
    await flush()
    await metaQueue.current
  }

  const reorderChapters = (from: number, to: number): void =>
    updateBook((b) => {
      const chapters = [...b.chapters]
      const [moved] = chapters.splice(from, 1)
      chapters.splice(to, 0, moved)
      return { ...b, chapters }
    })

  const deleteChapter = async (id: string): Promise<void> => {
    const current = bookRef.current
    if (!current || current.chapters.length <= 1) return
    const index = current.chapters.findIndex((c) => c.id === id)
    if (index < 0) return
    const title = current.chapters[index].title || 'Untitled chapter'
    if (!window.confirm(`Delete "${title}"? Its text is removed permanently.`)) return
    await flush()
    const chapters = current.chapters.filter((c) => c.id !== id)
    // Update book.json first so a failure never leaves a listed chapter with no file.
    updateBook((b) => ({ ...b, chapters: b.chapters.filter((c) => c.id !== id) }))
    await metaQueue.current
    try {
      await window.api.deleteChapter(id)
    } catch (e) {
      setError(`Could not delete the chapter file: ${(e as Error).message}`)
    }
    if (id === activeId) await selectChapter(chapters[Math.min(index, chapters.length - 1)].id)
  }

  const switchMode = async (next: Mode): Promise<void> => {
    if (next === mode) return
    // Save chapter text first so the "appears in" scan reads what is on screen.
    if (next === 'bible') {
      await flush()
    } else {
      await bible.flush()
      // The editor unmounted while the bible was open; reload so it never shows older text.
      if (activeId) await selectChapter(activeId)
    }
    setMode(next)
  }

  const openChapter = async (id: string): Promise<void> => {
    setMode('manuscript')
    await selectChapter(id)
  }

  const addEntry = (kind: EntryKind): void => setActiveEntryId(bible.add(kind))

  const deleteEntry = (entry: BibleEntry): void => {
    const label = KINDS.find((k) => k.kind === entry.kind)!.singular.toLowerCase()
    if (!window.confirm(`Delete "${entry.name || `this ${label}`}"? This cannot be undone.`)) return
    bible.remove(entry.id)
    setActiveEntryId(null)
  }

  // Which chapters use this entry's name (or, for characters, its nicknames).
  const findMentions = useCallback(async (entry: BibleEntry): Promise<Mention[]> => {
    const names = [entry.name, ...(entry.kind === 'character' ? entry.aliases.split(',') : [])]
      .map((n) => n.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
    const chapters = bookRef.current?.chapters ?? []
    if (names.length === 0) return []
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${names.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`,
      'giu'
    )
    const found: Mention[] = []
    for (const c of chapters) {
      let text = textCache.current.get(c.id)
      if (text === undefined) {
        text = docText(await window.api.loadChapter(c.id))
        textCache.current.set(c.id, text)
      }
      const count = text.match(pattern)?.length ?? 0
      if (count > 0) found.push({ id: c.id, title: c.title, count })
    }
    return found
  }, [])

  if (!book) {
    return (
      <Welcome
        error={error}
        onNew={() => run(() => window.api.newBook('Untitled book'))}
        onOpenFolder={() => run(() => window.api.openBook())}
        onOpenSaved={(id) => run(() => window.api.library!.open(id))}
        onImport={() => run(() => window.api.library!.importBackup())}
      />
    )
  }

  const activeIndex = book.chapters.findIndex((c) => c.id === activeId)
  const activeEntry = bible.entries.find((e) => e.id === activeEntryId) ?? null
  const events = bible.entries.filter((e) => e.kind === 'event')
  const eventIndex = activeEntry ? events.findIndex((e) => e.id === activeEntry.id) : -1

  return (
    <div
      className={`app${focusMode && mode === 'manuscript' ? ' is-focus' : ''}${drawerOpen ? ' is-drawer-open' : ''}`}
    >
      {drawerOpen && (
        <div className="drawer-backdrop" aria-hidden onClick={() => setDrawerOpen(false)} />
      )}
      <Binder
        key={bookKey}
        goals={book.goals ?? {}}
        todayWords={Math.max(0, book.writing?.[localDate()] ?? 0)}
        onGoals={setGoals}
        onDesign={() => {
          setDrawerOpen(false)
          setDesigning(true)
        }}
        onExport={() => {
          setDrawerOpen(false)
          setExporting(true)
        }}
        onClose={closeBook}
        title={book.title}
        chapters={book.chapters}
        activeId={activeId}
        mode={mode}
        onMode={switchMode}
        bible={
          <BibleList
            entries={bible.entries}
            activeId={activeEntryId}
            onSelect={(id) => {
              setActiveEntryId(id)
              setDrawerOpen(false)
            }}
            onAdd={addEntry}
          />
        }
        onSelect={(id) => {
          setDrawerOpen(false)
          void selectChapter(id)
        }}
        onRenameBook={renameBook}
        onReorder={reorderChapters}
        onDelete={deleteChapter}
        onAdd={() => {
          setDrawerOpen(false)
          void addChapter()
        }}
      />
      <main className="main">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Open book menu"
          onClick={() => setDrawerOpen((o) => !o)}
        >
          ☰ Chapters
        </button>
        {mode === 'bible' ? (
          activeEntry ? (
            <BibleEntryView
              key={activeEntry.id}
              entry={activeEntry}
              eventNumber={eventIndex + 1}
              canMoveEarlier={eventIndex > 0}
              canMoveLater={eventIndex >= 0 && eventIndex < events.length - 1}
              findMentions={findMentions}
              onChange={(change) => bible.patch(activeEntry.id, change)}
              onMove={(d) => bible.moveEvent(activeEntry.id, d)}
              onDelete={() => deleteEntry(activeEntry)}
              onOpenChapter={openChapter}
            />
          ) : (
            <div className="bible-blank">
              <p>
                {bible.entries.length === 0
                  ? 'Add a character, place, event or note from the list on the left.'
                  : 'Choose an entry from the list on the left.'}
              </p>
            </div>
          )
        ) : loaded && activeId && activeIndex >= 0 ? (
          <Editor
            key={activeId}
            chapterId={activeId}
            chapterNumber={activeIndex + 1}
            title={book.chapters[activeIndex].title}
            initialDoc={doc}
            status={status}
            error={error}
            focusMode={focusMode}
            typography={book.typography}
            watermark={book.watermark}
            onTitle={(t) => renameChapter(activeId, t)}
            onChange={(d, words) => scheduleSave(activeId, d, words)}
            onToggleFocus={() => setFocusMode((f) => !f)}
            onOpenDesign={() => setDesigning(true)}
          />
        ) : (
          <div className="editor-loading" />
        )}
      </main>
      {designing && (
        <BookDesignDialog
          title={book.title}
          author={book.author ?? ''}
          cover={book.cover ?? {}}
          watermark={book.watermark ?? { enabled: false, text: 'DRAFT' }}
          typography={book.typography ?? {}}
          onCover={setCover}
          onWatermark={setWatermark}
          onTypography={setTypography}
          onClose={() => setDesigning(false)}
        />
      )}
      {exporting && (
        <ExportDialog
          author={book.author ?? ''}
          onAuthor={setAuthor}
          prepare={prepareExport}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  )
}

export default App
