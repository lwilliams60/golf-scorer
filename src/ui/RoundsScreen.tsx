import { useEffect, useMemo, useState } from 'react'
import type { Profile } from '../store/profile'
import { deleteMyRound, isUnfinished, loadAllRounds, type MyRound } from '../store/history'
import { RoundList, StartButtons } from './RoundList'
import { TabBar } from './TabBar'

export function RoundsScreen({ profile }: { profile: Profile }) {
  const [mine, setMine] = useState<MyRound[] | null>(null)
  useEffect(() => {
    loadAllRounds(profile)
      .then(setMine)
      .catch(() => setMine([]))
  }, [profile])
  const remove = async (code: string) => {
    setMine((list) => (list ?? []).filter((m) => m.round.code !== code))
    await deleteMyRound(code, profile.id)
  }
  const open = useMemo(() => (mine ?? []).filter(isUnfinished), [mine])
  const done = useMemo(() => (mine ?? []).filter((m) => !isUnfinished(m)), [mine])

  return (
    <div className="screen">
      <header className="top">
        <h1>Rounds</h1>
      </header>
      <main className="pad stack withtabs">
        <StartButtons />
        {!mine && <p className="muted">Loading your rounds…</p>}
        {mine && mine.length === 0 && (
          <section className="card">
            <strong>No rounds yet</strong>
            <p className="muted" style={{ marginBottom: 0 }}>
              Start a round, or join a friend's with their code. Every round you play will be listed here.
            </p>
          </section>
        )}
        {open.length > 0 && (
          <section className="stack" style={{ gap: 10 }}>
            <div className="sechead">
              <h2>Still in play</h2>
            </div>
            <RoundList rounds={open} onDelete={remove} />
          </section>
        )}
        {done.length > 0 && (
          <section className="stack" style={{ gap: 10 }}>
            <div className="sechead">
              <h2>Played</h2>
              <span className="muted small">
                {done.length} round{done.length === 1 ? '' : 's'}
              </span>
            </div>
            <RoundList rounds={done} onDelete={remove} />
          </section>
        )}
      </main>
      <TabBar on="rounds" />
    </div>
  )
}
