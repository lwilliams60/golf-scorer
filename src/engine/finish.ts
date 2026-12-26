import { ONE_BALL } from './games'
import { holePar } from './handicap'
import type { Round } from './types'

/** The teams, when every game is one ball per team: they enter one score per hole and nobody has a card of their own. */
export function teamsOnly(round: Round): string[][] | null {
  if (!round.games.length || round.games.some((g) => !ONE_BALL.includes(g.type))) return null
  return round.games.flatMap((g) => g.teams ?? [])
}

/** Teams in a group that play one ball between them, so enter a single score per hole. */
export const oneBallTeams = (round: Round, group: string[]): string[][] =>
  round.games.filter((g) => ONE_BALL.includes(g.type)).flatMap((g) => (g.teams ?? []).filter((t) => t.every((p) => group.includes(p))))

export interface Missing {
  id: string
  label: string
  /** Hole indexes from 0. */
  holes: number[]
}

/** Who still has holes without a score. In a one-ball round that is the team, not each player. */
export function missingScores(round: Round, players: string[]): Missing[] {
  const gaps = (line: (number | null)[] | undefined) => round.course.holes.map((_, i) => i).filter((i) => line?.[i] == null)
  const name = (id: string) => round.players.find((p) => p.id === id)?.name ?? id
  const teams = teamsOnly(round)
  const all = teams
    ? teams
        .filter((t) => t.some((p) => players.includes(p)))
        .map((t) => ({ id: t.join('+'), label: t.map(name).join(' & '), holes: gaps(round.teamScores[t.join('+')]) }))
    : players.map((id) => ({ id, label: name(id), holes: gaps(round.scores[id]) }))
  return all.filter((m) => m.holes.length > 0)
}

export type NeedKind = 'score' | 'team' | 'tee' | 'approachDist' | 'approach' | 'firstPutt' | 'putts'
export interface Need {
  kind: NeedKind
  /** Whose score is missing. */
  id?: string
  label: string
}

/**
 * What this phone's player still has to enter on a hole before moving on: every score they are keeping, and their own shots.
 * Scores somebody else enters on another phone are left out, because they may arrive late with no signal.
 */
export function holeNeeds(round: Round, me: string, hole: number): Need[] {
  const group = round.groups.find((g) => g.players.includes(me))
  if (!group) return []
  const out: Need[] = []
  const name = (id: string) => round.players.find((p) => p.id === id)?.name ?? id
  const teams = oneBallTeams(round, group.players)
  for (const t of teams)
    if ((t.includes(me) || group.scorer === me) && round.teamScores[t.join('+')]?.[hole] == null)
      out.push({ kind: 'team', id: t.join('+'), label: teams.length > 1 ? `${t.map(name).join(' & ')}'s score` : 'the team score' })
  if (teamsOnly(round)) return out

  const keeping = !group.scorer ? [me] : group.scorer === me ? group.players : []
  for (const id of keeping) if (round.scores[id]?.[hole] == null) out.push({ kind: 'score', id, label: id === me ? 'your score' : `${name(id)}'s score` })

  // Nothing to log on a hole you picked up on.
  if (round.scores[me]?.[hole] === 0) return out
  const s = round.stats[me]?.[hole] ?? {}
  const player = round.players.find((p) => p.id === me)
  if (player && holePar(round.course.holes[hole], player) >= 4 && !s.tee && (!s.fairway || s.fairway === 'na')) out.push({ kind: 'tee', label: 'your tee shot' })
  if (!s.approachDist) out.push({ kind: 'approachDist', label: 'approach distance' })
  if (!s.approach) out.push({ kind: 'approach', label: 'approach' })
  // Holed from off the green: there was no first putt.
  if (!s.firstPutt && s.putts !== 0) out.push({ kind: 'firstPutt', label: 'first putt' })
  if (s.putts == null) out.push({ kind: 'putts', label: 'putts' })
  return out
}

/**
 * Whether the ring can open a hole. `from` and `to` are hole indexes; holes count from where the group teed off. You can always look back, or return to a hole you've started. A new hole opens once the
 * one before it is complete, or at the very start, for groups that don't tee off on the 1st.
 */
export function canOpen(round: Round, me: string, from: number, to: number): boolean {
  const group = round.groups.find((g) => g.players.includes(me))
  if (!group) return true
  const n = round.course.holes.length
  const nth = (i: number) => (i - (group.start ?? 0) + n) % n
  if (nth(to) <= nth(from)) return true
  const team = oneBallTeams(round, group.players).find((t) => t.includes(me))?.join('+')
  const started = (i: number) => round.scores[me]?.[i] != null || Object.keys(round.stats[me]?.[i] ?? {}).length > 0 || (team != null && round.teamScores[team]?.[i] != null)
  return started(to) || holeNeeds(round, me, (to - 1 + n) % n).length === 0 || !round.course.holes.some((_, i) => started(i))
}
