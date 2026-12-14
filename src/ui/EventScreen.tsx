import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { addToLibrary, allCourses, loadLibrary } from '../data/courses'
import {
  autoPairings,
  eventBoard,
  fmtPoints,
  FORMAT_HELP,
  FORMAT_LABELS,
  SESSION_FORMATS,
  sessionGames,
  sessionLines,
  sideSize,
  teamLists,
  type EventMatch,
  type EventPlayer,
  type EventSetup,
  type MatchLine,
  type Session,
  type SessionFormat,
} from '../engine/event'
import type { Course, Gender } from '../engine/types'
import { eventKey, useEvent, useRounds, type TeamEvent } from '../store/event'
import { myPlayerInEvent, setMyPlayerIn, setMyPlayerInEvent, type Profile } from '../store/profile'
import { key, newCode, newId, writeMany, type Setup, type StoredPlayer } from '../store/round'
import { CoursePicker, CourseReview } from './CoursePicker'
import { CourseEditor } from './CourseEditor'

const TEAM_CLASS = ['team-a', 'team-b'] as const

// ---------------- Create ----------------
interface Row {
  id: string
  name: string
  index: string
  gender: Gender
  team: 0 | 1
}

export function CreateEvent({ profile }: { profile: Profile }) {
  const [name, setName] = useState('')
  const [teams, setTeams] = useState<[string, string]>(['Home', 'Away'])
  const [rows, setRows] = useState<Row[]>([{ id: newId(), name: profile.name, index: String(profile.handicapIndex), gender: profile.gender, team: 0 }])
  const [busy, setBusy] = useState(false)
  const upd = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const valid =
    teams.every((t) => t.trim()) && teams[0].trim() !== teams[1].trim() && rows.length <= 32 && rows.every((r) => r.name.trim() && r.index !== '' && !Number.isNaN(Number(r.index)))

  async function create() {
    if (!valid) return
    setBusy(true)
    const code = newCode()
    const setup: EventSetup = { name: name.trim() || `${teams[0].trim()} v ${teams[1].trim()}`, teams: [teams[0].trim(), teams[1].trim()], createdBy: rows[0].id }
    const entries: Record<string, unknown> = { [eventKey.setup]: setup }
    rows.forEach((r, i) => {
      const p: EventPlayer = { id: r.id, name: r.name.trim(), handicapIndex: Number(r.index), gender: r.gender, team: r.team, joined: Date.now() + i }
      if (i === 0) p.profileId = profile.id
      entries[eventKey.player(r.id)] = p
    })
    setMyPlayerInEvent(code, rows[0].id, setup.name)
    await writeMany(code, entries)
    go(`event/${code}`)
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('')}>
          ‹ Back
        </button>
        <h1>New team event</h1>
      </header>
      <main className="pad">
        <p className="muted small">
          Two teams play a series of sessions: four-ball, foursomes, greensomes, scramble or singles. Every match won is a point, a halved match is half a
          point each, and the points board updates live as each group scores.
        </p>
        <label className="field">
          Event name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional, e.g. Club v Society" />
        </label>
        <div className="row2">
          {([0, 1] as const).map((t) => (
            <label className="field" key={t}>
              Team {t + 1}
              <input value={teams[t]} onChange={(e) => setTeams((ts) => (t === 0 ? [e.target.value, ts[1]] : [ts[0], e.target.value]))} />
            </label>
          ))}
        </div>

        <h2>
          Players <span className="muted small">({rows.length}/32)</span>
        </h2>
        <p className="muted small">Add everyone now, or just yourself: the others join with the event code and pick their team.</p>
        {rows.map((r, i) => (
          <div className="pcard" key={r.id}>
            <div className="pcard-top">
              <input className="pname" aria-label="Name" value={r.name} placeholder={`Player ${i + 1}`} onChange={(e) => upd(r.id, { name: e.target.value })} />
              {i > 0 && (
                <button className="x" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} aria-label="Remove">
                  ×
                </button>
              )}
            </div>
            <div className="pcard-row">
              <label>
                <span>Handicap</span>
                <input inputMode="decimal" value={r.index} placeholder="14.2" onChange={(e) => upd(r.id, { index: e.target.value })} />
              </label>
              <TeamPick teams={teams} team={r.team} onPick={(team) => upd(r.id, { team })} />
            </div>
          </div>
        ))}
        {rows.length < 32 && (
          <button
            className="secondary"
            onClick={() =>
              setRows((rs) => {
                const [a, b] = [rs.filter((r) => r.team === 0).length, rs.filter((r) => r.team === 1).length]
                return [...rs, { id: newId(), name: '', index: '', gender: 'm', team: a > b ? 1 : 0 }]
              })
            }
          >
            + Add player
          </button>
        )}
        <button className="primary block" disabled={!valid || busy} onClick={create}>
          {busy ? 'Creating…' : 'Create event'}
        </button>
      </main>
    </div>
  )
}

function TeamPick({ teams, team, onPick }: { teams: [string, string]; team: 0 | 1; onPick: (t: 0 | 1) => void }) {
  return (
    <div className="team-pick" role="radiogroup" aria-label="Team">
      {([0, 1] as const).map((t) => (
        <button type="button" key={t} role="radio" aria-checked={team === t} className={`${TEAM_CLASS[t]} ${team === t ? 'on' : ''}`} onClick={() => onPick(t)}>
          {teams[t] || `Team ${t + 1}`}
        </button>
      ))}
    </div>
  )
}

// ---------------- Event ----------------
export function EventScreen({ code, profile }: { code: string; profile: Profile }) {
  const { event, status, set } = useEvent(code)
  const [adding, setAdding] = useState(false)
  const [copied, setCopied] = useState(false)
  const me = myPlayerInEvent(code)
  const rounds = useRounds(event?.sessions.map((s) => s.roundCode) ?? [])

  if (status === 'loading' && !event) return <Shell title="Loading…" />
  if (!event) return <Shell title="Event not found">{status === 'missing' && <p className="pad">Check the code and try again.</p>}</Shell>
  if (!me || !event.players.some((p) => p.id === me)) return <JoinEvent event={event} profile={profile} set={set} />
  if (adding) return <NewSession event={event} me={me} onDone={() => setAdding(false)} set={set} />

  const organiser = me === event.setup.createdBy
  const perSession = event.sessions.map((s) => ({ s, lines: sessionLines(s, rounds[s.roundCode] ?? null) }))
  const board = eventBoard(perSession.flatMap((x) => x.lines))
  const byId = (id: string) => event.players.find((p) => p.id === id)
  const names = (ids: string[]) => ids.map((id) => byId(id)?.name ?? '?').join(' & ')

  async function invite() {
    const url = `${location.origin}${location.pathname}#event/${code}`
    const text = `Join "${event!.setup.name}" with code ${code}: ${url}`
    try {
      if (navigator.share) await navigator.share({ title: 'Team event', text, url })
      else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('')}>
          ‹ Home
        </button>
        <div className="title">
          <h1>{event.setup.name}</h1>
          <span className="muted small">
            {event.players.length} players · {event.sessions.length} {event.sessions.length === 1 ? 'session' : 'sessions'}
          </span>
          <button className="invite-btn" onClick={invite} aria-label={`Invite players to join with code ${code}`}>
            {copied ? 'Invite link copied' : <>+ Invite players · <span className="invite-code">{code}</span></>}
          </button>
        </div>
      </header>
      <main className="pad">
        <section className="cup" aria-label="Points">
          {([0, 1] as const).map((t) => (
            <div key={t} className={`cup-side ${TEAM_CLASS[t]}`}>
              <span className="cup-team">{event.setup.teams[t]}</span>
              <span className="cup-pts">{fmtPoints(board.points[t])}</span>
            </div>
          ))}
          <div className="cup-foot">
            {board.matches === 0
              ? 'No matches yet'
              : `${fmtPoints(board.toWin)} to win · ${board.finished} of ${board.matches} matches finished`}
            {board.matches > board.finished && (board.projected[0] || board.projected[1]) ? (
              <span>
                As it stands: {fmtPoints(board.projected[0])} – {fmtPoints(board.projected[1])}
              </span>
            ) : null}
          </div>
        </section>

        {perSession.map(({ s, lines }, si) => {
          const mine = s.matches.some((m) => [...m.a, ...m.b].includes(me))
          const pts = lines.reduce<[number, number]>((acc, l) => [acc[0] + l.points[0], acc[1] + l.points[1]], [0, 0])
          return (
            <section className="result session" key={s.id}>
              <div className="sechead">
                <h3>
                  {s.name} · {FORMAT_LABELS[s.format]}
                </h3>
                <span className="muted small">
                  {fmtPoints(pts[0])} – {fmtPoints(pts[1])}
                </span>
              </div>
              <p className="muted small">
                {s.courseName} · {new Date(s.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
              </p>
              <ul className="mlist">
                {lines.map((l, k) => (
                  <li key={k} className={l.finished ? 'done' : ''}>
                    <span className={`m-side ${l.up > 0 ? 'ahead' : ''} ${TEAM_CLASS[0]}`}>{names(l.match.a)}</span>
                    <MatchBadge line={l} />
                    <span className={`m-side ${l.up < 0 ? 'ahead' : ''} ${TEAM_CLASS[1]}`}>{names(l.match.b)}</span>
                  </li>
                ))}
              </ul>
              {mine && (
                <button
                  className="secondary block"
                  onClick={() => {
                    setMyPlayerIn(s.roundCode, me)
                    go(`round/${s.roundCode}`)
                  }}
                >
                  Open my scorecard ›
                </button>
              )}
              {!mine && si === perSession.length - 1 && <p className="muted small">You're not playing in this session. Scores appear here live.</p>}
            </section>
          )
        })}

        {organiser && (
          <button className="primary block" onClick={() => setAdding(true)}>
            + Add a session
          </button>
        )}
        {!organiser && event.sessions.length === 0 && <p className="muted">The organiser hasn't set up any sessions yet.</p>}

        <Teams event={event} me={me} organiser={organiser} set={set} />
      </main>
    </div>
  )
}

/** "3&2", "2 UP", "AS" and so on, coloured for the team in front. */
function MatchBadge({ line }: { line: MatchLine }) {
  let text: string
  if (line.finished) text = line.up === 0 ? 'Halved' : (/wins (.*)$/.exec(line.text)?.[1] ?? '').replace(' & ', '&').replace(' up', ' UP')
  else if (line.played === 0) text = 'v'
  else text = line.up === 0 ? `AS · ${line.played}` : `${Math.abs(line.up)} UP · ${line.played}`
  const lead = line.up > 0 ? TEAM_CLASS[0] : line.up < 0 ? TEAM_CLASS[1] : ''
  return <span className={`m-badge ${lead} ${line.finished ? 'final' : ''}`}>{text}</span>
}

function Teams({ event, me, organiser, set }: { event: TeamEvent; me: string; organiser: boolean; set: (k: string, v: unknown) => Promise<void> }) {
  const [name, setName] = useState('')
  const [index, setIndex] = useState('')
  const [team, setTeam] = useState<0 | 1>(0)
  const lists = teamLists(event.players)
  async function add() {
    const p: EventPlayer = { id: newId(), name: name.trim(), handicapIndex: Number(index), gender: 'm', team, joined: Date.now() }
    await set(eventKey.player(p.id), p)
    setName('')
    setIndex('')
  }
  return (
    <>
      <h2>Teams</h2>
      <div className="teams">
        {lists.map((list, t) => (
          <div key={t} className={`team-col ${TEAM_CLASS[t]}`}>
            <strong>
              {event.setup.teams[t]} <span className="muted small">({list.length})</span>
            </strong>
            {list.map((p) => (
              <div key={p.id} className="team-p">
                <span>
                  {p.name}
                  {p.id === me && <span className="muted small"> (you)</span>}
                  <span className="muted small"> · {p.handicapIndex}</span>
                </span>
                {organiser && (
                  <button className="link small" onClick={() => set(eventKey.player(p.id), { ...p, team: t === 0 ? 1 : 0 })} aria-label={`Move ${p.name} to ${event.setup.teams[t === 0 ? 1 : 0]}`}>
                    {t === 0 ? '→' : '←'}
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      {organiser && event.players.length < 32 && (
        <div className="pcard" style={{ marginTop: 10 }}>
          <div className="pcard-top">
            <input className="pname" aria-label="New player name" value={name} placeholder="Add a player" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="pcard-row">
            <label>
              <span>Handicap</span>
              <input inputMode="decimal" value={index} placeholder="14.2" onChange={(e) => setIndex(e.target.value)} />
            </label>
            <TeamPick teams={event.setup.teams} team={team} onPick={setTeam} />
          </div>
          <button className="secondary" disabled={!name.trim() || index === '' || Number.isNaN(Number(index))} onClick={add}>
            + Add to {event.setup.teams[team]}
          </button>
        </div>
      )}
      {organiser && <p className="muted small">Players move between teams with the arrows. Changes apply to sessions you add from now on.</p>}
    </>
  )
}

function JoinEvent({ event, profile, set }: { event: TeamEvent; profile: Profile; set: (k: string, v: unknown) => Promise<void> }) {
  const open = event.players.filter((p) => !p.profileId)
  const mine = event.players.find((p) => p.profileId === profile.id)
  async function claim(p: EventPlayer) {
    // Remember who I am first: saving the player re-draws the screen, which then opens the event.
    setMyPlayerInEvent(event.code, p.id, event.setup.name)
    await set(eventKey.player(p.id), { ...p, profileId: profile.id })
  }
  async function join(team: 0 | 1) {
    const p: EventPlayer = { id: newId(), name: profile.name, handicapIndex: profile.handicapIndex, gender: profile.gender, team, profileId: profile.id, joined: Date.now() }
    await claim(p)
  }
  return (
    <Shell title={event.setup.name}>
      <main className="pad">
        <p className="muted">
          {event.setup.teams[0]} v {event.setup.teams[1]} · {event.players.length} players
        </p>
        {mine ? (
          <button className="primary block" onClick={() => claim(mine)}>
            You're in as {mine.name}. Open event ›
          </button>
        ) : (
          <>
            <h3 className="join-sub">Join a team as {profile.name}</h3>
            <div className="team-pick big">
              {([0, 1] as const).map((t) => (
                <button key={t} className={`${TEAM_CLASS[t]} on`} onClick={() => join(t)}>
                  {event.setup.teams[t]}
                </button>
              ))}
            </div>
          </>
        )}
        {!mine && open.length > 0 && (
          <>
            <h3 className="join-sub">Or, if the organiser already added you, tap your name</h3>
            <ul className="list">
              {open.map((p) => (
                <li key={p.id} onClick={() => claim(p)}>
                  <strong>{p.name}</strong>
                  <span className="muted">
                    {event.setup.teams[p.team]} · handicap {p.handicapIndex}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </Shell>
  )
}

function Shell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('')}>
          ‹ Home
        </button>
        <h1>{title}</h1>
      </header>
      {children}
    </div>
  )
}

// ---------------- New session ----------------
function NewSession({ event, me, onDone, set }: { event: TeamEvent; me: string; onDone: () => void; set: (k: string, v: unknown) => Promise<void> }) {
  const [format, setFormat] = useState<SessionFormat>(event.players.length >= 4 ? 'fourball' : 'singles')
  const [matches, setMatches] = useState<EventMatch[]>(() => autoPairings(event.players, format))
  const [courses, setCourses] = useState<Course[]>(allCourses)
  const [course, setCourse] = useState<Course | undefined>()
  const [reviewing, setReviewing] = useState<Course | null>(null)
  const [editing, setEditing] = useState<Course | 'new' | null>(null)
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    loadLibrary().then(setCourses)
  }, [])
  const [teamA, teamB] = teamLists(event.players)
  const size = sideSize(format)
  const num = event.sessions.length + 1

  function pickFormat(f: SessionFormat) {
    setFormat(f)
    setMatches(autoPairings(event.players, f))
  }
  function pickCourse(c: Course) {
    setCourses((cs) => [c, ...cs.filter((x) => x.id !== c.id)])
    setCourse(c)
  }
  function setSlot(k: number, side: 'a' | 'b', slot: number, pid: string) {
    setMatches((ms) => ms.map((m, i) => (i === k ? { ...m, [side]: m[side].map((x, j) => (j === slot ? pid : x)) } : m)))
  }

  const used = matches.flatMap((m) => [...m.a, ...m.b]).filter(Boolean)
  const dupes = new Set(used.filter((p, i) => used.indexOf(p) !== i))
  const sittingOut = event.players.filter((p) => !used.includes(p.id))
  const canAddMatch = teamA.length - matches.length * size >= size && teamB.length - matches.length * size >= size
  const valid = course && matches.length > 0 && dupes.size === 0 && matches.every((m) => m.a.every(Boolean) && m.b.every(Boolean))

  const summary = useMemo(() => `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}, ${matches.length} ${matches.length === 1 ? 'point' : 'points'}`, [matches])

  async function create() {
    if (!course || !valid) return
    setBusy(true)
    const roundCode = newCode()
    const sid = newId()
    const { games, groups } = sessionGames(format, matches)
    const setup: Setup = {
      name: `${event.setup.name}: session ${num}`,
      date,
      course,
      games,
      groups,
      createdBy: me,
      event: { code: event.code, session: sid },
    }
    const entries: Record<string, unknown> = { [key.setup]: setup }
    for (const pid of used) {
      const p = event.players.find((x) => x.id === pid)!
      const sp: StoredPlayer = { id: p.id, name: p.name, handicapIndex: p.handicapIndex, gender: p.gender, tee: course.tees[0]?.name ?? '' }
      if (p.profileId) sp.profileId = p.profileId
      entries[key.player(p.id)] = sp
    }
    await writeMany(roundCode, entries)
    const session: Session = { id: sid, name: `Session ${num}`, format, roundCode, matches, courseName: course.name, date, created: Date.now() }
    await set(eventKey.session(sid), session)
    onDone()
  }

  if (editing)
    return (
      <CourseEditor
        onCancel={() => setEditing(null)}
        onSave={(c) => {
          addToLibrary(c)
          pickCourse(c)
          setEditing(null)
          setReviewing(null)
        }}
        course={editing === 'new' ? undefined : editing}
      />
    )
  if (reviewing)
    return (
      <CourseReview
        course={reviewing}
        onCancel={() => setReviewing(null)}
        onFix={() => setEditing(reviewing)}
        onUse={() => {
          addToLibrary(reviewing)
          pickCourse(reviewing)
          setReviewing(null)
        }}
      />
    )

  const slotSelect = (k: number, side: 'a' | 'b', slot: number, pool: EventPlayer[]) => {
    const v = matches[k][side][slot] ?? ''
    return (
      <select key={`${side}${slot}`} value={v} className={dupes.has(v) ? 'dupe' : ''} onChange={(e) => setSlot(k, side, slot, e.target.value)} aria-label={`Match ${k + 1} ${event.setup.teams[side === 'a' ? 0 : 1]} player ${slot + 1}`}>
        <option value="">Pick</option>
        {pool.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.handicapIndex})
          </option>
        ))}
      </select>
    )
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={onDone}>
          ‹ Back
        </button>
        <h1>Session {num}</h1>
      </header>
      <main className="pad">
        <h2>Format</h2>
        <div className="chips">
          {SESSION_FORMATS.map((f) => (
            <button key={f} className={`chip ${format === f ? 'on' : ''}`} onClick={() => pickFormat(f)}>
              {FORMAT_LABELS[f]}
            </button>
          ))}
        </div>
        <p className="muted small">{FORMAT_HELP[format]}</p>

        <h2>Course</h2>
        <CoursePicker courses={courses} selected={course} onPick={pickCourse} onCheck={setReviewing} onAddByHand={() => setEditing('new')} />
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>

        <div className="sechead">
          <h2>Matches</h2>
          <button className="link small" onClick={() => setMatches(autoPairings(event.players, format))}>
            Reset to team order
          </button>
        </div>
        {matches.length === 0 && (
          <p className="warn small">
            {FORMAT_LABELS[format]} needs at least {size} {size === 1 ? 'player' : 'players'} on each team.
          </p>
        )}
        {matches.map((m, k) => (
          <div className="match-edit" key={k}>
            <div className="match-edit-head">
              <strong>Match {k + 1}</strong>
              {matches.length > 1 && (
                <button className="x" aria-label={`Remove match ${k + 1}`} onClick={() => setMatches((ms) => ms.filter((_, i) => i !== k))}>
                  ×
                </button>
              )}
            </div>
            <div className="match-sides">
              <div className={TEAM_CLASS[0]}>
                <span className="small">{event.setup.teams[0]}</span>
                {m.a.map((_, j) => slotSelect(k, 'a', j, teamA))}
              </div>
              <span className="muted">v</span>
              <div className={TEAM_CLASS[1]}>
                <span className="small">{event.setup.teams[1]}</span>
                {m.b.map((_, j) => slotSelect(k, 'b', j, teamB))}
              </div>
            </div>
          </div>
        ))}
        {canAddMatch && (
          <button className="secondary" onClick={() => setMatches((ms) => [...ms, { a: Array(size).fill(''), b: Array(size).fill('') }])}>
            + Add match
          </button>
        )}
        {dupes.size > 0 && <p className="warn small">Someone is in more than one match.</p>}
        {sittingOut.length > 0 && <p className="muted small">Sitting out: {sittingOut.map((p) => p.name).join(', ')}</p>}
        <p className="muted small">Each group plays its own match. {summary} on offer.</p>
        {!course && <p className="muted small">Choose a course to create the session.</p>}
        <button className="primary block" disabled={!valid || busy} onClick={create}>
          {busy ? 'Creating…' : 'Create session'}
        </button>
      </main>
    </div>
  )
}

