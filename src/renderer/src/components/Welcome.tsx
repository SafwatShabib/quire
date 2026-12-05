import { useEffect, useState } from 'react'
import type { LibraryEntry } from '../../../shared/types'

interface Props {
  error: string
  onNew: () => void
  /** Desktop: pick a book folder. */
  onOpenFolder: () => void
  /** Web: open a book that is kept in this browser. */
  onOpenSaved: (id: string) => void
  /** Web: bring in a backup zip. */
  onImport: () => void
}

export default function Welcome({
  error,
  onNew,
  onOpenFolder,
  onOpenSaved,
  onImport
}: Props): React.JSX.Element {
  const library = window.api.library
  const [books, setBooks] = useState<LibraryEntry[] | null>(null)
  const [listError, setListError] = useState('')

  useEffect(() => {
    if (!library) return
    let cancelled = false
    library
      .list()
      .then((list) => !cancelled && setBooks(list))
      .catch((e: Error) => !cancelled && setListError(e.message))
    return () => {
      cancelled = true
    }
  }, [library])

  const remove = async (b: LibraryEntry): Promise<void> => {
    if (!window.confirm(`Delete "${b.title}" from this browser? This cannot be undone.`)) return
    try {
      await library!.remove(b.id)
      setBooks((list) => list?.filter((x) => x.id !== b.id) ?? null)
    } catch (e) {
      setListError((e as Error).message)
    }
  }

  return (
    <main className="welcome">
      <div className="welcome-inner">
        <div className="quire" aria-hidden>
          <span style={{ width: '100%' }} />
          <span style={{ width: '92%' }} />
          <span style={{ width: '97%' }} />
          <span style={{ width: '88%' }} />
        </div>
        <h1>Quire</h1>
        <p className="lede">A quiet place to write a book.</p>
        <div className="welcome-actions">
          <button className="btn primary" onClick={onNew}>
            Start a new book
          </button>
          {library ? (
            <button className="btn" onClick={onImport}>
              Import a backup
            </button>
          ) : (
            <button className="btn" onClick={onOpenFolder}>
              Open a book folder
            </button>
          )}
        </div>

        {library && books && books.length > 0 && (
          <section className="library" aria-label="Your books">
            <h2>Your books</h2>
            <ul>
              {books.map((b) => (
                <li key={b.id}>
                  <button className="library-open" onClick={() => onOpenSaved(b.id)}>
                    <span className="library-title">{b.title || 'Untitled book'}</span>
                    <span className="library-meta num">
                      {b.chapters} {b.chapters === 1 ? 'chapter' : 'chapters'} ·{' '}
                      {b.words.toLocaleString()} words
                    </span>
                  </button>
                  <button
                    className="chapter-delete"
                    title="Delete book"
                    aria-label={`Delete ${b.title || 'untitled book'}`}
                    onClick={() => remove(b)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="fine">
          {library
            ? 'Your books are saved in this browser, on this device only. Download a backup from Export to keep a copy.'
            : 'Every book is a plain folder of files that you own.'}
        </p>
        {(error || listError) && (
          <p className="error" role="alert">
            {error || listError}
          </p>
        )}
      </div>
    </main>
  )
}
