import { useEffect, useState } from 'react'
import { go } from '../nav'
import { cupBoard, matchLines, points } from '../engine/tournament'
import { localBackend } from '../store/backend'
import { myTournaments } from '../store/profile'
import { assembleTournament, dayText, type Tournament } from '../store/tournament'
import { assemble } from '../store/round'
import type { Round } from '../engine/types'

/** First question when starting: one round, or a tournament. */
export function NewScreen() {
  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('')}>
          ‹ Back
        </button>
        <h1>New round</h1>
      </header>
      <main className="pad stack">
        <div className="picks">
          <button className="pick" onClick={() => go('create')}>
            <strong>Single round</strong>
            <span>One round with your group. Any game, with or without a bet.</span>
          </button>
          <button className="pick" onClick={() => go('newtournament')}>
            <strong>Tournament</strong>
            <span>Ryder Cup style, team or singles events for up to 32 players, over one day or several.</span>
          </button>
        </div>
        <TournamentList />
      </main>
    </div>
  )
}

interface Listed {
  t: Tournament
  rounds: (Round | null)[]
}

/** Tournaments this player is in, as last seen on this phone. Opening one brings it up to date. */
export function TournamentList({ latest }: { latest?: unknown }) {
  const [list, setList] = useState<Listed[]>([])
  useEffect(() => {
    let alive = true
    const read = async (code: string): Promise<Listed[]> => {
      const e = await localBackend.load(code)
      const t = e && assembleTournament(code, e)
      if (!t) return []
      const rounds = t.rounds.map(async (r) => {
        const x = await localBackend.load(r.code)
        return x && assemble(r.code, x)
      })
      return [{ t, rounds: await Promise.all(rounds) }]
    }
    Promise.all(myTournaments().map(read)).then((all) => alive && setList(all.flat()))
    return () => {
      alive = false
    }
  }, [latest])
  if (!list.length) return null
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div className="sechead">
        <h2>Your tournaments</h2>
      </div>
      {list.map(({ t, rounds }) => {
        const board = t.setup.kind === 'cup' ? cupBoard(t.rounds.flatMap((r, k) => matchLines(r, rounds[k]))) : null
        return (
          <button className="rrow" key={t.code} onClick={() => go(`tournament/${t.code}`)}>
            <span>
              <strong>{t.setup.name}</strong>
              <span className="muted small">{datesText(t) || `${t.players.length} ${t.players.length === 1 ? 'player' : 'players'}`}</span>
            </span>
            <span>
              {board && board.matches > 0 ? (
                <strong style={{ fontSize: 17 }}>
                  {points(board.points[0])} – {points(board.points[1])}
                </strong>
              ) : (
                <span className="muted small">
                  {t.rounds.length || 'No'} {t.rounds.length === 1 ? 'round' : 'rounds'}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </section>
  )
}

/** The day or days a tournament covers. */
export function datesText(t: Tournament): string {
  const days = [...new Set(t.rounds.map((r) => r.date))]
  if (!days.length) return ''
  return days.length === 1 ? dayText(days[0]) : `${dayText(days[0])} to ${dayText(days[days.length - 1])}`
}
