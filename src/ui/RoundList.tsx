import { useState } from 'react'
import { go } from '../nav'
import { isUnfinished, type MyRound } from '../store/history'
import { money, shortDate } from './Insights'
import { SwipeRow } from './SwipeRow'

/** Round rows: tap to open, swipe an unfinished one left to delete it. */
export function RoundList({ rounds, onDelete }: { rounds: MyRound[]; onDelete: (code: string) => void }) {
  const [swiped, setSwiped] = useState<string | null>(null)
  return (
    <>
      {rounds.map((m) => {
        const holes = m.team?.holes ?? m.facts.holesPlayed
        const row = (
          <>
            <span>
              <strong>{m.round.course.name}</strong>
              <span className="muted small">
                {shortDate(m.round.date)}
                {m.games ? ` · ${m.games}` : ''}
              </span>
            </span>
            <span>
              <strong style={{ fontSize: 17 }}>
                {holes === 0 ? 'Not started' : (m.team?.gross ?? m.facts.gross)}
                {holes > 0 && holes < m.round.course.holes.length ? ` (${holes})` : ''}
              </strong>
              <span className={`small ${m.money > 0.001 ? 'good' : m.money < -0.001 ? 'bad' : 'muted'}`}>
                {holes === 0 ? '' : m.team ? 'Team score' : `${m.points} pts`}
                {holes > 0 && Math.abs(m.money) > 0.001 ? ` · ${m.money > 0 ? 'won' : 'lost'} ${money(m.money)}` : ''}
              </span>
            </span>
          </>
        )
        return isUnfinished(m) ? (
          <SwipeRow
            key={m.round.code}
            label={`unfinished round at ${m.round.course.name}`}
            open={swiped === m.round.code}
            onOpenChange={(o) => setSwiped(o ? m.round.code : null)}
            onOpen={() => go(`round/${m.round.code}`)}
            onDelete={() => {
              setSwiped(null)
              onDelete(m.round.code)
            }}
          >
            {row}
          </SwipeRow>
        ) : (
          <button className="rrow" key={m.round.code} onClick={() => go(`round/${m.round.code}`)}>
            {row}
          </button>
        )
      })}
      {rounds.some(isUnfinished) && <p className="muted small swipehint">Swipe left on an unfinished round to delete it.</p>}
    </>
  )
}

/** New round / Join with code, near the top of the home and rounds screens. */
export function StartButtons() {
  return (
    <div className="startbtns">
      <button className="primary" onClick={() => go('create')}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        New round
      </button>
      <button className="secondary" onClick={() => go('join')}>
        Join with code
      </button>
    </div>
  )
}
