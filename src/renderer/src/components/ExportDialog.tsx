import { useEffect, useRef, useState } from 'react'

type Format = 'docx' | 'pdf' | 'epub' | 'markdown' | 'backup'

const FORMATS: { id: Format; name: string; note: string }[] = [
  {
    id: 'docx',
    name: 'Word document',
    note: 'Standard manuscript layout: 12 pt Times, double-spaced, with a title page and running header. For editors and agents.'
  },
  {
    id: 'pdf',
    name: 'PDF',
    note: '6 × 9 inch book layout with page numbers. For proofreading and print.'
  },
  { id: 'epub', name: 'EPUB', note: 'For e-readers, with a table of contents.' },
  { id: 'markdown', name: 'Markdown', note: 'The whole book as one plain-text file.' }
]

// The web app keeps books in the browser, so it also offers a backup, and its PDF goes through
// the browser's print window.
const WEB_BACKUP = {
  id: 'backup' as const,
  name: 'Backup (.zip)',
  note: 'Every file of your book, in the same layout as a desktop book folder. Import it again from the start screen.'
}
const WEB_PDF_NOTE =
  '6 × 9 inch book layout. Choose "Save as PDF" in your browser\'s print window. Works best in Chrome and Edge.'

interface Props {
  author: string
  onAuthor: (author: string) => void
  /** Saves everything to disk first, so the file matches what is on screen. */
  prepare: () => Promise<void>
  onClose: () => void
}

export default function ExportDialog({
  author,
  onAuthor,
  prepare,
  onClose
}: Props): React.JSX.Element {
  const [format, setFormat] = useState<Format>('docx')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ path: string; note?: string } | null>(null)
  const [error, setError] = useState('')
  const firstRadio = useRef<HTMLInputElement>(null)
  const isWeb = Boolean(window.api.library)
  const formats = isWeb
    ? [...FORMATS.map((f) => (f.id === 'pdf' ? { ...f, note: WEB_PDF_NOTE } : f)), WEB_BACKUP]
    : FORMATS

  useEffect(() => {
    firstRadio.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const run = async (): Promise<void> => {
    setBusy(true)
    setDone(null)
    setError('')
    try {
      await prepare()
      const res = await window.api.exportBook(format)
      if (res) setDone(res)
    } catch (e) {
      setError(`Could not export: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <h2 id="export-title">Export book</h2>

        <fieldset className="format-list" disabled={busy}>
          <legend className="sr-only">Format</legend>
          {formats.map((f, i) => (
            <label key={f.id} className={`format${format === f.id ? ' is-selected' : ''}`}>
              <input
                ref={i === 0 ? firstRadio : undefined}
                type="radio"
                name="format"
                value={f.id}
                checked={format === f.id}
                onChange={() => setFormat(f.id)}
              />
              <span className="format-name">{f.name}</span>
              <span className="format-note">{f.note}</span>
            </label>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor="export-author">Author name</label>
          <input
            id="export-author"
            value={author}
            placeholder="Appears on the title page"
            disabled={busy}
            onChange={(e) => onAuthor(e.target.value)}
          />
        </div>

        <div className="modal-status" aria-live="polite">
          {busy && <p className="muted">Exporting…</p>}
          {error && <p className="error">{error}</p>}
          {done && (
            <p className="muted">
              {done.note ? (
                done.note
              ) : isWeb ? (
                <>
                  Downloaded <span className="path">{done.path}</span>
                </>
              ) : (
                <>
                  Saved to <span className="path">{done.path}</span>{' '}
                  <button className="link-btn" onClick={() => window.api.revealPath(done.path)}>
                    Show in folder
                  </button>
                </>
              )}
            </p>
          )}
        </div>

        <div className="modal-actions">
          <button className="btn" onClick={onClose} disabled={busy}>
            {done ? 'Close' : 'Cancel'}
          </button>
          <button className="btn primary" onClick={run} disabled={busy}>
            {busy ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  )
}
