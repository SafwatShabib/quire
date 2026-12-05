import { useState } from 'react'
import GoalsPanel, { type Goals } from './GoalsPanel'

interface Chapter {
  id: string
  title: string
  words?: number
}

export type Mode = 'manuscript' | 'bible'

interface Props {
  title: string
  chapters: Chapter[]
  activeId: string | null
  mode: Mode
  onMode: (mode: Mode) => void
  /** Rendered in place of the chapter list while the story bible is open. */
  bible: React.ReactNode
  goals: Goals
  /** Net words written today. */
  todayWords: number
  onGoals: (goals: Goals) => void
  onDesign: () => void
  onExport: () => void
  /** Leave this book and return to the welcome screen. */
  onClose: () => void
  onSelect: (id: string) => void
  onRenameBook: (title: string) => void
  onReorder: (from: number, to: number) => void
  onDelete: (id: string) => void
  onAdd: () => void
}

export default function Binder({
  title,
  chapters,
  activeId,
  mode,
  onMode,
  bible,
  goals,
  todayWords,
  onGoals,
  onDesign,
  onExport,
  onClose,
  onSelect,
  onRenameBook,
  onReorder,
  onDelete,
  onAdd
}: Props): React.JSX.Element {
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  const end = (): void => {
    setDragFrom(null)
    setOverIndex(null)
  }

  const total = chapters.reduce((sum, c) => sum + (c.words ?? 0), 0)
  const longest = Math.max(1, ...chapters.map((c) => c.words ?? 0))

  return (
    <aside className="binder" aria-label="Chapters">
      <header className="binder-head">
        <button className="back" onClick={onClose}>
          <span aria-hidden>‹</span> {window.api.library ? 'Your books' : 'Close book'}
        </button>
        <input
          className="book-title"
          value={title}
          aria-label="Book title"
          placeholder="Untitled book"
          onChange={(e) => onRenameBook(e.target.value)}
        />
        <p className="book-meta">
          <span className="num">{chapters.length}</span>{' '}
          {chapters.length === 1 ? 'chapter' : 'chapters'} ·{' '}
          <span className="num">{total.toLocaleString()}</span> words
        </p>
      </header>

      <GoalsPanel total={total} today={todayWords} goals={goals} onChange={onGoals} />

      <div className="mode-switch" role="group" aria-label="Show">
        <button aria-pressed={mode === 'manuscript'} onClick={() => onMode('manuscript')}>
          Manuscript
        </button>
        <button aria-pressed={mode === 'bible'} onClick={() => onMode('bible')}>
          Story bible
        </button>
      </div>

      {mode === 'bible' ? (
        bible
      ) : (
        <>
          <ul className="chapter-list">
            {chapters.map((c, i) => {
              const words = c.words ?? 0
              const drop =
                overIndex === i && dragFrom !== null && dragFrom !== i
                  ? dragFrom < i
                    ? 'drop-below'
                    : 'drop-above'
                  : ''
              return (
                <li
                  key={c.id}
                  className={[
                    'chapter',
                    c.id === activeId ? 'is-active' : '',
                    dragFrom === i ? 'is-dragging' : '',
                    drop
                  ].join(' ')}
                  onDragOver={(e) => {
                    if (dragFrom === null) return
                    e.preventDefault()
                    setOverIndex(i)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragFrom !== null && dragFrom !== i) onReorder(dragFrom, i)
                    end()
                  }}
                >
                  <span
                    className="chapter-no num"
                    draggable
                    title="Drag to reorder"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      const row = e.currentTarget.closest('li')
                      if (row) e.dataTransfer.setDragImage(row, 16, 16)
                      setDragFrom(i)
                    }}
                    onDragEnd={end}
                  >
                    {i + 1}
                  </span>
                  <button
                    className="chapter-open"
                    aria-current={c.id === activeId ? 'true' : undefined}
                    onClick={() => onSelect(c.id)}
                  >
                    <span className="chapter-name">{c.title || 'Untitled chapter'}</span>
                    <span className="chapter-words num">
                      {words ? words.toLocaleString() : '—'}
                    </span>
                    <span className="edge" aria-hidden>
                      <span
                        className="edge-stack"
                        style={{ width: `${(words / longest) * 100}%` }}
                      />
                    </span>
                  </button>
                  {chapters.length > 1 && (
                    <button
                      className="chapter-delete"
                      title="Delete chapter"
                      aria-label={`Delete ${c.title || 'untitled chapter'}`}
                      onClick={() => onDelete(c.id)}
                    >
                      ×
                    </button>
                  )}
                </li>
              )
            })}
          </ul>

          <button className="add-chapter" onClick={onAdd}>
            <span aria-hidden>+</span> New chapter
          </button>
        </>
      )}

      <div className="binder-footer">
        <button className="export-btn" onClick={onDesign}>
          Book design &amp; cover…
        </button>
        <button className="export-btn" onClick={onExport}>
          Export book…
        </button>
      </div>
    </aside>
  )
}
