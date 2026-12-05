import { useCallback, useRef, useState } from 'react'

export type EntryKind = 'character' | 'place' | 'event' | 'note'

export interface BibleEntry {
  id: string
  kind: EntryKind
  name: string
  summary: string
  body: string
  /** Characters only: other names the text uses, comma-separated. */
  aliases: string
  /** Events only: free text such as "Winter, the year of the flood". */
  when: string
}

export const KINDS: { kind: EntryKind; singular: string; plural: string }[] = [
  { kind: 'character', singular: 'Character', plural: 'Characters' },
  { kind: 'place', singular: 'Place', plural: 'Places' },
  { kind: 'event', singular: 'Event', plural: 'Timeline' },
  { kind: 'note', singular: 'Note', plural: 'Notes' }
]

const KIND_SET = new Set<string>(KINDS.map((k) => k.kind))

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Accepts whatever bible.json held and keeps only well-formed entries. */
function normalize(raw: unknown[]): BibleEntry[] {
  const out: BibleEntry[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    if (typeof o.id !== 'string' || typeof o.kind !== 'string' || !KIND_SET.has(o.kind)) continue
    out.push({
      id: o.id,
      kind: o.kind as EntryKind,
      name: str(o.name),
      summary: str(o.summary),
      body: str(o.body),
      aliases: str(o.aliases),
      when: str(o.when)
    })
  }
  return out
}

export function useBible(onError: (message: string) => void): {
  entries: BibleEntry[]
  load: () => Promise<void>
  flush: () => Promise<void>
  add: (kind: EntryKind) => string
  patch: (id: string, change: Partial<BibleEntry>) => void
  remove: (id: string) => void
  moveEvent: (id: string, direction: -1 | 1) => void
} {
  const [entries, setEntries] = useState<BibleEntry[]>([])
  // Latest entries for async code, so saves never write stale state.
  const ref = useRef<BibleEntry[]>([])
  // bible.json writes run one at a time.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (dirty.current) {
      dirty.current = false
      queue.current = queue.current
        .then(() => window.api.saveBible(ref.current))
        .catch((e: Error) => onError(`Could not save the story bible: ${e.message}`))
    }
    await queue.current
  }, [onError])

  const commit = useCallback(
    (fn: (list: BibleEntry[]) => BibleEntry[]) => {
      ref.current = fn(ref.current)
      setEntries(ref.current)
      dirty.current = true
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, 600)
    },
    [flush]
  )

  const load = useCallback(async () => {
    ref.current = []
    setEntries([])
    try {
      ref.current = normalize(await window.api.loadBible())
      setEntries(ref.current)
    } catch (e) {
      onError(`Could not read the story bible: ${(e as Error).message}`)
    }
  }, [onError])

  const add = useCallback(
    (kind: EntryKind): string => {
      const id = crypto.randomUUID()
      commit((l) => [...l, { id, kind, name: '', summary: '', body: '', aliases: '', when: '' }])
      return id
    },
    [commit]
  )

  const patch = useCallback(
    (id: string, change: Partial<BibleEntry>) =>
      commit((l) => l.map((e) => (e.id === id ? { ...e, ...change } : e))),
    [commit]
  )

  const remove = useCallback((id: string) => commit((l) => l.filter((e) => e.id !== id)), [commit])

  // Swaps an event with its neighbouring event, so the timeline order is the array order.
  const moveEvent = useCallback(
    (id: string, direction: -1 | 1) =>
      commit((l) => {
        const events = l.filter((e) => e.kind === 'event')
        const at = events.findIndex((e) => e.id === id)
        const other = events[at + direction]
        if (at < 0 || !other) return l
        const next = [...l]
        const a = next.findIndex((e) => e.id === id)
        const b = next.findIndex((e) => e.id === other.id)
        ;[next[a], next[b]] = [next[b], next[a]]
        return next
      }),
    [commit]
  )

  return { entries, load, flush, add, patch, remove, moveEvent }
}
