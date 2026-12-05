import { useEffect, useState } from 'react'
import { KINDS, type BibleEntry as Entry } from '../useBible'

export interface Mention {
  id: string
  title: string
  count: number
}

interface Props {
  entry: Entry
  /** 1-based position among events, for timeline entries. */
  eventNumber: number
  canMoveEarlier: boolean
  canMoveLater: boolean
  findMentions: (entry: Entry) => Promise<Mention[]>
  onChange: (change: Partial<Entry>) => void
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
  onOpenChapter: (id: string) => void
}

const SUMMARY_HINT: Record<Entry['kind'], string> = {
  character: 'Who they are at a glance',
  place: 'What it is and where',
  event: 'What happens',
  note: 'What this note is about'
}

export default function BibleEntry({
  entry,
  eventNumber,
  canMoveEarlier,
  canMoveLater,
  findMentions,
  onChange,
  onMove,
  onDelete,
  onOpenChapter
}: Props): React.JSX.Element {
  const label = KINDS.find((k) => k.kind === entry.kind)!.singular
  const hasName = entry.name.trim().length > 0

  // A result only counts while it matches the words currently being searched for;
  // until the next scan lands, `mentions` is null and the list shows "Searching…".
  const searchKey = `${entry.id}|${entry.name}|${entry.aliases}`
  const [result, setResult] = useState<{ key: string; list: Mention[] } | null>(null)
  const mentions = result?.key === searchKey ? result.list : null

  // Re-scan the chapters when the name or nicknames change (after a short pause).
  useEffect(() => {
    let cancelled = false
    const t = setTimeout(() => {
      findMentions(entry)
        .then((list) => !cancelled && setResult({ key: searchKey, list }))
        .catch(() => !cancelled && setResult({ key: searchKey, list: [] }))
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
    // searchKey already covers every field of `entry` that the scan reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, findMentions])

  const field = (suffix: string): string => `${entry.id}-${suffix}`

  return (
    <div className="editor-wrap">
      <div className="page-scroll">
        <article className="sheet bible-sheet">
          <header className="sheet-head">
            <p className="eyebrow">
              {entry.kind === 'event' ? `Event ${eventNumber} on the timeline` : label}
            </p>
            <input
              className="chapter-title"
              value={entry.name}
              aria-label={`${label} name`}
              placeholder={`Name this ${label.toLowerCase()}`}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </header>

          <div className="fields">
            {entry.kind === 'event' && (
              <div className="field">
                <label htmlFor={field('when')}>When</label>
                <input
                  id={field('when')}
                  value={entry.when}
                  placeholder="Winter, the year of the flood"
                  onChange={(e) => onChange({ when: e.target.value })}
                />
              </div>
            )}

            {entry.kind === 'character' && (
              <div className="field">
                <label htmlFor={field('aliases')}>Also called</label>
                <input
                  id={field('aliases')}
                  value={entry.aliases}
                  placeholder="Nicknames and titles, separated by commas"
                  onChange={(e) => onChange({ aliases: e.target.value })}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor={field('summary')}>In one line</label>
              <input
                id={field('summary')}
                value={entry.summary}
                placeholder={SUMMARY_HINT[entry.kind]}
                onChange={(e) => onChange({ summary: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor={field('body')}>Notes</label>
              <textarea
                id={field('body')}
                className="field-notes"
                value={entry.body}
                placeholder="Anything you need to remember while you write."
                onChange={(e) => onChange({ body: e.target.value })}
              />
            </div>
          </div>

          <section className="mentions" aria-label="Appears in">
            <h3>Appears in</h3>
            {!hasName ? (
              <p className="muted">
                Name this {label.toLowerCase()} to see which chapters mention it.
              </p>
            ) : mentions === null ? (
              <p className="muted">Searching your chapters…</p>
            ) : mentions.length === 0 ? (
              <p className="muted">No chapter mentions this {label.toLowerCase()} yet.</p>
            ) : (
              <ul>
                {mentions.map((m) => (
                  <li key={m.id}>
                    <button onClick={() => onOpenChapter(m.id)}>
                      <span>{m.title || 'Untitled chapter'}</span>
                      <span className="num muted">
                        {m.count} {m.count === 1 ? 'mention' : 'mentions'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <footer className="entry-actions">
            {entry.kind === 'event' && (
              <>
                <button className="btn" disabled={!canMoveEarlier} onClick={() => onMove(-1)}>
                  Move earlier
                </button>
                <button className="btn" disabled={!canMoveLater} onClick={() => onMove(1)}>
                  Move later
                </button>
              </>
            )}
            <button className="btn danger" onClick={onDelete}>
              Delete {label.toLowerCase()}
            </button>
          </footer>
        </article>
      </div>
    </div>
  )
}
