import type { ContestType, Course, Round } from './types'

/** Prizes on single holes in a tournament round, open to everyone playing. */
export const CONTESTS: { id: ContestType; label: string; unit: string; rule: string }[] = [
  { id: 'nearestPin', label: 'Nearest the pin', unit: 'ft', rule: 'The tee shot has to finish on the green.' },
  { id: 'longestDrive', label: 'Longest drive', unit: 'yds', rule: 'The drive has to finish on the fairway.' },
]
export const contestInfo = (type: ContestType) => CONTESTS.find((c) => c.id === type)!

/** Usual holes: every par 3 for nearest the pin, and the first par 5 (or else the longest hole) for longest drive. */
export function usualHoles(course: Course, type: ContestType): number[] {
  const holes = course.holes.map((h, i) => ({ par: h.par_m, i, yards: course.tees[0]?.yards[i] ?? 0 }))
  if (type === 'nearestPin') return holes.filter((h) => h.par === 3).map((h) => h.i)
  const best = holes.find((h) => h.par === 5) ?? holes.filter((h) => h.par === 4).sort((a, b) => b.yards - a.yards)[0]
  return best ? [best.i] : []
}

/** Reads a typed distance. Null if it isn't one. A hole in one is 0 ft from the pin. */
export function parseDistance(type: ContestType, raw: string): number | null {
  const s = raw.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d)?$/.test(s)) return null
  const v = Number(s)
  return type === 'longestDrive' && (v === 0 || v > 500) ? null : v
}

export const distanceText = (type: ContestType, v: number) => `${v} ${contestInfo(type).unit}`

export interface Leader {
  players: string[]
  distance: number
}

/** Who holds a prize: closest or longest of everyone in the round. Level players share it. */
export function contestLeader(r: Round, type: ContestType, hole: number): Leader | null {
  const all = r.players.flatMap((p) => {
    const v = r.distances?.[type]?.[p.id]?.[hole]
    return v == null ? [] : [{ id: p.id, v }]
  })
  if (!all.length) return null
  const distance = (type === 'nearestPin' ? Math.min : Math.max)(...all.map((x) => x.v))
  return { players: all.filter((x) => x.v === distance).map((x) => x.id), distance }
}

/** Every prize in a round, in the order of the holes, with who holds it. */
export function prizes(r: Round): { type: ContestType; hole: number; leader: Leader | null }[] {
  return CONTESTS.flatMap(({ id }) => (r.prizes?.[id] ?? []).filter((h) => h < r.course.holes.length).map((hole) => ({ type: id, hole, leader: contestLeader(r, id, hole) })))
}
