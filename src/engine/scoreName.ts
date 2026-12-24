import type { Clip, ClipLabel, Round } from './types'
import { holePar } from './handicap'

/** What a gross score is called against par. Null for no score or a pick up. */
export function scoreName(gross: number | null | undefined, par: number): string | null {
  if (!gross) return null
  if (gross === 1) return 'Hole in one'
  const d = gross - par
  if (d <= -3) return 'Albatross'
  if (d >= 3) return `${d} over`
  return ({ [-2]: 'Eagle', [-1]: 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double' } as Record<number, string>)[d]
}

/** Longest video clip, in seconds: long enough for the shot and the reaction. */
export const MAX_SECS = 30

export const CLIP_LABELS: Record<ClipLabel, string> = { great: 'Great shot', funny: 'Funny', lucky: 'Lucky', shank: 'Shank' }

/** The player, hole and score a clip goes with. The score is read live, so correcting it corrects the clip too. */
export function clipFacts(round: Round, c: Pick<Clip, 'player' | 'hole'>) {
  const p = round.players.find((x) => x.id === c.player)!
  const h = round.course.holes[c.hole]
  const par = holePar(h, p)
  const gross = round.scores[c.player]?.[c.hole] ?? null
  return { player: p, holeNo: h.n, par, gross, name: scoreName(gross, par), under: Boolean(gross && gross < par) }
}
