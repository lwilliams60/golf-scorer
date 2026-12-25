import type { Round } from './types'

/** Scramble teams, when a scramble is the only game: the team enters one score per hole and nobody has a card of their own. */
export function teamsOnly(round: Round): string[][] | null {
  if (!round.games.length || round.games.some((g) => g.type !== 'scramble')) return null
  return round.games.flatMap((g) => g.teams ?? [])
}

export interface Missing {
  id: string
  label: string
  /** Hole indexes from 0. */
  holes: number[]
}

/** Who still has holes without a score. In a scramble-only round that is the team, not each player. */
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
