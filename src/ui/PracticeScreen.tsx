import { useEffect, useMemo, useRef, useState } from 'react'
import { go } from '../nav'
import type { Profile } from '../store/profile'
import { loadMyRounds, SNAPSHOT, type MyRound } from '../store/history'
import { summarise, type Summary } from '../engine/stats'
import { clubKind, clubShort, parseSimCsv, simDrills, summariseClubs, type ClubSummary, type Drill } from '../engine/sim'
import { addSession, allShots, loadSessions, removeSession } from '../store/sim'
import { newId } from '../store/round'
import { mergeReadings, photoShots, readPhotoReply, type PhotoReading } from '../engine/photoRead'
import { courseFacts, readCoachReply, type CoachReply, type CoachRequest } from '../engine/coachPrompt'
import { shortDate } from './Insights'
import { SwingCard } from './SwingReview'
import { TabBar } from './TabBar'

export function PracticeScreen({ profile }: { profile: Profile }) {
  const [sessions, setSessions] = useState(loadSessions)
  const [mine, setMine] = useState<MyRound[]>([])
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const photo = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState<PhotoReading | null>(null)
  const [photoBusy, setPhotoBusy] = useState(0)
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

  async function onPhotos(files: File[]) {
    setMsg(null)
    setReading(null)
    // Up to 10 screenshots of one session; each is read on its own so no request gets too big.
    const list = files.slice(0, 10)
    setPhotoBusy(list.length)
    const fails: string[] = []
    let lastError = ''
    const readings: (PhotoReading | null)[] = await Promise.all(
      list.map(async (f, i) => {
        try {
          const image = await shrinkImage(f)
          const r = await fetch('/api/sim-photo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, mediaType: 'image/jpeg' }) })
          const j = await r.json().catch(() => null)
          const out = r.ok ? readPhotoReply(j) : null
          if (!out) {
            lastError = j?.error ?? ''
            fails.push(list.length > 1 ? `photo ${i + 1}` : 'that photo')
          }
          return out
        } catch {
          lastError = 'open'
          fails.push(list.length > 1 ? `photo ${i + 1}` : 'that photo')
          return null
        }
      }),
    )
    setPhotoBusy(0)
    const ok = readings.filter((x): x is PhotoReading => x != null)
    const merged = mergeReadings(ok)
    if (merged && merged.rows.length) {
      setReading(merged)
      if (fails.length) setMsg({ text: `Couldn't read ${fails.join(', ')}. Try adding ${fails.length === 1 ? 'it' : 'them'} again after saving these.`, bad: true })
      return
    }
    if (merged) {
      setMsg({ text: merged.note || `No shot numbers could be read from ${list.length > 1 ? 'those photos' : 'that photo'}. Try a sharper, straight-on picture.`, bad: true })
      return
    }
    setMsg({
      text:
        lastError === 'not_configured'
          ? "Reading photos isn't switched on yet. You can still import a CSV file."
          : lastError === 'too_large'
            ? 'That photo is too big. Try a screenshot or a smaller photo.'
            : lastError === 'open'
              ? "Couldn't open that image. Try a JPEG or PNG photo or screenshot."
              : `Couldn't read ${list.length > 1 ? 'those photos' : 'that photo'}. Check your signal and try again.`,
      bad: true,
    })
  }

  function savePhoto(p: PhotoReading) {
    const { shots, unknownClubs } = photoShots(p)
    if (!shots.length) {
      setMsg({ text: "None of those clubs were recognised. Check the club names, for example '7 Iron' or 'PW'.", bad: true })
      return
    }
    addSession({ id: newId(), date: new Date().toISOString().slice(0, 10), source: 'Photo', fileName: 'photo', shots })
    setSessions(loadSessions())
    setReading(null)
    const avg = p.rows.some((r) => r.average)
    setMsg({
      text: `Added ${shots.length} shots to your bag.${avg ? ' Some rows were averages, so spread for those clubs will show once you add individual shots.' : ''}${unknownClubs.length ? ` Skipped clubs not recognised: ${unknownClubs.join(', ')}.` : ''}`,
    })
  }

  return (
    <div className="screen">
      <header className="top">
        <h1>Practice</h1>
      </header>
      <main className="pad practice withtabs">
        {sessions.length === 0 && (
          <section className="card how">
            <h2 className="ct">Turn range sessions into a practice plan</h2>
            <ol>
              <li>
                <strong>Add a range session</strong>
                <span className="muted small">A photo of the TrackMan or simulator screen, a screenshot or the CSV file.</span>
              </li>
              <li>
                <strong>See your real yardages</strong>
                <span className="muted small">How far each club carries and how wide it goes, with mishits left out.</span>
              </li>
              <li>
                <strong>Get drills that fit</strong>
                <span className="muted small">For your long and approach game, using your range numbers and how you play on the course.</span>
              </li>
            </ol>
          </section>
        )}
        <section className="card">
          <h2 className="ct">{sessions.length ? 'Add another session' : 'Add your first session'}</h2>
          <p className="muted small">
            Snap the TrackMan or simulator screen, or upload a screenshot or CSV export. Works with TrackMan, Garmin R10, Rapsodo, Foresight, SkyTrak and most other launch monitors.
          </p>
          <input
            ref={photo}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const fs = Array.from(e.target.files ?? [])
              if (fs.length) onPhotos(fs)
              e.target.value = ''
            }}
          />
          <button className="primary block photo-btn" disabled={photoBusy > 0} onClick={() => photo.current?.click()}>
            {photoBusy ? `Reading ${photoBusy > 1 ? `${photoBusy} photos` : 'your photo'}… (up to a minute)` : 'Take a photo or upload screenshots'}
          </button>
          <p className="muted small photo-hint">Long report? Pick all the screenshots at once (up to 10) and they're joined into one session.</p>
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
          <button className="secondary block" onClick={() => file.current?.click()}>
            Upload a CSV file
          </button>
          {reading && <PhotoReview reading={reading} onChange={setReading} onSave={savePhoto} onCancel={() => setReading(null)} />}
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

        <SwingCard handicapIndex={profile.handicapIndex} clubs={clubs} course={courseFacts(course)} />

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
      <TabBar on="practice" />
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
                    <span className="bag-carry small">{c.sideHigh! - c.sideLow! > 0 ? `${c.sideHigh! - c.sideLow!} yds wide` : 'average only'}</span>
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

/** Shrinks a photo to at most 2400 px on the long edge as a JPEG, and returns it as base64 without the data: prefix. */
async function shrinkImage(f: File): Promise<string> {
  const bmp = await createImageBitmap(f)
  for (const [edge, q] of [
    [2400, 0.85],
    [1800, 0.8],
    [1400, 0.75],
  ] as const) {
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const data = c.toDataURL('image/jpeg', q).split(',')[1]
    if (data.length < 3_500_000) return data
  }
  throw new Error('too big')
}

function PhotoReview({
  reading,
  onChange,
  onSave,
  onCancel,
}: {
  reading: PhotoReading
  onChange: (r: PhotoReading) => void
  onSave: (r: PhotoReading) => void
  onCancel: () => void
}) {
  const unit = reading.distanceUnit === 'metres' ? 'm' : 'yds'
  const upd = (i: number, patch: Partial<PhotoReading['rows'][number]>) => onChange({ ...reading, rows: reading.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  return (
    <div className="photo-review">
      <h3>Check the numbers</h3>
      <p className="muted small">
        Read {reading.rows.length} row{reading.rows.length === 1 ? '' : 's'} in {reading.distanceUnit}. Fix anything that's wrong, or remove a row, before adding.
        {reading.note ? ` ${reading.note}` : ''}
      </p>
      <table className="pr-table">
        <thead>
          <tr>
            <th>Club</th>
            <th>Carry ({unit})</th>
            <th>Side</th>
            <th aria-label="Remove" />
          </tr>
        </thead>
        <tbody>
          {reading.rows.map((r, i) => (
            <tr key={i}>
              <td>
                <input value={r.club} aria-label="Club" onChange={(e) => upd(i, { club: e.target.value })} />
                {r.average && <span className="pr-avg">avg{r.count ? ` of ${r.count}` : ''}</span>}
              </td>
              <td>
                <input inputMode="decimal" aria-label="Carry" value={r.carry} onChange={(e) => upd(i, { carry: Number(e.target.value) || 0 })} />
              </td>
              <td className="muted small">{r.side == null ? '–' : r.side < 0 ? `${Math.abs(r.side)} L` : `${r.side} R`}</td>
              <td>
                <button className="link small" aria-label={`Remove ${r.club}`} onClick={() => onChange({ ...reading, rows: reading.rows.filter((_, j) => j !== i) })}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pr-actions">
        <button className="secondary" onClick={onCancel}>
          Discard
        </button>
        <button className="primary" disabled={!reading.rows.some((r) => r.carry > 0)} onClick={() => onSave({ ...reading, rows: reading.rows.filter((r) => r.carry > 0) })}>
          Add these shots
        </button>
      </div>
    </div>
  )
}
