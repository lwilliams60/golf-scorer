import { Fragment, useCallback, useMemo, useRef, useState } from 'react'
import { go } from '../nav'
import { courseHandicap, holePar, holeSI, indexText, playingHandicap, strokesOnHole, teeFor } from '../engine/handicap'
import { TeeSelect } from './TeeSelect'
import { currentWolf, GAME_LABELS, hasMoney, oneBallShots, placeText, shotsIn, stablefordPoints, type GameResult } from '../engine/games'
import { moneyTotals, roundResults, settle } from '../engine/settle'
import { ShareCards } from './ShareCards'
import { cupMatches, matchLines } from '../engine/tournament'
import { PrizeEntry, PrizeRows } from './Prizes'
import { MatchRows } from './MatchRows'
import { canOpen, holeNeeds, missingScores, oneBallTeams, teamsOnly, type NeedKind } from '../engine/finish'
import type { ApproachBand, ApproachResult, HoleStats, Clip, Player, PuttBand, Round, TeeResult, WolfChoice } from '../engine/types'
import { APPROACH_BANDS, approachBandLabel, holeFacts, PUTT_BANDS } from '../engine/stats'
import { backend } from '../store/backend'
import { key, useRound } from '../store/round'
import { myPlayerIn, type Profile } from '../store/profile'
import { GroupsPanel } from './GroupsPanel'
import { AddClip } from './AddClip'
import { ClipThumb, ScoreKey, ScoreMark, VideoIcon } from './ClipBits'
import { ClipViewer } from './ClipViewer'
import { Moments, SendingList } from './Moments'
import { PlayerCard } from './PlayerCard'
import { clipsOn } from '../store/clips'
import { HoleDial } from './HoleDial'
import { Podium } from './Podium'
import { photo } from './Photo'

type Tab = 'card' | 'board' | 'moments' | 'settle' | 'summary' | 'groups' | 'player'
const TABS: [Tab, string][] = [
  ['card', 'Scorecard'],
  ['board', 'Leaderboard'],
  ...(clipsOn ? ([['moments', 'Moments']] as [Tab, string][]) : []),
  ['settle', 'Settle up'],
]
type OpenClips = (clips: Clip[], id: string, add?: { player: string; hole: number }) => void

export function RoundScreen({ code, profile }: { code: string; profile: Profile }) {
  const { round, status, set, pending } = useRound(code)
  const [tab, setTab] = useState<Tab>('card')
  const [copied, setCopied] = useState(false)
  const me = myPlayerIn(code)
  const [viewing, setViewing] = useState<{ pid: string; from: Tab; y: number } | null>(null)
  const [watching, setWatching] = useState<{ ids: string[]; first: string; add?: { player: string; hole: number } } | null>(null)
  const [adding, setAdding] = useState<{ player: string; hole: number } | null>(null)
  const closeClips = useCallback(() => setWatching(null), [])
  const closeAdd = useCallback(() => setAdding(null), [])

  if (status === 'loading' && !round) return <Shell title="Loading…" />
  if (!round && status === 'offline')
    return (
      <Shell title="No signal">
        <p className="pad">This round isn't saved on this phone yet. It will open by itself when your signal returns.</p>
      </Shell>
    )
  if (!round) return <Shell title="Round not found">{status === 'missing' && <p className="pad">Check the code and try again.</p>}</Shell>
  if (!me || !round.players.some((p) => p.id === me))
    return (
      <Shell title={round.name}>
        <div className="pad">
          <p>You're not in this round on this phone yet.</p>
          <button className="primary block" onClick={() => go(round.tournament ? `tournament/${round.tournament}` : `join/${code}`)}>
            {round.tournament ? 'Open the tournament' : 'Pick your name'}
          </button>
        </div>
      </Shell>
    )

  function openTab(t: Tab) {
    setTab(t)
    window.scrollTo({ top: 0 })
  }

  const openClips: OpenClips = (clips, id, add) => setWatching({ ids: clips.map((c) => c.id), first: id, add })
  function openPlayer(pid: string) {
    setViewing({ pid, from: tab, y: window.scrollY })
    openTab('player')
  }
  function closePlayer() {
    if (!viewing) return
    setTab(viewing.from)
    // Back to the same place on the leaderboard.
    requestAnimationFrame(() => window.scrollTo({ top: viewing.y }))
  }
  const lit = tab === 'player' ? viewing?.from : tab
  const tabs = round.games.some(hasMoney) ? TABS : TABS.filter(([t]) => t !== 'settle')

  async function share() {
    const url = `${location.origin}${location.pathname}#join/${code}`
    const text = `Join our round "${round!.name}" with code ${code}: ${url}`
    try {
      if (navigator.share) await navigator.share({ title: 'Golf round', text, url })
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
      <header className="rhead">
        <button className="iconbtn" aria-label={round.tournament ? 'Back to the tournament' : 'Back to home'} onClick={() => go(round.tournament ? `tournament/${round.tournament}` : '')}>
          <BackIcon />
        </button>
        <div>
          <h1>{round.name}</h1>
          <p>
            {round.course.name}
            {round.games.length > 0 && ` · ${[...new Set(round.games.map((g) => GAME_LABELS[g.type]))].join(', ')}`}
          </p>
        </div>
        <span className={`sync ${pending ? 'waiting' : ''}`} title={backend.kind === 'local' ? 'Test mode' : pending ? 'Waiting for signal' : 'Synced'}>
          {backend.kind === 'local' ? 'Test' : pending ? `${pending}↑` : '●'}
        </span>
      </header>
      <div className="rlinks">
        {round.tournament ? (
          <button className="invite-btn" onClick={() => go(`tournament/${round.tournament}`)}>
            Tournament scores ›
          </button>
        ) : (
          <button className="invite-btn" onClick={share} aria-label={`Invite players to join with code ${code}`}>
            {copied ? 'Invite link copied' : <>+ Invite · <span className="invite-code">{code}</span></>}
          </button>
        )}
        <button className="groups-btn" onClick={() => openTab('groups')}>
          {round.players.length} {round.players.length === 1 ? 'player' : 'players'} · {round.groups.length} {round.groups.length === 1 ? 'group' : 'groups'}
          {me === round.createdBy && !round.tournament ? (round.pairsToPick?.some((m) => !m.pair?.[0] || !m.pair?.[1]) ? ' · Pick match players' : ' · Edit') : ''} ›
        </button>
      </div>
      <div className="rtabs">
        <nav className="tabs">
          {tabs.map(([t, label]) => (
            <button key={t} className={lit === t ? 'on' : ''} onClick={() => openTab(t)}>
              {label}
            </button>
          ))}
        </nav>
      </div>
      {tab === 'card' && <Scorecard round={round} me={me} set={set} onFinish={() => openTab('summary')} onBoard={() => openTab('board')} onAdd={setAdding} onOpen={openClips} />}
      {tab === 'board' && <Board round={round} me={me} onSettle={() => openTab('settle')} onSummary={() => openTab('summary')} onPlayer={openPlayer} onOpen={openClips} />}
      {tab === 'moments' && <Moments round={round} me={me} set={set} onOpen={openClips} />}
      {tab === 'player' && viewing && <PlayerCard round={round} pid={viewing.pid} onBack={closePlayer} onOpen={openClips} />}
      {tab === 'summary' && <Summary round={round} me={me} onBack={() => openTab('card')} />}
      {tab === 'settle' && <Settle round={round} />}
      {tab === 'groups' && <GroupsPanel round={round} me={me} set={set} onBack={() => openTab('card')} />}
      {watching && (
        <ClipViewer
          round={round}
          clips={(round.clips ?? []).filter((c) => watching.ids.includes(c.id)).sort((a, b) => watching.ids.indexOf(a.id) - watching.ids.indexOf(b.id))}
          first={watching.first}
          me={me}
          set={set}
          onClose={closeClips}
          onAdd={
            watching.add &&
            (() => {
              setAdding(watching.add!)
              setWatching(null)
            })
          }
        />
      )}
      {adding && <AddClip round={round} player={adding.player} hole={adding.hole} me={me} profile={profile} onClose={closeAdd} />}
    </div>
  )
}

const Arrow = ({ d }: { d: string }) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)
const BackIcon = () => <Arrow d="M15 5l-7 7 7 7" />
const NextIcon = () => <Arrow d="M9 5l7 7-7 7" />

function Shell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="screen">
      <header className="rhead">
        <button className="iconbtn" aria-label="Back to home" onClick={() => go('')}>
          <BackIcon />
        </button>
        <h1>{title}</h1>
      </header>
      {children}
    </div>
  )
}

// ---------------- Scorecard ----------------
const DOTS_KNOWN = 'golf:dots'
function firstOpenHole(round: Round, players: string[], me: string) {
  const order = playOrder(round, players)
  const teams = teamsOnly(round) && oneBallTeams(round, players)
  const missing = (k: number) => (teams ? teams.some((t) => round.teamScores[t.join('+')]?.[k] == null) : players.some((p) => round.scores[p]?.[k] == null))
  const at = order.findIndex(missing)
  if (at < 0) return order[order.length - 1]
  // Scores in but shots still to log: carry on with that hole.
  return at > 0 && holeNeeds(round, me, order[at - 1]).length > 0 ? order[at - 1] : order[at]
}

/** Hole indexes in the order a group plays them. */
function playOrder(round: Round, players: string[]): number[] {
  const start = round.groups.find((g) => g.players.includes(players[0]))?.start ?? 0
  const n = round.course.holes.length
  return Array.from({ length: n }, (_, k) => (start + k) % n)
}

function Scorecard({
  round,
  me,
  set,
  onFinish,
  onBoard,
  onAdd,
  onOpen,
}: {
  round: Round
  me: string
  set: (k: string, v: unknown) => Promise<void>
  onFinish: () => void
  onBoard: () => void
  onAdd: (at: { player: string; hole: number }) => void
  onOpen: OpenClips
}) {
  const myGroup = round.groups.find((g) => g.players.includes(me)) ?? round.groups[0]
  const [groupId, setGroupId] = useState(myGroup.id)
  // If the organiser moves me, follow me to my new group.
  const [lastMine, setLastMine] = useState(myGroup.id)
  if (lastMine !== myGroup.id) {
    setLastMine(myGroup.id)
    setGroupId(myGroup.id)
  }
  const group = round.groups.find((g) => g.id === groupId) ?? myGroup
  const [hole, setHoleState] = useState(() => firstOpenHole(round, group.players, me))
  // Set when someone tries to move on too early: what's missing is marked until it's filled in.
  const [asked, setAsked] = useState(false)
  const sheet = useRef<HTMLElement>(null)
  // Further down the page, a hole change starts the next hole from its heading. The ring stays put when it's in view.
  const setHole = (i: number) => {
    setHoleState(i)
    setAsked(false)
    const el = sheet.current
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView()
  }
  const needs = group.players.includes(me) ? holeNeeds(round, me, hole) : []
  const ask = () => {
    setAsked(true)
    // People who turn off motion on their phone get there straight away.
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    // After the marks are drawn.
    requestAnimationFrame(() => sheet.current?.querySelector('.need')?.scrollIntoView({ block: 'center', behavior }))
  }
  /** Moves on only when this hole is complete. */
  const leave = (then: () => void) => (needs.length ? ask() : then())
  const pickHole = (i: number) => {
    if (!group.players.includes(me) || canOpen(round, me, hole, i)) return setHole(i)
    if (needs.length) return ask()
    // This hole is done but one in between isn't, so open that one.
    setHole(order.slice(order.indexOf(hole) + 1).find((k) => holeNeeds(round, me, k).length > 0) ?? i)
  }
  const need = (kind: NeedKind, id?: string) => asked && needs.some((x) => x.kind === kind && x.id === id)
  const h = round.course.holes[hole]
  const n = round.course.holes.length
  const order = playOrder(round, group.players)
  const at = order.indexOf(hole)
  const byId = (id: string) => round.players.find((p) => p.id === id)!
  const meP = byId(me)
  const scorer = group.scorer
  const canScore = (pid: string) => (scorer ? scorer === me : pid === me)
  // The first game each player is in decides their shots. In a match that is the difference between the players.
  const gameOf = (pid: string) => round.games.find((g) => g.type !== 'snake' && g.players.includes(pid))
  const hcpOf = (pid: string) => playingHandicap(round.course, byId(pid), gameOf(pid)?.allowance ?? 1, gameOf(pid)?.exact)
  const shotsOf = (pid: string) => {
    const g = gameOf(pid)
    // A team's shots are worked out for the team, so nobody has any of their own.
    if (g && teamsOnly(round)) return 0
    return strokesOnHole(g ? shotsIn(round, g, pid) : hcpOf(pid), holeSI(h, byId(pid)), n)
  }

  // What the dots mean, shown until "Got it" is tapped. Tapping a dot brings it back.
  const [keyOpen, setKeyOpen] = useState(() => localStorage.getItem(DOTS_KNOWN) == null)
  const showKey = (open: boolean) => {
    setKeyOpen(open)
    try {
      if (!open) localStorage.setItem(DOTS_KNOWN, '1')
    } catch {
      // Storage is full: the line shows again next time.
    }
  }
  const onHole = group.players.map(shotsOf)
  const gets = onHole.some((x) => x > 0)
  const gives = onHole.some((x) => x < 0)

  const wolfGame = round.games.find((g) => g.type === 'wolf' && g.players.every((p) => group.players.includes(p)))
  const teams = oneBallTeams(round, group.players)
  // When teams play one ball, the team score is the only one there is.
  const teamOnly = teams.length > 0 && teamsOnly(round) != null
  const teamShots = (t: string[]) => {
    const g = round.games.find((x) => x.teams?.includes(t))
    return g && g.teams!.length === 2 && (g.type !== 'scramble' || g.scrambleMode === 'match') ? strokesOnHole(oneBallShots(round, g)[g.teams!.indexOf(t)], h.si_m, n) : 0
  }
  const myStats: HoleStats = round.stats[me]?.[hole] ?? {}
  // The ring shows my round. Looking at another group, it shows their first player.
  const shown = byId(group.players.includes(me) ? me : (group.players[0] ?? me))
  const teamKey = teams.find((t) => t.includes(shown.id))?.join('+')
  const line = (teamKey ? round.teamScores[teamKey] : round.scores[shown.id]) ?? []
  const parOf = (x: Round['course']['holes'][number]) => (teamKey ? x.par_m : holePar(x, shown))
  const dial = round.course.holes.map((x, i) => ({
    n: x.n,
    par: parOf(x),
    score: line[i] ?? null,
    done: teamOnly ? teams.every((t) => round.teamScores[t.join('+')]?.[i] != null) : group.players.every((p) => round.scores[p]?.[i] != null),
  }))
  const played = dial.filter((d) => d.score)
  const toPar = played.reduce((t, d) => t + d.score! - d.par, 0)
  const strokesSoFar = played.reduce((t, d) => t + d.score!, 0)
  const stableford = teamKey ? undefined : round.games.find((g) => g.type === 'stableford' && g.players.includes(shown.id))
  const stablefordHcp = stableford ? (stableford.gross ? 0 : playingHandicap(round.course, shown, stableford.allowance, stableford.exact)) : 0
  const points = stableford && round.course.holes.reduce((t, _, i) => t + (stablefordPoints(round, shown.id, i, stablefordHcp) ?? 0), 0)
  const setStat = (patch: Partial<HoleStats>) => set(key.stat(me, hole), { ...myStats, ...patch })

  return (
    <main className="pad">
      {round.groups.length > 1 && (
        <select className="groupsel" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
          {round.groups.map((g, i) => (
            <option key={g.id} value={g.id}>
              Group {i + 1}: {g.players.map((p) => byId(p).name).join(', ')}
            </option>
          ))}
        </select>
      )}
      <div className="dialrow">
        <HoleDial holes={dial} current={hole} onPick={pickHole}>
          {shown.id !== me && <span>{shown.name}</span>}
          <span className="big">{played.length === 0 ? '–' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `−${-toPar}`}</span>
          <span>{played.length === 0 ? 'No scores yet' : points != null ? `${points} points` : `${strokesSoFar} strokes`}</span>
        </HoleDial>
        <div className="legend">
          <span>
            <i style={{ background: '#3E7A4E' }} />
            Under par
          </span>
          <span>
            <i style={{ background: '#A9C3A8' }} />
            Par
          </span>
          <span>
            <i style={{ background: '#C9822B' }} />
            Over par
          </span>
        </div>
      </div>

      <section className="holesheet" ref={sheet} aria-label={`Hole ${h.n}`}>
        <div className="holehead">
          <div>
            <h2 className="holeno" style={{ margin: 0 }}>
              Hole {h.n}
            </h2>
            <div className="muted">
              Par {holePar(h, meP)} · SI {holeSI(h, meP)} · {teeFor(round.course, meP).yards[hole] || '–'} yds ({meP.tee})
            </div>
          </div>
          <button className="nav" aria-label="Previous hole" disabled={at === 0} onClick={() => setHole(order[at - 1])}>
            <BackIcon />
          </button>
          <button className="nav" aria-label="Next hole" disabled={at === n - 1} onClick={() => leave(() => setHole(order[at + 1]))}>
            <NextIcon />
          </button>
        </div>

        {group.players.includes(me) && (
          <div className="scorerbar">
            Scoring:
            <select value={scorer ?? ''} onChange={(e) => set(key.scorer(group.id), e.target.value || null)}>
              <option value="">Everyone scores themselves</option>
              {group.players.map((p) => (
                <option key={p} value={p}>
                  {byId(p).name} scores for the group
                </option>
              ))}
            </select>
          </div>
        )}

        {wolfGame && <WolfPicker round={round} game={wolfGame} hole={hole} byId={byId} set={set} />}

        {teams.map((t) => {
          const id = t.join('+')
          const names = t.map((p) => byId(p).name).join(' & ')
          const shots = teamShots(t)
          return (
            <div className={`prow-score ${need('team', id) ? 'need' : ''}`} key={id}>
              <div>
                <strong>{teams.length > 1 ? names : 'Team score'}</strong> {shots > 0 && <span className="dots" aria-label={`${shots} handicap ${shots === 1 ? 'shot' : 'shots'} on this hole`} role="img">{'●'.repeat(shots)}</span>}
                <div className="muted small">{teams.length > 1 ? 'One score for the pair' : names}</div>
              </div>
              <Stepper
                value={round.teamScores[id]?.[hole] ?? null}
                par={h.par_m}
                disabled={!t.includes(me) && scorer !== me}
                onChange={(v) => set(key.team(id, hole), v)}
              />
            </div>
          )
        })}

        {group.players.map((pid) => {
          const p = byId(pid)
          const ph = hcpOf(pid)
          const strokes = shotsOf(pid)
          const v = round.scores[pid]?.[hole] ?? null
          const clips = (round.clips ?? []).filter((c) => c.player === pid && c.hole === hole)
          return (
            <div className={`prow-score ${pid === me ? 'me' : ''} ${need('score', pid) ? 'need' : ''}`} key={pid}>
              {clipsOn &&
                (clips[0] ? (
                  <button className="cam has" aria-label={`Open ${p.name}'s ${clips.length === 1 ? clips[0].kind : `${clips.length} clips`} on this hole`} onClick={() => onOpen(clips, clips[0].id, { player: pid, hole })}>
                    <ClipThumb code={round.code} clip={clips[0]} play={24} />
                  </button>
                ) : (
                  <button className="cam" aria-label={`Add a photo or video of ${p.name}`} onClick={() => onAdd({ player: pid, hole })}>
                    <VideoIcon />
                  </button>
                ))}
              <div className="who">
                <strong>{p.name}</strong> {strokes !== 0 && (
                  <button
                    className="dotbtn"
                    aria-label={`${p.name} ${strokes > 0 ? 'gets' : 'gives back'} ${Math.abs(strokes)} shot${Math.abs(strokes) > 1 ? 's' : ''} on this hole. What does this mean?`}
                    onClick={() => showKey(!keyOpen)}
                  >
                    {strokes > 0 ? <span className="dots">{'●'.repeat(strokes)}</span> : <span className="dots plus">+{-strokes}</span>}
                  </button>
                )}
                <div className="muted small">
                  {teamOnly ? `${p.tee} tees` : `PH ${indexText(ph)}`}
                  {!clipsOn && !teamOnly && ` · ${p.tee}`}
                  {v != null && v > 0 && ` · net ${v - strokes}`}
                </div>
              </div>
              {!teamOnly && <Stepper value={v} par={holePar(h, p)} disabled={!canScore(pid)} onChange={(nv) => set(key.score(pid, hole), nv)} />}
            </div>
          )
        })}
        {keyOpen && (gets || gives) && (
          <div className="dotkey">
            <span className={gets ? 'dots' : 'dots plus'}>{gets ? '●' : '+1'}</span>
            <span>{gets ? 'Each dot is a handicap shot on this hole' : 'Gives a shot back on this hole'}</span>
            <button className="link" onClick={() => showKey(false)}>
              Got it
            </button>
          </div>
        )}
        <PrizeEntry round={round} hole={hole} group={group.players} me={me} set={set} />
        <SendingList round={round} />
        {at < 2 && <p className="muted small">Couldn't finish a hole? Tap the score again to mark P/U (picked up).</p>}
        {scorer && scorer !== me && <p className="muted small">{byId(scorer).name} is scoring for this group. You can still log your own shots below.</p>}

        {group.players.includes(me) && !teamOnly && <QuickStats par={holePar(h, meP)} gross={round.scores[me]?.[hole]} stats={myStats} need={need} onChange={setStat} />}
        {group.players.includes(me) && at === 0 && (
          <div className="statrow" style={{ marginTop: 14 }}>
            <span>My tees</span>
            <TeeSelect course={round.course} tee={meP.tee} gender={meP.gender} onChange={(tee, gender) => set(key.player(me), { ...meP, tee, gender })} />
          </div>
        )}
        {at === 0 && <p className="muted small">Course handicap {indexText(courseHandicap(round.course, meP))} off {meP.tee}.</p>}
        {asked && needs.length > 0 && (
          <p className="needs" role="alert">
            Still to add on hole {h.n}: {needs.map((x) => x.label).join(', ')}.
          </p>
        )}
        <div className="holebtns">
          <button className="secondary" onClick={onBoard}>
            Leaderboard
          </button>
          {at < n - 1 ? (
            <button className="primary" onClick={() => leave(() => setHole(order[at + 1]))}>
              Next hole
            </button>
          ) : (
            <FinishButton round={round} players={group.players} order={order} onFinish={() => leave(onFinish)} onGoTo={setHole} />
          )}
        </div>
      </section>
    </main>
  )
}

function Stepper({ value, par, disabled, onChange }: { value: number | null; par: number; disabled?: boolean; onChange: (v: number | null) => void }) {
  if (disabled)
    return <div className={`stepper ro ${value === 0 ? 'pu' : ''}`}>{value == null ? '–' : value === 0 ? 'P/U' : value}</div>
  return (
    <div className="stepper">
      <button aria-label="One less" onClick={() => onChange(value == null || value === 0 ? par - 1 : Math.max(1, value - 1))}>−</button>
      <button className={`val ${value === 0 ? 'pu' : ''} ${value != null && value > 0 ? (value < par ? 'under' : value > par ? 'over' : 'par') : ''}`} onClick={() => onChange(value == null ? par : value === 0 ? null : 0)}>
        {value == null ? <small>Par?</small> : value === 0 ? 'P/U' : value}
      </button>
      <button aria-label="One more" onClick={() => onChange(value == null || value === 0 ? par + 1 : Math.min(15, value + 1))}>+</button>
    </div>
  )
}

const TEE_CHIPS: [TeeResult, string][] = [
  ['left', '← Left'],
  ['fairway', 'Fairway'],
  ['right', 'Right →'],
  ['bunker', 'Bunker'],
  ['penalty', 'Penalty'],
]
const APPROACH_CHIPS: [ApproachResult, string][] = [
  ['green', 'Green'],
  ['short', 'Short'],
  ['long', 'Long'],
  ['left', 'Left'],
  ['right', 'Right'],
  ['bunker', 'Bunker'],
]

function Chips<T extends string | number>({ items, value, four, onPick }: { items: [T, string][]; four?: boolean; value: T | undefined; onPick: (v: T | undefined) => void }) {
  return (
    <div className={`chips ${four ? 'four' : ''}`}>
      {items.map(([v, label]) => (
        <button key={String(v)} className={`chip ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onPick(value === v ? undefined : v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** A few taps per hole. Everything else (GIR, up and downs, sand saves, strokes gained) is worked out. */
function QuickStats({ par, gross, stats, need, onChange }: { par: number; gross: number | null | undefined; stats: HoleStats; need: (kind: NeedKind) => boolean; onChange: (p: Partial<HoleStats>) => void }) {
  const tee = stats.tee ?? (stats.fairway === 'hit' ? 'fairway' : stats.fairway === 'left' || stats.fairway === 'right' ? stats.fairway : undefined)
  const f = holeFacts(par, gross, stats)
  const notes: string[] = []
  const from = f.approachDist ? ` from ${approachBandLabel(f.approachDist)}` : ''
  if (f.gir === true) notes.push(`Green in regulation${from}`)
  if (f.gir === false) notes.push(`Missed green${from}`)
  if (f.sandChance && f.score != null) notes.push(f.sandSaved ? 'sand save' : 'bunker save missed')
  else if (f.scrambleChance) notes.push(f.scrambled ? 'up and down' : 'up and down missed')
  if (f.putts != null) notes.push(`${f.putts} putt${f.putts === 1 ? '' : 's'}${f.firstPutt ? ` from ${PUTT_BANDS.find((b) => b.id === f.firstPutt)!.label}` : ''}`)
  const sg = (
    [
      ['tee', f.sg.tee],
      ['approach', f.sg.approach],
      ['around green', f.sg.around],
      ['putting', f.sg.putting],
    ] as [string, number | null][]
  )
    .filter(([, v]) => v != null)
    .map(([k, v]) => `${k} ${v! > 0 ? '+' : v! < 0 ? '−' : ''}${Math.abs(v!).toFixed(1)}`)
  return (
    <section>
      {par >= 4 && (
        <div className={`chipgroup ${need('tee') ? 'need' : ''}`}>
          <div className="sechead">
            <strong>Tee shot</strong>
            <span>par 4s and 5s</span>
          </div>
          <Chips items={TEE_CHIPS} value={tee} onPick={(v) => onChange({ tee: v, fairway: undefined })} />
        </div>
      )}
      <div className={`chipgroup ${need('approachDist') ? 'need' : ''}`}>
        <div className="sechead">
          <strong>Approach distance</strong>
          <span>yards to the pin</span>
        </div>
        <Chips four items={APPROACH_BANDS.map((b) => [b.id, b.label] as [ApproachBand, string])} value={stats.approachDist} onPick={(v) => onChange({ approachDist: v })} />
      </div>
      <div className={`chipgroup ${need('approach') ? 'need' : ''}`}>
        <div className="sechead">
          <strong>Approach</strong>
          <span>green or where it missed</span>
        </div>
        <Chips items={APPROACH_CHIPS} value={stats.approach} onPick={(v) => onChange({ approach: v, gir: undefined })} />
      </div>
      <div className={`chipgroup ${need('firstPutt') ? 'need' : ''}`}>
        <div className="sechead">
          <strong>First putt</strong>
          <span>roughly how far</span>
        </div>
        <Chips items={PUTT_BANDS.map((b) => [b.id, b.label] as [PuttBand, string])} value={stats.firstPutt} onPick={(v) => onChange({ firstPutt: v })} />
      </div>
      <div className={`puttrow ${need('putts') ? 'need' : ''}`}>
        <strong>Putts</strong>
        <Chips
          items={[
            [0, '0'],
            [1, '1'],
            [2, '2'],
            [3, '3'],
            [4, '4+'],
          ]}
          value={stats.putts}
          onPick={(v) => onChange({ putts: v })}
        />
      </div>
      {notes.length > 0 && (
        <div className="worked">
          <span className="eyebrow">Worked out for you</span>
          <span>
            {notes.join(' · ')}
            {sg.length > 0 && ` · strokes gained: ${sg.join(', ')}`}
          </span>
        </div>
      )}
    </section>
  )
}

function WolfPicker({
  round,
  game,
  hole,
  byId,
  set,
}: {
  round: Round
  game: Round['games'][number]
  hole: number
  byId: (id: string) => Player
  set: (k: string, v: unknown) => Promise<void>
}) {
  const wolf = currentWolf(round, game, hole)
  const choice: WolfChoice | null | undefined = round.wolf[game.id]?.[hole]
  const pick = (partner: string | null) => set(key.wolf(game.id, hole), choice && choice.partner === partner ? null : { partner })
  return (
    <div className="wolf">
      <div>
        🐺 <strong>{byId(wolf).name}</strong> is Wolf
      </div>
      <div className="seg wrap">
        {game.players
          .filter((p) => p !== wolf)
          .map((p) => (
            <button key={p} className={choice?.partner === p ? 'on' : ''} onClick={() => pick(p)}>
              + {byId(p).name}
            </button>
          ))}
        <button className={choice && choice.partner === null ? 'on' : ''} onClick={() => pick(null)}>
          Lone Wolf
        </button>
      </div>
    </div>
  )
}

// ---------------- Leaderboard ----------------
function Board({ round, me, onSummary, onSettle, onPlayer, onOpen }: { round: Round; me: string; onSummary: () => void; onSettle: () => void; onPlayer: (pid: string) => void; onOpen: OpenClips }) {
  const results = useMemo(() => roundResults(round), [round])
  // The main game opens with its top three as columns, once somebody has a score to rank.
  const started = round.players.some((p) => round.scores[p.id]?.some((v) => v != null)) || Object.values(round.teamScores).some((t) => t.some((v) => v != null))
  // A cup round is matches, not a ranking.
  const matches = cupMatches(round)
  const main = !matches && started && results[0]?.standings.length > 1 && results[0].game.type !== 'snake' ? results[0] : null
  return (
    <main className="pad" style={main ? { paddingTop: 0 } : undefined}>
      {main && (
        <div className="phero board" style={photo}>
          <h2 className="podtitle">{main.title}</h2>
          <Podium round={round} result={main} me={me} onPlayer={onPlayer} onOpen={onOpen} />
        </div>
      )}
      {missingScores(round, round.players.map((p) => p.id)).length === 0 && (
        <button className="secondary block" onClick={onSummary}>
          Round summary
        </button>
      )}
      {results.length === 0 && <p className="muted">No games in this round, just scores.</p>}
      {matches && (
        <section className="result">
          <h3>Matches</h3>
          <MatchRows lines={matchLines({ matches }, round)} name={(id) => round.players.find((p) => p.id === id)?.name ?? '?'} me={me} />
        </section>
      )}
      {!matches && results.map((res, ri) => {
        const from = res === main ? 3 : 0
        // Nothing left to list once everyone is on the podium.
        if (from && res.standings.length <= from && !res.note) return null
        if (res.game.type === 'skins' && res.standings.every((s) => s.value <= 6)) return <Skins key={res.game.id} result={res} onPlayer={onPlayer} />
        return (
          <section className="result" key={res.game.id}>
            {!from && <h3>{res.title}</h3>}
            {res.note && <p className="muted small">{res.note}</p>}
            <table className="standings">
              <tbody>
                {res.standings.slice(from).map((s, k) => {
                  const i = from + k
                  const single = round.players.some((p) => p.id === s.id)
                  // Pictures go on the first game only, so they aren't repeated down the page.
                  const clips = ri === 0 ? (round.clips ?? []).filter((c) => s.id.split('+').includes(c.player)) : []
                  const text = (
                    <>
                      {s.label}
                      {s.detail && <span className="muted small">{s.detail}</span>}
                    </>
                  )
                  return (
                    <tr key={s.id}>
                      <td className="pos">{placeText(res.standings, i)}</td>
                      <td>
                        {single ? (
                          <button className="rowlink" aria-label={`Open ${s.label}'s scorecard`} onClick={() => onPlayer(s.id)}>
                            {text}
                          </button>
                        ) : (
                          <span className="rowlink">{text}</span>
                        )}
                      </td>
                      {clips.length > 0 && (
                        <td className="rowclip">
                          <button className="cam has" aria-label={`Watch ${s.label}, ${clips.length} ${clips.length === 1 ? 'clip' : 'clips'}`} onClick={() => onOpen(clips, clips[0].id)}>
                            <ClipThumb code={round.code} clip={clips[0]} play={24} />
                            {clips.length > 1 && <span className="count">{clips.length}</span>}
                          </button>
                        </td>
                      )}
                      <td className="val" colSpan={clips.length > 0 ? 1 : 2}>
                        {single ? (
                          <button className="rowlink val" tabIndex={-1} onClick={() => onPlayer(s.id)}>
                            {s.display} <span className="go">›</span>
                          </button>
                        ) : (
                          s.display
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )
      })}
      {round.prizes && (
        <section className="result">
          <h3>Prizes</h3>
          <PrizeRows round={round} />
        </section>
      )}
      {round.games.some(hasMoney) && (
        <button className="primary block" onClick={onSettle}>
          Settle up
        </button>
      )}
      <section className="result">
        <h3>Scorecards (gross)</h3>
        <ScoreGrid round={round} onPlayer={onPlayer} />
        <ScoreKey />
      </section>
    </main>
  )
}

/** Skins as a dot for each one won, with what they are worth so far. */
function Skins({ result, onPlayer }: { result: GameResult; onPlayer: (pid: string) => void }) {
  const most = Math.max(3, ...result.standings.map((s) => s.value))
  return (
    <section className="result">
      <div className="reshead">
        <h3>{result.title}</h3>
        {result.game.stake > 0 && <span className="muted small">{money(result.game.stake)} each</span>}
      </div>
      {result.note && <p className="muted small">{result.note}</p>}
      <div className="skins">
        {result.standings.map((s) => {
          const v = result.money[s.id] ?? 0
          return (
            <Fragment key={s.id}>
              <button className="who" onClick={() => onPlayer(s.id)}>
                {s.label}
              </button>
              <span className="pips" role="img" aria-label={`${s.value} ${s.value === 1 ? 'skin' : 'skins'}`}>
                {Array.from({ length: most }, (_, i) => (
                  <i key={i} className={i < s.value ? 'on' : ''} />
                ))}
              </span>
              {result.game.stake > 0 ? (
                <span className={`amt ${v > 0 ? 'gain' : v < 0 ? 'loss' : 'muted'}`}>
                  {v > 0 ? '+' : v < 0 ? '−' : ''}
                  {money(v)}
                </span>
              ) : (
                <span className="amt">{s.display}</span>
              )}
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}

// ---------------- Settle up ----------------
function money(v: number) {
  const s = Math.abs(v).toFixed(2).replace(/\.00$/, '')
  return `£${s}`
}

function Payments({ round, totals, final }: { round: Round; totals: Record<string, number>; final?: boolean }) {
  const payments = settle(totals)
  const name = (id: string) => round.players.find((p) => p.id === id)?.name ?? id
  const text = payments.map((p) => `${name(p.from)} pays ${name(p.to)} ${money(p.amount)}`).join('\n')
  return (
    <section className="result">
      <h3>Who pays who</h3>
      {payments.length === 0 && <p className="muted">{final ? 'All square, nobody owes anything.' : 'All square so far.'}</p>}
      <ul className="payments">
        {payments.map((p, i) => (
          <li key={i}>
            <strong>{name(p.from)}</strong> pays <strong>{name(p.to)}</strong> <span className="amt">{money(p.amount)}</span>
          </li>
        ))}
      </ul>
      {payments.length > 0 && (
        <button className="secondary" onClick={() => (navigator.share ? navigator.share({ text: `${round.name}\n${text}` }).catch(() => {}) : navigator.clipboard.writeText(text))}>
          Share results
        </button>
      )}
      {!final && <p className="muted small">Matches, pots, stroke play and scramble pay out once they are finished. Money per point or skin updates live.</p>}
    </section>
  )
}

function Settle({ round }: { round: Round }) {
  const results = useMemo(() => roundResults(round), [round])
  const totals = moneyTotals(results)
  const name = (id: string) => round.players.find((p) => p.id === id)?.name ?? id
  const anyStake = round.games.some(hasMoney)

  if (!anyStake) return <main className="pad"><p className="muted">No money games in this round.</p></main>
  return (
    <main className="pad">
      <Payments round={round} totals={totals} />
      <section className="result">
        <h3>By game</h3>
        <table className="standings">
          <tbody>
            {results
              .filter((r) => hasMoney(r.game))
              .map((r) => (
                <tr key={r.game.id}>
                  <td>
                    {r.title}
                    {r.game.pots && r.note && <div className="muted small">{r.note}</div>}
                  </td>
                  <td className="val small">
                    {Object.entries(r.money)
                      .filter(([, v]) => Math.abs(v) > 0.001)
                      .sort((a, b) => b[1] - a[1])
                      .map(([id, v]) => `${name(id)} ${v >= 0 ? '+' : '−'}${money(v)}`)
                      .join(', ') || '–'}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
      <section className="result">
        <h3>Net totals</h3>
        <table className="standings">
          <tbody>
            {round.players
              .map((p) => ({ p, v: totals[p.id] ?? 0 }))
              .sort((a, b) => b.v - a.v)
              .map(({ p, v }) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td className={`val ${v > 0 ? 'gain' : v < 0 ? 'loss' : ''}`}>
                    {v >= 0 ? '+' : '−'}
                    {money(v)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </main>
  )
}

// ---------------- Finishing ----------------
function FinishButton({ round, players, order, onFinish, onGoTo }: { round: Round; players: string[]; order: number[]; onFinish: () => void; onGoTo: (hole: number) => void }) {
  const missing = missingScores(round, players)
  if (missing.length === 0)
    return (
      <button className="primary" onClick={onFinish}>
        Finish round
      </button>
    )
  const first = order.find((i) => missing.some((m) => m.holes.includes(i)))!
  return (
    <div className="finish-wait">
      <p className="small">
        <strong>Scores still needed to finish:</strong>
        <br />
        {missing.map((m) => `${m.label}: ${m.holes.map((i) => round.course.holes[i].n).join(', ')}`).join(' · ')}
      </p>
      <button className="secondary block" onClick={() => onGoTo(first)}>
        Go to hole {round.course.holes[first].n}
      </button>
    </div>
  )
}

/** Full scorecard with out, in and total, coloured against each player's par. */
function ScoreGrid({ round, onPlayer }: { round: Round; onPlayer?: (pid: string) => void }) {
  const holes = round.course.holes
  const n = holes.length
  const split = n === 18 ? 9 : n
  const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((s, v) => s + (v ?? 0), 0)
  const parRow = holes.map((h) => h.par_m)
  const cells = (vals: (number | null | undefined)[], pars: number[]) => {
    const out: React.ReactNode[] = []
    vals.forEach((v, i) => {
      out.push(
        <td key={i}>{v == null ? '' : v === 0 ? '–' : <ScoreMark gross={v} par={pars[i]} small />}</td>,
      )
      if (split < n && i === split - 1) out.push(<td key="out" className="sub">{sum(vals.slice(0, split)) || ''}</td>)
    })
    if (split < n) out.push(<td key="in" className="sub">{sum(vals.slice(split)) || ''}</td>)
    out.push(<td key="tot" className="sub">{sum(vals) || ''}</td>)
    return out
  }
  return (
    <div className="gridwrap">
      <table className="grid">
        <thead>
          <tr>
            <th></th>
            {holes.map((h, i) => (
              <Fragment key={h.n}>
                <th>{h.n}</th>
                {split < n && i === split - 1 && <th className="sub">Out</th>}
              </Fragment>
            ))}
            {split < n && <th className="sub">In</th>}
            <th className="sub">Tot</th>
          </tr>
          <tr className="muted">
            <th>Par</th>
            {cells(parRow, parRow).map((c, i) => (
              <Fragment key={i}>{c}</Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {teamsOnly(round)?.map((t) => (
            <tr key={t.join('+')}>
              <th>{t.map((id) => round.players.find((p) => p.id === id)?.name).join(' & ')}</th>
              {cells(holes.map((_, i) => round.teamScores[t.join('+')]?.[i]), parRow)}
            </tr>
          ))}
          {!teamsOnly(round) && round.players.map((p) => {
            const sc = Array.from({ length: n }, (_, i) => round.scores[p.id]?.[i])
            return (
              <tr key={p.id}>
                <th>{onPlayer ? <button className="link" onClick={() => onPlayer(p.id)}>{p.name}</button> : p.name}</th>
                {cells(
                  sc,
                  holes.map((h) => holePar(h, p)),
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Summary({ round, me, onBack }: { round: Round; me: string; onBack: () => void }) {
  const [sharing, setSharing] = useState(false)
  const cup = cupMatches(round)
  const results = useMemo(() => roundResults(round), [round])
  const totals = moneyTotals(results)
  const anyStake = round.games.some(hasMoney)
  const missing = missingScores(round, round.players.map((p) => p.id))
  return (
    <main className="pad">
      <h2 style={{ marginTop: 4 }}>Round summary</h2>
      <p className="muted small">
        {round.course.name} · {new Date(round.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
      {missing.length > 0 && (
        <p className="small warn">Not everyone has finished yet, so these results may change. Still to come: {missing.map((m) => m.label).join(', ')}.</p>
      )}
      <button className="share-cta" onClick={() => setSharing(true)}>
        <span className="share-cta-icon" aria-hidden="true">✦</span>
        <span>
          <strong>Share your round</strong>
          <span className="muted small">Story cards for Instagram, Snapchat and Facebook</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>
      {sharing && <ShareCards round={round} playerId={me} onClose={() => setSharing(false)} />}
      {results.filter((res) => !cup || res.game.players.includes(me)).map((res) => (
        <section className="result" key={res.game.id}>
          <h3>{res.title}</h3>
          {res.standings[0] && (
            <p className="winner">
              🏆 {res.standings[0].label} <span className="muted">{res.standings[0].display}</span>
            </p>
          )}
          <table className="standings">
            <tbody>
              {res.standings.map((s, i) => (
                <tr key={s.id}>
                  <td className="pos">{placeText(res.standings, i)}</td>
                  <td>{s.label}</td>
                  <td className="val">{s.display}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {anyStake && (
        <>
          <Payments round={round} totals={totals} final={missing.length === 0} />
          <section className="result">
            <h3>Money won and lost</h3>
            <table className="standings">
              <tbody>
                {round.players
                  .map((p) => ({ p, v: totals[p.id] ?? 0 }))
                  .sort((a, b) => b.v - a.v)
                  .map(({ p, v }) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td className={`val ${v > 0 ? 'gain' : v < 0 ? 'loss' : ''}`}>
                        {v >= 0 ? '+' : '−'}
                        {money(v)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <section className="result">
        <h3>Full scorecard</h3>
        <ScoreGrid round={round} />
        <ScoreKey />
      </section>
      <button className="secondary block" onClick={onBack}>
        ‹ Back to scorecard
      </button>
      <button className="primary block" style={{ marginTop: 10 }} onClick={() => go(round.tournament ? `tournament/${round.tournament}` : '')}>
        {round.tournament ? 'Back to the tournament' : 'Done'}
      </button>
    </main>
  )
}
