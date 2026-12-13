import { useEffect, useMemo, useRef, useState } from 'react'
import { go } from '../nav'
import type { Profile } from '../store/profile'
import { loadMyRounds, SNAPSHOT, type MyRound } from '../store/history'
import { summarise, type Summary } from '../engine/stats'
import { clubKind, clubShort, parseSimCsv, simDrills, summariseClubs, type ClubSummary, type Drill } from '../engine/sim'
import { addSession, allShots, loadSessions, removeSession } from '../store/sim'
import { newId } from '../store/round'
import { courseFacts, readCoachReply, type CoachReply, type CoachRequest } from '../engine/coachPrompt'
import { shortDate } from './Insights'

export function PracticeScreen({ profile }: { profile: Profile }) {
  const [sessions, setSessions] = useState(loadSessions)
  const [mine, setMine] = useState<MyRound[]>([])
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    loadMyRounds(profile).then(setMine)
  }, [profile])
  const clubs = useMemo(() => summariseClubs(allShots(sessions)), [sessions])
  const course = useMemo(() => (mine.length ? summarise(mine.slice(0, SNAPSHOT).map((m) => m.facts)) : null), [mine])
  const drills = useMemo(() => simDrills(clubs, course), [clubs, course])

  async function onFile(f: File) {
    setMsg(null)
    const r = parseSimCsv(await f.text())
    if (!r.shots.length) {
      setMsg({ text: `${r.problem ?? 'Nothing could be read from that file.'} Export the session as a CSV file and try again.`, bad: true })
      return
    }
    addSession({ id: newId(), date: new Date().toISOString().slice(0, 10), source: r.source, fileName: f.name, shots: r.shots })
    setSessions(loadSessions())
    const n = new Set(r.shots.map((s) => s.club)).size
    setMsg({ text: `Added ${r.shots.length} shots with ${n} club${n === 1 ? '' : 's'} from ${r.source}.${r.skipped ? ` ${r.skipped} rows without a club or carry were skipped.` : ''}` })
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('stats')}>
          ‹ Stats
        </button>
        <h1>Practice data</h1>
      </header>
      <main className="pad practice">
        <section className="card">
          <h2 className="ct">Import from your simulator</h2>
          <p className="muted small">
            Export a session as a CSV file from TrackMan, Garmin R10, Rapsodo, Foresight, SkyTrak or most other launch monitors, then pick the file here. Metres are
            converted to yards.
          </p>
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onFile(f)
              e.target.value = ''
            }}
          />
          <button className="primary block" onClick={() => file.current?.click()}>
            Choose CSV file
          </button>
          {msg && <p className={`small ${msg.bad ? 'warn' : ''}`}>{msg.text}</p>}
          {sessions.length > 0 && (
            <details className="sessions">
              <summary className="muted small">
                {sessions.length} session{sessions.length === 1 ? '' : 's'} · {allShots(sessions).length} shots
              </summary>
              <ul>
                {sessions.map((s) => (
                  <li key={s.id}>
                    <span className="small">
                      {shortDate(s.date)} · {s.source} · {s.shots.length} shots
                    </span>
                    <button
                      className="link small"
                      onClick={() => {
                        removeSession(s.id)
                        setSessions(loadSessions())
                      }}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {clubs.length > 0 ? (
          <>
            <Bag clubs={clubs} />
            <AiCoach req={{ handicapIndex: profile.handicapIndex, clubs, course: courseFacts(course), ruleDrills: drills.map((d) => d.title) }} />
            <section className="card">
              <h2 className="ct">Your drills</h2>
              <p className="cs">
                Long game and approach, from your simulator numbers{course ? ` and your last ${Math.min(SNAPSHOT, mine.length)} rounds` : ''}.
              </p>
              {drills.length ? (
                drills.map((d, i) => <DrillCard key={i} d={d} />)
              ) : (
                <p className="muted small">Nothing stands out. Your carry and spread look consistent. Import another session after your next practice to keep track.</p>
              )}
            </section>
          </>
        ) : (
          sessions.length > 0 && <p className="muted small">Each club needs at least 3 shots before it shows here.</p>
        )}
      </main>
    </div>
  )
}

function Bag({ clubs }: { clubs: ClubSummary[] }) {
  const max = Math.max(...clubs.map((c) => c.carryHigh))
  const scale = (x: number) => (x / (max * 1.04)) * 100
  const hasSide = clubs.some((c) => c.sideLow != null)
  return (
    <section className="card">
      <h2 className="ct">My bag</h2>
      <p className="cs">Typical carry, with the range most shots land in</p>
      <div className="bag">
        {clubs.map((c) => (
          <div className="bag-row" key={c.club}>
            <span className="bag-club">{clubShort(c.club)}</span>
            <span className="bag-track">
              <span className="bag-range" style={{ left: `${scale(c.carryLow)}%`, width: `${Math.max(scale(c.carryHigh) - scale(c.carryLow), 1.5)}%` }} />
              <span className={`bag-dot ${clubKind(c.club)}`} style={{ left: `${scale(c.carry)}%` }} />
            </span>
            <span className="bag-carry">
              <b>{c.carry}</b>
              <span className="muted"> yds</span>
            </span>
          </div>
        ))}
      </div>
      {hasSide && (
        <>
          <h3 className="csub">Left and right</h3>
          <div className="bag">
            {clubs
              .filter((c) => c.sideLow != null)
              .map((c) => {
                const w = 40
                const pos = (x: number) => 50 + (Math.max(-w, Math.min(w, x)) / w) * 50
                return (
                  <div className="bag-row" key={c.club}>
                    <span className="bag-club">{clubShort(c.club)}</span>
                    <span className="bag-track side">
                      <span className="bag-centre" />
                      <span className="bag-range" style={{ left: `${pos(c.sideLow!)}%`, width: `${Math.max(pos(c.sideHigh!) - pos(c.sideLow!), 1.5)}%` }} />
                      <span className={`bag-dot ${clubKind(c.club)}`} style={{ left: `${pos(c.sideBias!)}%` }} />
                    </span>
                    <span className="bag-carry small">{c.sideHigh! - c.sideLow!} yds wide</span>
                  </div>
                )
              })}
          </div>
          <p className="muted small bag-axis">
            <span>Left</span>
            <span>Target</span>
            <span>Right</span>
          </p>
        </>
      )}
    </section>
  )
}

function DrillCard({ d }: { d: Drill }) {
  return (
    <div className="drill">
      <span className={`drill-tag ${d.area}`}>{d.area === 'long' ? 'Long game' : 'Approach'}</span>
      <h3>{d.title}</h3>
      <p className="small">{d.why}</p>
      <ol className="small">
        {d.how.map((h, i) => (
          <li key={i}>{h}</li>
        ))}
      </ol>
    </div>
  )
}

/** A short link from the stats tabs to the practice screen. */
export function PracticeLink({ area, s }: { area: 'long' | 'approach'; s: Summary }) {
  const sessions = loadSessions()
  const top = sessions.length ? simDrills(summariseClubs(allShots(sessions)), s).find((d) => d.area === area) : null
  return (
    <button className="practice-link" onClick={() => go('practice')}>
      <span>
        <b>{sessions.length ? (top ? `Drill: ${top.title}` : 'Your simulator data') : 'Got simulator or TrackMan data?'}</b>
        <span className="muted small">{sessions.length ? 'See your bag and drills' : 'Import it for drills matched to your game'}</span>
      </span>
      <span aria-hidden="true">›</span>
    </button>
  )
}

const COACH_KEY = 'golf:coach'

function AiCoach({ req }: { req: CoachRequest }) {
  const sig = JSON.stringify(req)
  const [reply, setReply] = useState<CoachReply | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COACH_KEY) ?? 'null')
      return saved?.sig === sig ? readCoachReply(saved.reply) : null
    } catch {
      return null
    }
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function ask() {
    setBusy(true)
    setErr('')
    try {
      const r = await fetch('/api/coach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: sig })
      const j = await r.json().catch(() => null)
      const out = r.ok ? readCoachReply(j) : null
      if (out) {
        setReply(out)
        try {
          localStorage.setItem(COACH_KEY, JSON.stringify({ sig, reply: out }))
        } catch {
          /* storage full */
        }
      } else
        setErr(
          j?.error === 'not_configured'
            ? "The AI coach isn't switched on yet. The drills below still work."
            : j?.error === 'busy'
              ? 'The coach is busy. Try again in a minute.'
              : "Couldn't reach the coach. Check your signal and try again.",
        )
    } catch {
      setErr("Couldn't reach the coach. Check your signal and try again.")
    }
    setBusy(false)
  }

  return (
    <section className="card ai-coach">
      <h2 className="ct">AI coach</h2>
      <p className="cs">Reads your simulator numbers and recent rounds, and picks what to practise for your long game and approach play.</p>
      {reply ? (
        <>
          <p className="ai-summary">{reply.summary}</p>
          {reply.drills.map((d, i) => (
            <DrillCard key={i} d={d} />
          ))}
          <button className="link small" disabled={busy} onClick={ask}>
            {busy ? 'Thinking…' : 'Ask again'}
          </button>
        </>
      ) : (
        <button className="primary block" disabled={busy} onClick={ask}>
          {busy ? 'Looking at your numbers… (up to a minute)' : 'Get my practice plan'}
        </button>
      )}
      {err && <p className="small warn">{err}</p>}
    </section>
  )
}
