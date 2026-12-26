import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { type Profile } from '../store/profile'
import { backend } from '../store/backend'
import { deleteMyRound, hasStats, loadAllRounds, SNAPSHOT, type MyRound } from '../store/history'
import { focusAreas, summarise } from '../engine/stats'
import { statsView } from '../engine/statsView'
import { benchmarkFor, hcpLabel } from '../data/benchmarks'
import { FocusList, KeyStats } from './Insights'
import { RoundList, StartButtons } from './RoundList'
import { indexText } from '../engine/handicap'
import { TournamentList } from './NewScreen'
import { TabBar } from './TabBar'
import { photo } from './Photo'
import { TrendLine } from './StatsCharts'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

export function HomeScreen({ profile }: { profile: Profile }) {
  const [all, setAll] = useState<MyRound[] | null>(null)
  const mine = useMemo(() => all && all.filter(hasStats), [all])
  const remove = async (code: string) => {
    setAll((list) => (list ?? []).filter((m) => m.round.code !== code))
    await deleteMyRound(code, profile.id)
  }
  useEffect(() => {
    loadAllRounds(profile)
      .then(setAll)
      .catch(() => setAll([]))
  }, [profile])

  const last = useMemo(() => (mine ?? []).slice(0, SNAPSHOT), [mine])
  const summary = useMemo(() => summarise(last.map((m) => m.facts)), [last])
  const trend = useMemo(() => statsView((mine ?? []).map((m) => m.facts)).trend, [mine])
  const focus = useMemo(() => focusAreas(summary, profile.handicapIndex), [summary, profile.handicapIndex])
  const initials = profile.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="screen">
      <header className="phero home" style={photo}>
        <div className="phero-top">
          <div>
            <h1>
              {greeting()}, {profile.name.split(' ')[0]}
            </h1>
            {mine?.[0] && <p>{mine[0].round.course.name}</p>}
          </div>
          <button className="avatar" aria-label="Your details" onClick={() => go('profile')}>
            {initials}
          </button>
        </div>
      </header>
      <main className="pad stack homesheet withtabs">
        <div className="hcp">
          <div>
            <span className="l">Handicap Index</span>
            <span className="big">{indexText(profile.handicapIndex)}</span>
          </div>
          <TrendLine trend={trend} typical={benchmarkFor(profile.handicapIndex).toPar} />
        </div>
        <StartButtons />
        <TournamentList latest={all} />
        {mine && mine.length === 0 && (
          <section className="card">
            <h2 className="ct">Your stats start here</h2>
            <p className="muted" style={{ marginBottom: 0 }}>
              Play a round and log a few taps per hole: tee shot, approach, first putt and putts. Your snapshot, strokes gained and what to work on will appear
              here.
            </p>
          </section>
        )}

        {last.length > 0 && (
          <>
            <section className="stack">
              <div className="sechead">
                <h2>{last.length > 1 ? `Your last ${last.length} rounds` : 'Your last round'}</h2>
                <span className="muted small">line = typical {hcpLabel(profile.handicapIndex)}</span>
              </div>
              <KeyStats s={summary} index={profile.handicapIndex} />
              <button className="secondary block" style={{ marginTop: 0 }} onClick={() => go('stats')}>
                View more stats
              </button>
            </section>
            <FocusList focus={focus} index={profile.handicapIndex} />
          </>
        )}
        {all && all.length > 0 && (
          <section className="stack" style={{ gap: 10 }}>
            <div className="sechead">
              <h2>Recent rounds</h2>
            </div>
            <RoundList rounds={all.slice(0, 3)} onDelete={remove} />
            {all.length > 3 && (
              <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => go('rounds')}>
                See all {all.length} rounds ›
              </button>
            )}
          </section>
        )}
        {all === null && <p className="muted">Loading your rounds…</p>}
        {backend.kind === 'local' && <p className="muted small">Test mode: rounds are saved on this phone only until live sync is switched on.</p>}
      </main>
      <TabBar on="home" />
    </div>
  )
}
