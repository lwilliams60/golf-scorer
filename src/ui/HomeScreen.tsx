import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { type Profile } from '../store/profile'
import { backend } from '../store/backend'
import { deleteMyRound, loadMyRounds, SNAPSHOT, type MyRound } from '../store/history'
import { focusAreas, summarise } from '../engine/stats'
import { FocusList, KeyStats } from './Insights'
import { RoundDock, RoundList } from './RoundList'
import { TabBar } from './TabBar'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

export function HomeScreen({ profile }: { profile: Profile }) {
  const [mine, setMine] = useState<MyRound[] | null>(null)
  const remove = async (code: string) => {
    setMine((list) => (list ?? []).filter((m) => m.round.code !== code))
    await deleteMyRound(code, profile.id)
  }
  useEffect(() => {
    loadMyRounds(profile)
      .then(setMine)
      .catch(() => setMine([]))
  }, [profile])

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
      <main className="pad stack withdock withtabs">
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
              <RoundList rounds={mine!.slice(0, 3)} onDelete={remove} />
              {mine!.length > 3 && (
                <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => go('rounds')}>
                  See all {mine!.length} rounds ›
                </button>
              )}
            </section>
          </>
        )}
        {mine === null && <p className="muted">Loading your rounds…</p>}
        {backend.kind === 'local' && <p className="muted small">Test mode: rounds are saved on this phone only until live sync is switched on.</p>}
      </main>
      <RoundDock />
      <TabBar on="home" />
    </div>
  )
}
