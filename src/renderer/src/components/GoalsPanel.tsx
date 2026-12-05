import { useState } from 'react'

export interface Goals {
  total?: number
  daily?: number
}

interface Props {
  /** Words in the whole book right now. */
  total: number
  /** Net words written today. */
  today: number
  goals: Goals
  onChange: (goals: Goals) => void
}

function Progress({ label, value }: { label: string; value: number }): React.JSX.Element {
  const clamped = Math.min(1, Math.max(0, value))
  return (
    <div className="goal">
      <p className="goal-label">
        <span>{label}</span>
        <span className="num">{value >= 1 ? 'Reached' : `${Math.round(clamped * 100)}%`}</span>
      </p>
      <div
        className="goal-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
      >
        <span className="goal-fill" style={{ width: `${clamped * 100}%` }} />
      </div>
    </div>
  )
}

/** Parses a words field: blank clears the goal, anything else must be a whole number >= 1. */
function parseGoal(text: string): number | undefined | null {
  if (text.trim() === '') return undefined
  const n = Number(text)
  return Number.isInteger(n) && n >= 1 ? n : null
}

export default function GoalsPanel({ total, today, goals, onChange }: Props): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [totalText, setTotalText] = useState(goals.total ? String(goals.total) : '')
  const [dailyText, setDailyText] = useState(goals.daily ? String(goals.daily) : '')

  const hasGoals = Boolean(goals.total || goals.daily)

  const commit = (nextTotal: string, nextDaily: string): void => {
    const t = parseGoal(nextTotal)
    const d = parseGoal(nextDaily)
    // Wait until both fields are valid, so a half-typed value never changes a goal.
    if (t === null || d === null) return
    onChange({ total: t, daily: d })
  }

  return (
    <section className="goals" aria-label="Writing goals">
      {goals.total ? (
        <Progress
          label={`${total.toLocaleString()} of ${goals.total.toLocaleString()} words`}
          value={total / goals.total}
        />
      ) : null}
      {goals.daily ? (
        <Progress
          label={`Today ${today.toLocaleString()} of ${goals.daily.toLocaleString()}`}
          value={today / goals.daily}
        />
      ) : today > 0 ? (
        <p className="goal-today">
          Today <span className="num">+{today.toLocaleString()}</span> words
        </p>
      ) : null}

      <button className="link-btn" aria-expanded={editing} onClick={() => setEditing((e) => !e)}>
        {editing ? 'Done' : hasGoals ? 'Edit goals' : 'Set word goals'}
      </button>

      {editing && (
        <div className="goal-form">
          <label>
            <span>Book length</span>
            <input
              inputMode="numeric"
              placeholder="80000"
              value={totalText}
              aria-invalid={parseGoal(totalText) === null}
              onChange={(e) => {
                setTotalText(e.target.value)
                commit(e.target.value, dailyText)
              }}
            />
            <small>words</small>
          </label>
          <label>
            <span>Each day</span>
            <input
              inputMode="numeric"
              placeholder="500"
              value={dailyText}
              aria-invalid={parseGoal(dailyText) === null}
              onChange={(e) => {
                setDailyText(e.target.value)
                commit(totalText, e.target.value)
              }}
            />
            <small>words</small>
          </label>
        </div>
      )}
    </section>
  )
}
