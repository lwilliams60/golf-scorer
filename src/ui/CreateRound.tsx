import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { addToLibrary, allCourses, loadLibrary } from '../data/courses'
import { CoursePicker, CourseReview } from './CoursePicker'
import { betterBallAllowance, DEFAULT_ALLOWANCE, GAME_LABELS } from '../engine/games'
import { indexText, parseIndex } from '../engine/handicap'
import { today } from '../today'
import { TeeSelect } from './TeeSelect'
import { HandicapInput } from './HandicapInput'
import type { Course, Gender } from '../engine/types'
import { setMyPlayerIn, type Profile } from '../store/profile'
import { expandGames, type GameTemplate } from '../engine/groups'
import { key, newCode, newId, writeMany, type Setup, type StoredPlayer } from '../store/round'
import { CourseEditor } from './CourseEditor'
import { GAME_RULES } from '../data/gameRules'
import { betOptions, isPot, type Bet, type RoundGame } from '../data/bets'

interface PRow {
  id: string
  name: string
  index: string
  gender: Gender
  tee: string
  group: number
  profileId?: string
}

interface GameOpt {
  /** Money is off until the player taps Add a bet. */
  betting: boolean
  /** How the bet pays. Unset means the usual way for that game. */
  bet?: Bet
  front: string
  back: string
  on: boolean
  stake: string
  allowance: string
  mode?: 'stableford' | 'match' | 'net' | 'gross'
  a?: string
  b?: string
}

function RulesPanel({ type }: { type: RoundGame }) {
  const r = GAME_RULES[type]
  return (
    <div className="rules">
      <p className="rules-sum">{r.summary}</p>
      <h4>How it works</h4>
      <ul>
        {r.howItWorks.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <h4>Handicaps</h4>
      <p>{r.handicaps}</p>
      <h4>If you can't finish a hole</h4>
      <p>{r.pickUp}</p>
      <h4>Money</h4>
      <p>{r.money}</p>
    </div>
  )
}

/** What the pots come to, so it's clear the amount is what each player puts in. */
function potText(nines: boolean, o: GameOpt, players: number) {
  const pots = (nines ? [['front', o.front], ['back', o.back], ['overall', o.stake]] : [['', o.stake]]).map(([label, v]) => ({ label, each: Number(v) || 0 })).filter((p) => p.each > 0)
  if (!pots.length) return ''
  const gbp = (n: number) => `£${n.toFixed(2).replace(/\.00$/, '')}`
  const list = pots.map((p) => `${gbp(p.each * players)}${p.label && ` ${p.label}`}`).join(', ')
  return `Each player puts in ${gbp(pots.reduce((t, p) => t + p.each, 0))}. ${players < 2 ? '' : `With ${players} players, the ${pots.length > 1 ? 'pots are' : 'pot is'} ${list}. `}`
}

const FIELD_GAMES: RoundGame[] = ['stableford', 'stroke', 'skins', 'betterBall', 'wolf', 'sixPoint', 'snake', 'match', 'nassau', 'scramble']

const HELP: Partial<Record<RoundGame, string>> = {
  stableford: 'Points per hole on net score. Whole field.',
  stroke: 'Lowest total wins, net or gross.',
  skins: 'Outright best net score wins the skin; ties carry over.',
  betterBall: 'Pairs within each group (1st & 2nd v 3rd & 4th).',
  wolf: 'Each group of exactly 4.',
  sixPoint: 'Each group of exactly 3. Win by 2 clear takes all 6.',
  snake: 'Last to three-putt pays everyone. Players log their own putts.',
  match: 'Singles match between two players.',
  nassau: 'Front 9, back 9 and overall between two players.',
  scramble: 'Each group is a team and enters one score per hole.',
}

/** An amount of money, or blank for none. */
const isAmount = (s: string) => /^(\d+(\.\d{1,2})?)?$/.test(s.trim())

function chunkGroups(n: number): number[] {
  // Balanced groups of up to 4, e.g. 6 → 3+3, 7 → 4+3, 9 → 3+3+3.
  const groups = Math.ceil(n / 4)
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(Math.floor((i * groups) / n) + 1)
  return out
}

export function CreateRound({ profile }: { profile: Profile }) {
  const [courses, setCourses] = useState<Course[]>(allCourses)
  // No default course: the player chooses or searches every time.
  const [courseId, setCourseId] = useState('')
  // null = closed, 'new' = blank card, a Course = editing that card
  const [editing, setEditing] = useState<Course | 'new' | null>(null)
  const [reviewing, setReviewing] = useState<Course | null>(null)
  const course = courses.find((c) => c.id === courseId)
  useEffect(() => {
    loadLibrary().then(setCourses)
  }, [])
  function chooseCourse(c: Course) {
    setCourses((cs) => [c, ...cs.filter((x) => x.id !== c.id)])
    setCourseId(c.id)
    setPlayers((ps) => ps.map((p) => ({ ...p, tee: c.tees[0].name })))
  }
  const [name, setName] = useState('')
  const [date, setDate] = useState(() => today())
  const defaultTee = course?.tees[0]?.name ?? ''
  const [players, setPlayers] = useState<PRow[]>([
    { id: newId(), name: profile.name, index: indexText(profile.handicapIndex), gender: profile.gender, tee: defaultTee, group: 1, profileId: profile.id },
  ])
  const [autoGroups, setAutoGroups] = useState(true)
  const [rulesOpen, setRulesOpen] = useState<RoundGame | null>(null)
  const [games, setGames] = useState<Record<string, GameOpt>>(() =>
    Object.fromEntries(
      FIELD_GAMES.map((t) => [t, { on: false, betting: false, front: '', back: '', stake: '', allowance: String(Math.round(DEFAULT_ALLOWANCE[t] * 100)), mode: 'stableford' }]),
    ),
  )
  const [busy, setBusy] = useState(false)

  const rows = useMemo(() => {
    if (!autoGroups) return players
    const g = chunkGroups(players.length)
    return players.map((p, i) => ({ ...p, group: g[i] }))
  }, [players, autoGroups])

  const groupIds = [...new Set(rows.map((r) => r.group))].sort((a, b) => a - b)
  const groupSizes = groupIds.map((g) => rows.filter((r) => r.group === g).length)

  const upd = (id: string, patch: Partial<PRow>) => setPlayers((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const updGame = (t: string, patch: Partial<GameOpt>) => setGames((gs) => ({ ...gs, [t]: { ...gs[t], ...patch } }))

  const pairsMatch = games.betterBall.mode === 'match'
  const betsFor = (t: RoundGame) => betOptions(t, { pairsMatch, holes: course?.holes.length ?? 18 })
  const betFor = (t: RoundGame) => betsFor(t).find((b) => b.value === games[t].bet) ?? betsFor(t)[0]
  // Wolf and Six Point have a pot in each group. In better ball only players in a pair count.
  const paired = groupSizes.reduce((n, size) => n + (size >= 4 ? 4 : size >= 2 ? 2 : 0), 0)
  const inPot = (t: RoundGame) => (t === 'wolf' ? 4 : t === 'sixPoint' ? 3 : t === 'betterBall' ? paired : rows.length)

  const badIndex = rows.find((r) => r.index.trim() && parseIndex(r.index) == null)
  const badGame = FIELD_GAMES.find((t) => {
    const o = games[t]
    const moneyOk = !o.betting || (isAmount(o.stake) && (betFor(t).value !== 'nines' || (isAmount(o.front) && isAmount(o.back))))
    return o.on && !(moneyOk && /^\d{1,3}$/.test(o.allowance.trim()) && Number(o.allowance) <= 100)
  })
  const valid = course && rows.length >= 1 && rows.length <= 32 && rows.every((r) => r.name.trim() && parseIndex(r.index) != null) && !badGame

  async function create() {
    if (!course || !valid) return
    setBusy(true)
    const code = newCode()
    const groups = groupIds.map((g) => ({ id: `g${g}`, players: rows.filter((r) => r.group === g).map((r) => r.id) }))
    const templates: GameTemplate[] = []
    for (const t of FIELD_GAMES) {
      const o = games[t]
      if (!o.on) continue
      const tp: GameTemplate = { type: t, allowance: Number(o.allowance) / 100, exact: true, stake: o.betting ? Number(o.stake) || 0 : 0 }
      const bet = betFor(t).value
      if (o.betting && (bet === 'best' || bet === 'nines')) {
        tp.pots = { front: bet === 'nines' ? Number(o.front) || 0 : 0, back: bet === 'nines' ? Number(o.back) || 0 : 0, overall: tp.stake }
        tp.stake = 0
      }
      if (t === 'stroke' && o.mode === 'gross') tp.gross = true
      if (t === 'snake') tp.snakeGrowth = bet === 'grows' ? tp.stake : 0
      if (t === 'betterBall') tp.betterBallMode = o.mode === 'match' ? 'match' : 'stableford'
      // No pair yet is fine: the organiser picks it once people have joined.
      if ((t === 'match' || t === 'nassau') && o.a && o.b && o.a !== o.b) tp.pair = [o.a, o.b]
      templates.push(tp)
    }
    const cfg = expandGames(templates, groups)
    const setup: Setup = {
      name: name.trim() || `${course.name.replace(/ Golf Club$/, '')} ${new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`,
      date,
      course,
      games: cfg,
      templates,
      groups,
      createdBy: rows[0].id,
    }
    const entries: Record<string, unknown> = { [key.setup]: setup }
    for (const r of rows) {
      const p: StoredPlayer = { id: r.id, name: r.name.trim(), handicapIndex: parseIndex(r.index)!, gender: r.gender, tee: r.tee || defaultTee }
      if (r.profileId) p.profileId = r.profileId
      entries[key.player(r.id)] = p
    }
    setMyPlayerIn(code, rows[0].id)
    await writeMany(code, entries)
    go(`round/${code}`)
  }

  if (editing)
    return (
      <CourseEditor
        onCancel={() => setEditing(null)}
        onSave={(c) => {
          addToLibrary(c)
          chooseCourse(c)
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
          chooseCourse(reviewing)
          setReviewing(null)
        }}
      />
    )

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('new')}>
          ‹ Back
        </button>
        <h1>Single round</h1>
      </header>
      <main className="pad">
        <h2>Course</h2>
        <CoursePicker courses={courses} selected={course} onPick={chooseCourse} onCheck={setReviewing} onAddByHand={() => setEditing('new')} />
        <div className="row2">
          <label className="field">
            Round name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
          </label>
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <h2>
          Players <span className="muted small">({rows.length}/32)</span>
        </h2>
        <p className="muted small">Tap the + for a handicap better than scratch. Tees can be changed on the first tee by each player.</p>
        {rows.map((r, i) => (
          <div className="pcard" key={r.id}>
            <div className="pcard-top">
              <input className="pname" aria-label="Name" value={r.name} placeholder={`Player ${i + 1}`} onChange={(e) => upd(r.id, { name: e.target.value })} />
              {i > 0 && (
                <button className="x" onClick={() => setPlayers((ps) => ps.filter((p) => p.id !== r.id))} aria-label="Remove">
                  ×
                </button>
              )}
            </div>
            <div className={`pcard-row ${autoGroups ? '' : 'withgroup'}`}>
              <label>
                <span>Handicap</span>
                <HandicapInput value={r.index} onChange={(index) => upd(r.id, { index })} />
              </label>
              <label>
                <span>Tees</span>
                {course ? (
                  <TeeSelect course={course} tee={r.tee} gender={r.gender} onChange={(tee, gender) => upd(r.id, { tee, gender })} />
                ) : (
                  <select disabled aria-label="Tees">
                    <option>Choose a course first</option>
                  </select>
                )}
              </label>
              {!autoGroups && (
                <label>
                  <span>Group</span>
                  <select value={r.group} onChange={(e) => upd(r.id, { group: Number(e.target.value) })}>
                    {Array.from({ length: 8 }, (_, k) => (
                      <option key={k} value={k + 1}>
                        G{k + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        ))}
        {rows.length < 32 && (
          <button
            className="secondary"
            onClick={() =>
              setPlayers((ps) => [...ps, { id: newId(), name: '', index: '', gender: 'm', tee: defaultTee, group: Math.max(...ps.map((p) => p.group)) }])
            }
          >
            + Add player
          </button>
        )}
        <p className="muted small join-hint">
          Big group? Just add yourself and create the round. Everyone else joins with the code or invite link, adds themselves from their own phone, and
          is put into groups of four. You can move people between groups after.
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={!autoGroups}
            onChange={(e) => {
              if (e.target.checked) setPlayers(rows)
              setAutoGroups(!e.target.checked)
            }}
          />
          Choose groups myself
        </label>
        <p className="muted small">Groups: {groupSizes.map((s, i) => `G${groupIds[i]} (${s})`).join(', ')}</p>

        <h2>Games</h2>
        <p className="muted small">Pick one or more, or none to just keep score.</p>
        {FIELD_GAMES.map((t) => {
          const o = games[t]
          const bet = betFor(t)
          return (
            <div className={`game ${o.on ? 'on' : ''}`} key={t}>
              <div className="game-head">
                <label className="check">
                  <input type="checkbox" checked={o.on} onChange={(e) => updGame(t, { on: e.target.checked })} />
                  <strong>{GAME_LABELS[t]}</strong>
                </label>
                <button
                  type="button"
                  className={`info-btn ${rulesOpen === t ? 'on' : ''}`}
                  aria-expanded={rulesOpen === t}
                  aria-label={`How ${GAME_LABELS[t]} works`}
                  onClick={() => setRulesOpen(rulesOpen === t ? null : t)}
                >
                  i
                </button>
              </div>
              <p className="muted small">{HELP[t]}</p>
              {rulesOpen === t && <RulesPanel type={t} />}
              {o.on && t === 'wolf' && !groupSizes.includes(4) && <p className="muted small">Runs in every group that ends up with exactly 4 once people join.</p>}
              {o.on && t === 'sixPoint' && !groupSizes.includes(3) && <p className="muted small">Runs in every group that ends up with exactly 3 once people join.</p>}
              {o.on && (t === 'match' || t === 'nassau') && rows.length < 2 && (
                <p className="muted small">Pick the two players from the groups screen once they've joined.</p>
              )}
              {o.on && (
                <div className="opts">
                  {t !== 'snake' && !(t === 'stroke' && o.mode === 'gross') && (
                    <label>
                      Allowance %
                      <input inputMode="numeric" value={o.allowance} onChange={(e) => updGame(t, { allowance: e.target.value })} />
                    </label>
                  )}
                  {t === 'stroke' && (
                    <label>
                      Scoring
                      <select value={o.mode === 'gross' ? 'gross' : 'net'} onChange={(e) => updGame(t, { mode: e.target.value as GameOpt['mode'] })}>
                        <option value="net">Net</option>
                        <option value="gross">Gross</option>
                      </select>
                    </label>
                  )}
                  {t === 'betterBall' && (
                    <label>
                      Format
                      <select value={o.mode} onChange={(e) => {
                          const mode = e.target.value as 'stableford' | 'match'
                          // Each format has its own standard allowance.
                          updGame(t, { mode, allowance: String(Math.round(betterBallAllowance(mode) * 100)) })
                        }}>
                        <option value="stableford">Stableford</option>
                        <option value="match">Match play</option>
                      </select>
                    </label>
                  )}
                  {(t === 'match' || t === 'nassau') && rows.length >= 2 && (
                    <>
                      {(['a', 'b'] as const).map((side) => (
                        <label key={side}>
                          {side === 'a' ? 'Player' : 'v'}
                          <select value={o[side] ?? ''} onChange={(e) => updGame(t, { [side]: e.target.value })}>
                            <option value="">Pick</option>
                            {rows.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name || 'Unnamed'}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </>
                  )}
                </div>
              )}
              {o.on && !o.betting && (
                <button type="button" className="betbtn" aria-label={`Add a bet to ${GAME_LABELS[t]}`} onClick={() => updGame(t, { betting: true })}>
                  + Add a bet <span className="muted">optional</span>
                </button>
              )}
              {o.on && o.betting && (
                <div className="opts bets">
                  <div className="bethead wide">
                    <strong>Betting</strong>
                    <button type="button" className="link" aria-label={`Remove the bet from ${GAME_LABELS[t]}`} onClick={() => updGame(t, { betting: false })}>
                      Remove
                    </button>
                  </div>
                  {betsFor(t).length > 1 && (
                    <label className="wide">
                      How it pays
                      <select value={bet.value} onChange={(e) => updGame(t, { bet: e.target.value as Bet })}>
                        {betsFor(t).map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {bet.value === 'nines' &&
                    (['front', 'back'] as const).map((k) => (
                      <label key={k}>
                        £ {k} 9
                        <input inputMode="decimal" value={o[k]} placeholder="0" onChange={(e) => updGame(t, { [k]: e.target.value })} />
                      </label>
                    ))}
                  <label>
                    £ {bet.amount}
                    <input inputMode="decimal" value={o.stake} placeholder="0" onChange={(e) => updGame(t, { stake: e.target.value })} />
                  </label>
                  <p className="muted small wide">
                    {isPot(t, bet.value, pairsMatch) && potText(bet.value === 'nines', o, inPot(t))}
                    {bet.hint}
                  </p>
                </div>
              )}
            </div>
          )
        })}
        {!course && <p className="muted small">Choose a course at the top to create the round.</p>}
        {badIndex && <p className="warn small">Check {badIndex.name.trim() || 'the new player'}'s handicap. It should be from +10 to 54.</p>}
        {badGame && <p className="warn small">Check {GAME_LABELS[badGame]}: the allowance is a whole number from 0 to 100, and money is a number like 1 or 0.50.</p>}
        <button className="primary block" disabled={!valid || busy} onClick={create}>
          {busy ? 'Creating…' : 'Create round'}
        </button>
      </main>
    </div>
  )
}
