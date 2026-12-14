import { scoreGame } from './games'
import type { GameConfig, Gender, Round } from './types'

/**
 * A team event: two teams play a series of sessions (rounds), each made up of head-to-head matches.
 * Every match won is a point for the team, a halved match is half a point each.
 */
export type SessionFormat = 'singles' | 'fourball' | 'foursomes' | 'greensomes' | 'scramble'

export const SESSION_FORMATS: SessionFormat[] = ['fourball', 'foursomes', 'greensomes', 'scramble', 'singles']

export const FORMAT_LABELS: Record<SessionFormat, string> = {
  singles: 'Singles',
  fourball: 'Four-ball',
  foursomes: 'Foursomes',
  greensomes: 'Greensomes',
  scramble: 'Texas scramble',
}

export const FORMAT_HELP: Record<SessionFormat, string> = {
  singles: 'One against one, match play off full handicap difference.',
  fourball: 'Pairs, everyone plays their own ball and the better score counts. 90% allowance.',
  foursomes: 'Pairs share one ball and take alternate shots. 50% of combined handicaps.',
  greensomes: 'Pairs both drive, pick one, then alternate. 60% low + 40% high.',
  scramble: 'Pairs both hit every shot and play the best one. Scramble team handicaps.',
}

/** WHS Appendix C match play allowances for each format. */
export const FORMAT_ALLOWANCE: Record<SessionFormat, number> = {
  singles: 1,
  fourball: 0.9,
  foursomes: 0.5,
  greensomes: 1,
  scramble: 1,
}

export const sideSize = (f: SessionFormat) => (f === 'singles' ? 1 : 2)

export interface EventSetup {
  name: string
  teams: [string, string]
  /** Event player id of the organiser. */
  createdBy: string
}

export interface EventPlayer {
  id: string
  name: string
  handicapIndex: number
  gender: Gender
  team: 0 | 1
  profileId?: string
  joined?: number
}

/** One match in a session. Side `a` is always team 0 and side `b` team 1. */
export interface EventMatch {
  a: string[]
  b: string[]
}

export interface Session {
  id: string
  name: string
  format: SessionFormat
  /** Code of the round the session is played in. */
  roundCode: string
  matches: EventMatch[]
  courseName: string
  date: string
  created: number
}

export function teamLists(players: EventPlayer[]): [EventPlayer[], EventPlayer[]] {
  return [players.filter((p) => p.team === 0), players.filter((p) => p.team === 1)]
}

/** Pair players off in the order they are listed: first side of team 1 against first side of team 2, and so on. Anyone left over sits out. */
export function autoPairings(players: EventPlayer[], format: SessionFormat): EventMatch[] {
  const size = sideSize(format)
  const [a, b] = teamLists(players).map((t) => t.map((p) => p.id))
  const n = Math.min(Math.floor(a.length / size), Math.floor(b.length / size))
  return Array.from({ length: n }, (_, k) => ({ a: a.slice(k * size, k * size + size), b: b.slice(k * size, k * size + size) }))
}

/** The round's games and groups for a session: one group and one match per pairing. */
export function sessionGames(format: SessionFormat, matches: EventMatch[]): { games: GameConfig[]; groups: { id: string; players: string[] }[] } {
  const allowance = FORMAT_ALLOWANCE[format]
  const games: GameConfig[] = []
  const groups: { id: string; players: string[] }[] = []
  matches.forEach((m, k) => {
    const id = `m${k + 1}`
    const players = [...m.a, ...m.b]
    const base = { id, players, allowance, stake: 0 }
    groups.push({ id: `g${k + 1}`, players })
    if (format === 'singles') games.push({ ...base, type: 'match' })
    else if (format === 'fourball') games.push({ ...base, type: 'betterBall', betterBallMode: 'match', teams: [m.a, m.b] })
    else if (format === 'scramble') games.push({ ...base, type: 'scramble', scrambleMode: 'match', teams: [m.a, m.b] })
    else games.push({ ...base, type: format, pairMode: 'match', teams: [m.a, m.b] })
  })
  return { games, groups }
}

export interface MatchLine {
  match: EventMatch
  /** Points earned so far for team 0 and team 1. Only finished matches score. */
  points: [number, number]
  /** Points if every match ended as it stands now. */
  projected: [number, number]
  /** Positive = team 0 up. */
  up: number
  played: number
  finished: boolean
  text: string
}

/** Where each match of a session stands, from its round. */
export function sessionLines(session: Session, round: Round | null): MatchLine[] {
  return session.matches.map((m, k) => {
    const game = round?.games.find((g) => g.id === `m${k + 1}`)
    const st = round && game ? scoreGame(round, game).match?.status : undefined
    if (!st) return { match: m, points: [0, 0], projected: [0, 0], up: 0, played: 0, finished: false, text: 'Not started' }
    const share = (up: number): [number, number] => (up > 0 ? [1, 0] : up < 0 ? [0, 1] : [0.5, 0.5])
    return {
      match: m,
      points: st.finished ? share(st.up) : [0, 0],
      projected: st.played > 0 ? share(st.up) : [0, 0],
      up: st.up,
      played: st.played,
      finished: st.finished,
      text: st.text,
    }
  })
}

export interface Board {
  points: [number, number]
  projected: [number, number]
  matches: number
  /** Points a team needs to win the event outright. */
  toWin: number
  finished: number
}

export function eventBoard(lines: MatchLine[]): Board {
  const sum = (k: 'points' | 'projected', t: 0 | 1) => lines.reduce((s, l) => s + l[k][t], 0)
  return {
    points: [sum('points', 0), sum('points', 1)],
    projected: [sum('projected', 0), sum('projected', 1)],
    matches: lines.length,
    toWin: lines.length / 2 + 0.5,
    finished: lines.filter((l) => l.finished).length,
  }
}

/** "2½" style points. */
export function fmtPoints(v: number): string {
  const whole = Math.floor(v)
  const half = v - whole >= 0.5
  return half ? (whole ? `${whole}½` : '½') : `${whole}`
}
