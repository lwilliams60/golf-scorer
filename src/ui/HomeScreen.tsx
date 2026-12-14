import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { recentEvents, type Profile } from '../store/profile'
import { backend } from '../store/backend'
import { deleteMyRound, isUnfinished, loadMyRounds, SNAPSHOT, type MyRound } from '../store/history'
import { focusAreas, summarise } from '../engine/stats'
import { FocusList, KeyStats, money, shortDate } from './Insights'
import { SwipeRow } from './SwipeRow'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

export function HomeScreen({ profile }: { profile: Profile }) {
  const [mine, setMine] = useState<MyRound[] | null>(null)
  const [swiped, setSwiped] = useState<string | null>(null)
  const remove = async (code: string) => {
    setSwiped(null)
    setMine((list) => (list ?? []).filter((m) => m.round.code !== code))
    await deleteMyRound(code, profile.id)
  }
  useEffect(() => {
    loadMyRounds(profile)
      .then(setMine)
      .catch(() => setMine([]))
  }, [profile])

  const [events] = useState(recentEvents)
  const last = useMemo(() => (mine ?? []).slice(0, SNAPSHOT), [mine])
  const summary = useMemo(() => summarise(last.map((m) => m.facts)), [last])
  const focus = useMemo(() => focusAreas(summary, profile.handicapIndex), [summary, profile.handicapIndex])
  const initials = profile.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="screen">
      <header className="top">
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <div className="hello">
          <strong>
            {greeting()}, {profile.name.split(' ')[0]}
          </strong>
          <span>Handicap Index {profile.handicapIndex}</span>
        </div>
        <button className="iconbtn" aria-label="Your details" onClick={() => go('profile')}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </button>
      </header>
      <main className="pad stack withdock">
        {mine && mine.length === 0 && (
          <section className="card">
            <strong>Your stats start here</strong>
            <p className="muted" style={{ marginBottom: 0 }}>
              Play a round and log a few taps per hole: tee shot, approach, first putt and putts. Your snapshot, strokes gained and what to work on will appear
              here.
            </p>
          </section>
        )}

        {last.length > 0 && (
          <>
            <section className="stack" style={{ gap: 10 }}>
              <div className="sechead">
                <h2>Your snapshot</h2>
                <span className="muted small">
                  Last {last.length} round{last.length > 1 ? 's' : ''}
                </span>
              </div>
              <KeyStats s={summary} index={profile.handicapIndex} />
              <button className="secondary block" style={{ marginTop: 0 }} onClick={() => go('stats')}>
                View more stats ›
              </button>
            </section>
            <FocusList focus={focus} index={profile.handicapIndex} />
            <section className="stack" style={{ gap: 10 }}>
              <div className="sechead">
                <h2>Recent rounds</h2>
              </div>
              {mine!.slice(0, 5).map((m) => {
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
                        {m.facts.gross}
                        {m.facts.holesPlayed < 18 ? ` (${m.facts.holesPlayed})` : ''}
                      </strong>
                      <span className={`small ${m.money > 0.001 ? 'good' : m.money < -0.001 ? 'bad' : 'muted'}`}>
                        {m.points} pts
                        {Math.abs(m.money) > 0.001 ? ` · ${m.money > 0 ? 'won' : 'lost'} ${money(m.money)}` : ''}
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
                    onDelete={() => remove(m.round.code)}
                  >
                    {row}
                  </SwipeRow>
                ) : (
                  <button className="rrow" key={m.round.code} onClick={() => go(`round/${m.round.code}`)}>
                    {row}
                  </button>
                )
              })}
              {mine!.slice(0, 5).some(isUnfinished) && <p className="muted small swipehint">Swipe left on an unfinished round to delete it.</p>}
            </section>
          </>
        )}
        {mine === null && <p className="muted">Loading your rounds…</p>}
        <section className="stack" style={{ gap: 10 }}>
          <div className="sechead">
            <h2>Team events</h2>
          </div>
          {events.map((e) => (
            <button className="rrow" key={e.code} onClick={() => go(`event/${e.code}`)}>
              <span>
                <strong>{e.name}</strong>
                <span className="muted small">Code {e.code}</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          ))}
          <button className="secondary block" style={{ marginTop: 0 }} onClick={() => go('event-new')}>
            {events.length ? 'Start another team event' : 'Start a team event'}
          </button>
          {events.length === 0 && (
            <p className="muted small" style={{ margin: 0 }}>
              Two teams, several sessions of four-ball, foursomes, greensomes, scramble or singles, and a live points board. For 2 to 32 players.
            </p>
          )}
        </section>
        {backend.kind === 'local' && <p className="muted small">Test mode: rounds are saved on this phone only until live sync is switched on.</p>}
      </main>
      <div className="dock">
        <div>
          <button className="primary" onClick={() => go('create')}>
            Start a round
          </button>
          <button className="secondary" onClick={() => go('join')}>
            Join with code
          </button>
        </div>
      </div>
    </div>
  )
}
