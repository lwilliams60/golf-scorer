import { useState } from 'react'
import { CONTESTS, contestInfo, contestLeader, distanceText, parseDistance, prizes, usualHoles } from '../engine/contests'
import type { ContestType, Course, Prizes, Round } from '../engine/types'
import { key } from '../store/round'

const names = (round: Round, ids: string[]) => ids.map((id) => round.players.find((p) => p.id === id)?.name ?? '?').join(' & ')

/** Who holds each prize so far. */
export function PrizeRows({ round }: { round: Round }) {
  const all = prizes(round)
  return CONTESTS.map(({ id, label }) => {
    const rows = all.filter((p) => p.type === id)
    if (!rows.length) return null
    return (
      <div className="prizes" key={id}>
        <h4>{label}</h4>
        <ul>
          {rows.map(({ hole, leader }) => (
            <li key={hole}>
              <span className="muted">Hole {round.course.holes[hole].n}</span>
              {leader ? (
                <>
                  <strong>{names(round, leader.players)}</strong>
                  <span>{distanceText(id, leader.distance)}</span>
                </>
              ) : (
                <span className="muted">Nobody yet</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    )
  })
}

/** On the scorecard of a prize hole: who leads, and a place to enter someone in your group. */
export function PrizeEntry({ round, hole, group, me, set }: { round: Round; hole: number; group: string[]; me: string; set: (k: string, v: unknown) => Promise<void> }) {
  return CONTESTS.filter((c) => round.prizes?.[c.id]?.includes(hole)).map((c) => <OnePrize key={`${c.id}${hole}`} type={c.id} round={round} hole={hole} group={group} me={me} set={set} />)
}

function OnePrize({ type, round, hole, group, me, set }: { type: ContestType; round: Round; hole: number; group: string[]; me: string; set: (k: string, v: unknown) => Promise<void> }) {
  const { label, unit, rule } = contestInfo(type)
  const [who, setWho] = useState(group.includes(me) ? me : group[0])
  const [text, setText] = useState('')
  const leader = contestLeader(round, type, hole)
  const v = parseDistance(type, text)
  const mine = group.flatMap((id) => {
    const d = round.distances?.[type]?.[id]?.[hole]
    return d == null ? [] : [{ id, d }]
  })
  return (
    <section className="prize" aria-label={label}>
      <strong>{label}</strong>
      <p>{leader ? `${names(round, leader.players)} ${leader.players.length > 1 ? 'share the lead' : 'leads'} at ${distanceText(type, leader.distance)}.` : 'Nobody has a distance yet.'}</p>
      {group.includes(me) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (v === null) return
            set(key.distance(type, who, hole), v)
            setText('')
          }}
        >
          <select aria-label={`${label}: player`} value={who} onChange={(e) => setWho(e.target.value)}>
            {group.map((id) => (
              <option key={id} value={id}>
                {names(round, [id])}
              </option>
            ))}
          </select>
          <span className="dist">
            <input inputMode="decimal" aria-label={`${label}: distance in ${unit === 'ft' ? 'feet' : 'yards'}`} value={text} onChange={(e) => setText(e.target.value)} />
            <span className="muted">{unit}</span>
          </span>
          <button className="primary" disabled={v === null}>
            Save
          </button>
        </form>
      )}
      {mine.map(({ id, d }) => (
        <div className="entered" key={id}>
          <span>
            {names(round, [id])}: {distanceText(type, d)}
          </span>
          {group.includes(me) && (
            <button className="link" aria-label={`Remove ${names(round, [id])}'s ${label.toLowerCase()} distance`} onClick={() => set(key.distance(type, id, hole), null)}>
              Remove
            </button>
          )}
        </div>
      ))}
      <p className="muted small">{rule} Leave it blank if nobody beats the leader.</p>
    </section>
  )
}

/** Choosing the prizes for a tournament round, and the holes they are on. */
export function PrizePicker({ course, value, onChange }: { course: Course | undefined; value: Prizes; onChange: (p: Prizes) => void }) {
  return CONTESTS.map(({ id, label, rule }) => {
    const holes = value[id]
    return (
      <div className={`game ${holes ? 'on' : ''}`} key={id}>
        <label className="check">
          <input type="checkbox" checked={Boolean(holes)} disabled={!course} onChange={(e) => onChange({ ...value, [id]: e.target.checked ? usualHoles(course!, id) : undefined })} />
          <strong>{label}</strong>
        </label>
        <p className="muted small">{course ? rule : 'Choose a course first.'}</p>
        {holes && course && (
          <>
            <div className="holepick" role="group" aria-label={`${label} holes`}>
              {course.holes.map((h, i) => (
                <button key={i} type="button" className={holes.includes(i) ? 'on' : ''} aria-pressed={holes.includes(i)} aria-label={`Hole ${h.n}, par ${h.par_m}`} onClick={() => onChange({ ...value, [id]: holes.includes(i) ? holes.filter((x) => x !== i) : [...holes, i].sort((a, b) => a - b) })}>
                  {h.n}
                  <small>Par {h.par_m}</small>
                </button>
              ))}
            </div>
            {!holes.length && <p className="warn small">Pick at least one hole, or untick {label.toLowerCase()}.</p>}
          </>
        )}
      </div>
    )
  })
}
