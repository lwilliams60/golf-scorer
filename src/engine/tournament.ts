import { gross, scoreGame, stablefordPoints } from './games'
import { holePar, holeSI, playingHandicap, strokesOnHole } from './handicap'
import type { GameConfig, Gender, Prizes, Round } from './types'

/**
 * A tournament is one or more rounds, on one day or several, with one running score.
 * cup: two sides play head-to-head matches for points, Ryder Cup style.
 * teams: any number of teams, with the best Stableford scores in the team counting on every hole.
 * singles: everyone for themselves, on Stableford points or net strokes.
 */
export type TournamentKind = 'cup' | 'teams' | 'singles'
export type Format = 'fourball' | 'foursomes' | 'greensomes' | 'scramble' | 'singles'

export const MAX_PLAYERS = 32

export const FORMATS: { id: Format; label: string; help: string }[] = [
  { id: 'fourball', label: 'Four-ball', help: 'Pairs. Everyone plays their own ball and the better score counts. 90% of the difference in handicaps.' },
  { id: 'foursomes', label: 'Foursomes', help: 'Pairs share one ball and take alternate shots. Half of the combined handicaps.' },
  { id: 'greensomes', label: 'Greensomes', help: 'Pairs both drive, pick one, then take alternate shots. 60% of the lower handicap and 40% of the higher.' },
  { id: 'scramble', label: 'Scramble', help: 'Pairs both hit every shot and play the best one. 35% of the lower handicap and 15% of the higher.' },
  { id: 'singles', label: 'Singles', help: 'One against one. The higher handicap gets the full difference in shots.' },
]
export const formatLabel = (f: Format) => FORMATS.find((x) => x.id === f)!.label
export const sideSize = (f: Format) => (f === 'singles' ? 1 : 2)

export interface TournamentSetup {
  name: string
  kind: TournamentKind
  /** Team names. Empty for singles. */
  teams: string[]
  /** Teams: how many play in the event and how many make a team. Not set in tournaments made before this was asked for. */
  limit?: number
  size?: number
  /** Teams: how many scores count on each hole. */
  counting?: number
  /** Singles: what the leaderboard adds up. */
  scoring?: 'stableford' | 'stroke'
  createdBy: string
}

export interface TPlayer {
  id: string
  name: string
  handicapIndex: number
  gender: Gender
  /** Index into the team names, or null when not on a team yet. */
  team: number | null
  profileId?: string
  joined: number
}

/** Most players a tournament takes. */
export const playerLimit = (setup: Pick<TournamentSetup, 'limit'>) => setup.limit ?? MAX_PLAYERS

/** True when a team has all its players. */
export const teamFull = (setup: Pick<TournamentSetup, 'size'>, players: Pick<TPlayer, 'team'>[], team: number) => players.filter((p) => p.team === team).length >= (setup.size ?? Infinity)

/** Players without a place once the teams have changed, because their team has gone or is now too big. */
export function displaced<T extends Pick<TPlayer, 'team'>>(setup: Pick<TournamentSetup, 'size' | 'teams'>, players: T[]): T[] {
  return players.filter((p, i) => p.team !== null && (p.team >= setup.teams.length || teamFull(setup, players.slice(0, i), p.team)))
}

/** Side `a` is always the first team and side `b` the second. */
export interface Match {
  a: string[]
  b: string[]
}

export interface TGroup {
  players: string[]
  /** Hole the group tees off on, from 0. */
  start: number
}

export interface TRound {
  id: string
  /** Code of the round it is played in. */
  code: string
  date: string
  courseName: string
  /** Cup only. */
  format?: Format
  matches?: Match[]
  /** Share of handicap used, 0 to 1. Teams and singles only. */
  allowance?: number
  groups: TGroup[]
  prizes?: Prizes
  created: number
}

/**
 * Groups are filled in as one list of places, four to a group. In a cup each match has its places together,
 * first side first, so two singles matches go out in a group and a pairs match fills one by itself.
 */
export type Places = (string | null)[]
export const GROUP = 4

/** Which side a place belongs to in a cup. */
export const placeSide = (i: number, format: Format) => (Math.floor(i / sideSize(format)) % 2) as 0 | 1

/** Swaps the two middle places of every group, which turns singles places into pairs places and back. */
export const reorder = (places: Places): Places => places.map((_, i) => places[i % GROUP === 1 ? i + 1 : i % GROUP === 2 ? i - 1 : i])

/** Whole groups of places from draws of any size up to four. */
export const toPlaces = (groups: string[][]): Places => groups.flatMap((g) => Array.from({ length: GROUP }, (_, i) => g[i] ?? null))
export function matchPlaces(matches: Match[]): Places {
  const all: Places = matches.flatMap((m) => [...m.a, ...m.b])
  while (all.length % GROUP) all.push(null)
  return all
}

/** Matches with every place filled, and how many are only part filled. */
export function placedMatches(places: Places, format: Format): { matches: Match[]; short: number } {
  const size = sideSize(format)
  const matches: Match[] = []
  let short = 0
  for (let i = 0; i < places.length; i += size * 2) {
    const ids = places.slice(i, i + size * 2)
    if (ids.every((p) => p !== null)) matches.push({ a: ids.slice(0, size), b: ids.slice(size) })
    else if (ids.some((p) => p !== null)) short++
  }
  return { matches, short }
}

/** Groups with someone in them, with the hole each tees off on. */
export function placedGroups(places: Places, starts: number[]): TGroup[] {
  const out: TGroup[] = []
  for (let g = 0; g * GROUP < places.length; g++) {
    const players = places.slice(g * GROUP, (g + 1) * GROUP).filter((p) => p !== null)
    if (players.length) out.push({ players, start: starts[g] ?? 0 })
  }
  return out
}

/** Tee-off holes for groups all starting at once, spread evenly round the course. */
export const shotgun = (groups: number, holes: number): number[] => Array.from({ length: groups }, (_, k) => Math.floor((k * holes) / Math.max(groups, 1)) % holes)

/** The games a tournament round is played with. */
export function roundGames(kind: TournamentKind, scoring: TournamentSetup['scoring'], r: Pick<TRound, 'format' | 'matches' | 'allowance' | 'groups'>): GameConfig[] {
  if (kind !== 'cup') {
    const type = kind === 'singles' && scoring === 'stroke' ? 'stroke' : 'stableford'
    return [{ id: type, type, players: r.groups.flatMap((g) => g.players), allowance: r.allowance ?? 1, exact: true, stake: 0 }]
  }
  const format = r.format ?? 'singles'
  return (r.matches ?? []).map((m, k) => {
    const base = { id: `m${k + 1}`, players: [...m.a, ...m.b], stake: 0, exact: true }
    if (format === 'singles') return { ...base, type: 'match', allowance: 1 }
    const teams = [m.a, m.b]
    if (format === 'fourball') return { ...base, type: 'betterBall', betterBallMode: 'match', teams, allowance: 0.9 }
    if (format === 'scramble') return { ...base, type: 'scramble', scrambleMode: 'match', teams, allowance: 1 }
    return { ...base, type: format, teams, allowance: format === 'foursomes' ? 0.5 : 1 }
  })
}

// ---------- Cup scores ----------
export interface MatchLine {
  match: Match
  /** Points for each side once the match is over. */
  points: [number, number]
  /** Points if it ended as it stands now. */
  projected: [number, number]
  up: number
  played: number
  finished: boolean
  /** "2 UP · 11", "3 & 2", "Halved". */
  badge: string
}

const share = (up: number): [number, number] => (up > 0 ? [1, 0] : up < 0 ? [0, 1] : [0.5, 0.5])

/** The matches being played in a cup round, or null in any other round. */
export function cupMatches(round: Round): Match[] | null {
  if (!round.tournament) return null
  const games = round.games.filter((g) => /^m\d+$/.test(g.id))
  return games.length ? games.map((g) => ({ a: g.teams?.[0] ?? [g.players[0]], b: g.teams?.[1] ?? [g.players[1]] })) : null
}

export function matchLines(tr: Pick<TRound, 'matches'>, round: Round | null | undefined): MatchLine[] {
  return (tr.matches ?? []).map((match, k) => {
    const game = round?.games.find((g) => g.id === `m${k + 1}`)
    // Everyone has to be in the round before it can be scored.
    const st = round && game?.players.every((id) => round.players.some((p) => p.id === id)) ? scoreGame(round, game).match : undefined
    if (!st?.played) return { match, points: [0, 0], projected: [0, 0], up: 0, played: 0, finished: false, badge: 'v' }
    const by = Math.abs(st.up)
    const badge = st.finished
      ? by === 0
        ? 'Halved'
        : st.remaining
          ? `${by} & ${st.remaining}`
          : `${by} UP`
      : `${by === 0 ? 'Level' : `${by} UP`} · ${st.played}`
    return { match, points: st.finished ? share(st.up) : [0, 0], projected: share(st.up), up: st.up, played: st.played, finished: st.finished, badge }
  })
}

export interface CupBoard {
  points: [number, number]
  projected: [number, number]
  matches: number
  finished: number
  /** Points needed to win outright, over the rounds added so far. */
  toWin: number
}

export function cupBoard(lines: MatchLine[]): CupBoard {
  const sum = (k: 'points' | 'projected', t: 0 | 1) => lines.reduce((s, l) => s + l[k][t], 0)
  return {
    points: [sum('points', 0), sum('points', 1)],
    projected: [sum('projected', 0), sum('projected', 1)],
    matches: lines.length,
    finished: lines.filter((l) => l.finished).length,
    toWin: lines.length / 2 + 0.5,
  }
}

/** 2.5 as "2½". */
export function points(v: number): string {
  const whole = Math.floor(v)
  return v - whole >= 0.5 ? `${whole || ''}½` : `${whole}`
}

// ---------- Teams and singles scores ----------
export interface Row {
  /** Player id, or the team's number as text. */
  id: string
  label: string
  members: string[]
  total: number
  display: string
  /** Score in each round, or null when not started. */
  rounds: (string | null)[]
  /** "1", "T2", or "" before anyone has a score. */
  place: string
  /** Holes played in the round being played now. */
  thru: number
  /** Picked up in a stroke play round, so out of the running. */
  out?: boolean
}

const toParText = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`)

/** One player's score for a round. Strokes are net against par, so players on different holes compare fairly. */
function playerRound(tr: TRound, round: Round, pid: string, stroke: boolean) {
  const p = round.players.find((x) => x.id === pid)
  if (!p) return null
  const ph = playingHandicap(round.course, p, tr.allowance ?? 1, true)
  let score = 0
  let thru = 0
  let out = false
  round.course.holes.forEach((h, i) => {
    const g = gross(round, pid, i)
    if (g === null) return
    thru++
    if (!stroke) score += stablefordPoints(round, pid, i, ph) ?? 0
    else if (g === 0) out = true
    else score += g - strokesOnHole(ph, holeSI(h, p), round.course.holes.length) - holePar(h, p)
  })
  return thru ? { score, thru, out } : null
}

/** A team's round: the best `counting` Stableford scores on every hole. */
function teamRound(tr: TRound, round: Round, members: string[], counting: number) {
  const inRound = members.flatMap((id) => round.players.find((p) => p.id === id) ?? [])
  const phs = inRound.map((p) => playingHandicap(round.course, p, tr.allowance ?? 1, true))
  let score = 0
  let thru = 0
  round.course.holes.forEach((_, i) => {
    const pts = inRound.flatMap((p, k) => stablefordPoints(round, p.id, i, phs[k]) ?? [])
    if (!pts.length) return
    thru++
    score += pts.sort((a, b) => b - a).slice(0, counting).reduce((a, b) => a + b, 0)
  })
  return thru ? { score, thru, out: false } : null
}

/** Players or teams, best first, over the rounds given. */
export function leaderboard(setup: TournamentSetup, players: TPlayer[], played: { tr: TRound; round: Round | null }[]): Row[] {
  const stroke = setup.kind === 'singles' && setup.scoring === 'stroke'
  const text = (n: number) => (stroke ? toParText(n) : `${n}`)
  const entries =
    setup.kind === 'teams'
      ? setup.teams.map((label, k) => ({ id: `${k}`, label, members: players.filter((p) => p.team === k).map((p) => p.id) }))
      : players.map((p) => ({ id: p.id, label: p.name, members: [p.id] }))
  const rows = entries.map((e) => {
    const scores = played.map(({ tr, round }) =>
      !round ? null : setup.kind === 'teams' ? teamRound(tr, round, e.members, setup.counting ?? 2) : playerRound(tr, round, e.id, stroke),
    )
    const done = scores.filter((s) => s !== null)
    const out = done.some((s) => s.out)
    const total = done.reduce((s, x) => s + x.score, 0)
    return { ...e, total, out, display: !done.length ? '–' : out ? 'NR' : text(total), rounds: scores.map((s) => s && (s.out ? 'NR' : text(s.score))), thru: done.at(-1)?.thru ?? 0, started: done.length > 0 }
  })
  const rank = (r: (typeof rows)[number]) => (!r.started ? 2 : r.out ? 1 : 0)
  rows.sort((a, b) => rank(a) - rank(b) || (stroke ? a.total - b.total : b.total - a.total) || a.label.localeCompare(b.label))
  return rows.map(({ started, ...r }) => {
    if (!started || r.out) return { ...r, place: '' }
    const level = rows.filter((x) => x.started && !x.out && x.total === r.total)
    const first = rows.findIndex((x) => x.started && !x.out && x.total === r.total) + 1
    return { ...r, place: `${level.length > 1 ? 'T' : ''}${first}` }
  })
}

// ---------- Drawing teams, groups and matches ----------
type Random = () => number

export function shuffle<T>(list: T[], random: Random = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Random teams of even strength: the lowest handicaps are dealt out first, one to each team in a random order, then the next lowest, and so on. */
export function drawTeams(players: Pick<TPlayer, 'id' | 'handicapIndex'>[], teams: number, random: Random = Math.random): Record<string, number> {
  const sorted = shuffle(players, random).sort((a, b) => a.handicapIndex - b.handicapIndex)
  let best: Record<string, number> = {}
  let gap = Infinity
  // A few deals, keeping the one with the closest averages.
  for (let go = 0; go < 30; go++) {
    const team: Record<string, number> = {}
    const sum = Array<number>(teams).fill(0)
    const size = Array<number>(teams).fill(0)
    for (let i = 0; i < sorted.length; i += teams) {
      const order = shuffle([...sum.keys()], random)
      sorted.slice(i, i + teams).forEach((p, k) => {
        team[p.id] = order[k]
        sum[order[k]] += p.handicapIndex
        size[order[k]]++
      })
    }
    const avg = sum.flatMap((s, k) => (size[k] ? s / size[k] : []))
    const spread = Math.max(...avg) - Math.min(...avg)
    if (spread < gap) {
      gap = spread
      best = team
    }
  }
  return best
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** How often each two players have already been in a group together. */
export function metBefore(groups: string[][]): Map<string, number> {
  const met = new Map<string, number>()
  for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) met.set(pairKey(g[i], g[j]), (met.get(pairKey(g[i], g[j])) ?? 0) + 1)
  return met
}

/** Tries a number of random draws and keeps the one that repeats the fewest earlier meetings. */
function freshest<T>(draw: () => T, groupsOf: (d: T) => string[][], earlier: string[][]): T {
  const met = metBefore(earlier)
  let best = draw()
  if (!met.size) return best
  const cost = (d: T) => [...metBefore(groupsOf(d)).keys()].reduce((s, k) => s + (met.get(k) ?? 0) ** 2, 0)
  let low = cost(best)
  for (let i = 0; i < 300 && low > 0; i++) {
    const d = draw()
    const c = cost(d)
    if (c < low) {
      best = d
      low = c
    }
  }
  return best
}

/** Sizes of groups of up to four, as even as they go: 7 is 4 and 3, 9 is 3, 3 and 3. */
export function groupSizes(n: number): number[] {
  const count = Math.ceil(n / 4)
  return Array.from({ length: count }, (_, k) => Math.floor(((k + 1) * n) / count) - Math.floor((k * n) / count))
}

function cut(ids: string[]): string[][] {
  let at = 0
  return groupSizes(ids.length).map((n) => ids.slice(at, (at += n)))
}

export const drawGroups = (ids: string[], earlier: string[][] = [], random: Random = Math.random) => freshest(() => cut(shuffle(ids, random)), (g) => g, earlier)

/** Teams of exactly two. They always go out in the same group. */
export function pairsIn(players: Pick<TPlayer, 'id' | 'team'>[], teams: number): string[][] {
  return Array.from({ length: teams }, (_, k) => players.filter((p) => p.team === k).map((p) => p.id)).filter((ids) => ids.length === 2)
}

/** Random groups that never split a pair, two pairs to a group. An odd pair goes out with anyone who has no partner, or as a two. */
export function drawPairs(pairs: string[][], others: string[], earlier: string[][] = [], random: Random = Math.random): string[][] {
  // A pair that has already been out on its own gets company first.
  const alone = (pair: string[]) => earlier.filter((g) => g.length === 2 && pair.every((id) => g.includes(id))).length
  return freshest(
    () => {
      // Pairs come first, so cutting the list into fours never splits one.
      const ids = [...shuffle(pairs, random).sort((a, b) => alone(b) - alone(a)).flat(), ...shuffle(others, random)]
      const groups = Array.from({ length: Math.ceil(ids.length / GROUP) }, (_, g) => ids.slice(g * GROUP, (g + 1) * GROUP))
      // Nobody plays alone: two people move over from the group before.
      const last = groups.at(-1)
      if (last?.length === 1 && groups.length > 1) last.unshift(...groups.at(-2)!.splice(2))
      return groups
    },
    (g) => g,
    earlier,
  )
}

/** Match-ups in the order given: first against first. Anyone left over sits out. */
export function pairOff(sideA: string[], sideB: string[], format: Format): Match[] {
  const size = sideSize(format)
  const n = Math.floor(Math.min(sideA.length, sideB.length) / size)
  return Array.from({ length: n }, (_, k) => ({ a: sideA.slice(k * size, (k + 1) * size), b: sideB.slice(k * size, (k + 1) * size) }))
}

export const drawMatches = (sideA: string[], sideB: string[], format: Format, earlier: string[][] = [], random: Random = Math.random) =>
  freshest(
    () => pairOff(shuffle(sideA, random), shuffle(sideB, random), format),
    (m) => m.map((x) => [...x.a, ...x.b]),
    earlier,
  )
