import { KINDS, type BibleEntry, type EntryKind } from '../useBible'

interface Props {
  entries: BibleEntry[]
  activeId: string | null
  onSelect: (id: string) => void
  onAdd: (kind: EntryKind) => void
}

const UNTITLED: Record<EntryKind, string> = {
  character: 'Unnamed character',
  place: 'Unnamed place',
  event: 'Untitled event',
  note: 'Untitled note'
}

export default function BibleList({
  entries,
  activeId,
  onSelect,
  onAdd
}: Props): React.JSX.Element {
  return (
    <div className="bible-list">
      {entries.length === 0 && (
        <p className="bible-empty">
          Keep track of the people, places and events in your book. Add the first one below.
        </p>
      )}

      {KINDS.map(({ kind, plural }) => {
        const group = entries.filter((e) => e.kind === kind)
        if (group.length === 0) return null
        return (
          <section key={kind} className="bible-group" aria-label={plural}>
            <h3>
              {plural} <span className="num">{group.length}</span>
            </h3>
            <ul>
              {group.map((e, i) => {
                const sub = kind === 'event' ? e.when || e.summary : e.summary
                return (
                  <li key={e.id}>
                    <button
                      className={`bible-item${e.id === activeId ? ' is-active' : ''}`}
                      aria-current={e.id === activeId ? 'true' : undefined}
                      onClick={() => onSelect(e.id)}
                    >
                      {kind === 'event' && <span className="bible-no num">{i + 1}</span>}
                      <span className="bible-item-text">
                        <span className="bible-item-name">{e.name || UNTITLED[kind]}</span>
                        {sub && <span className="bible-item-sub">{sub}</span>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      <div className="bible-add" role="group" aria-label="Add to the story bible">
        {KINDS.map(({ kind, singular }) => (
          <button key={kind} onClick={() => onAdd(kind)}>
            <span aria-hidden>+</span> {singular}
          </button>
        ))}
      </div>
    </div>
  )
}
