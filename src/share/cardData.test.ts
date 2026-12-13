import { describe, expect, it } from 'vitest'
import newbury from '../data/newbury-and-crookham.json'
import type { Course, Round } from '../engine/types'
import { buildShareCard, toParText } from './cardData'

const course = { id: 'nc', ...newbury } as Course
const tee = course.tees[0].name
const player = (id: string, name: string, hi: number) => ({ id, name, handicapIndex: hi, gender: 'm' as const, tee })

// Newbury pars: 4 4 3 4 4 3 4 4 3 | 4 ...
function round(): Round {
  const pars = course.holes.map((h) => h.par_m)
  const luke = pars.map((p, i) => (i === 2 ? p - 1 : i === 7 ? p + 2 : i >= 10 && i <= 13 ? p : p + (i % 3 === 0 ? 1 : 0)))
  const sam = pars.map((p) => p + 1)
  return {
    id: 'r', code: 'ABC123', name: 'Sunday four', date: '2026-12-13', course,
    players: [player('l', 'Luke', 12), player('s', 'Sam', 18)],
    groups: [], games: [{ id: 'g1', type: 'stableford', players: ['l', 's'], allowance: 0.95, stake: 0 }],
    scores: { l: luke, s: sam }, teamScores: {},
    stats: { l: pars.map(() => ({ tee: 'fairway' as const, putts: 2 })) },
    wolf: {}, createdBy: 'l', updatedAt: 0,
  }
}

describe('share card data', () => {
  const d = buildShareCard(round(), 'l')
  it('totals the score and counts results against par', () => {
    const r = round()
    expect(d.gross).toBe(r.scores.l.reduce((s, v) => s! + v!, 0))
    expect(d.birdies).toBe(1)
    expect(d.doubles).toBe(1)
    expect(d.eagles + d.birdies + d.pars + d.bogeys + d.doubles).toBe(18)
    expect(d.toPar).toBe(d.gross - course.holes.reduce((s, h) => s + h.par_m, 0))
  })
  it('picks the best hole and longest run of pars or better', () => {
    expect(d.highlights[0]).toMatchObject({ label: 'Best hole', value: '3rd hole' })
    expect(d.highlights.find((h) => h.label === 'Hot streak')).toBeTruthy()
  })
  it('only counts fairways on par 4s and 5s', () => {
    expect(d.fairways?.of).toBe(course.holes.filter((h) => h.par_m >= 4).length)
    expect(d.putts).toBe(36)
  })
  it('ranks the headline game and finds my place', () => {
    expect(d.game?.title).toMatch(/Stableford/)
    expect(d.game?.standings).toHaveLength(2)
    expect(d.game?.myPos).toBeGreaterThan(0)
  })
  it('writes to-par the way golfers say it', () => {
    expect(toParText(0)).toBe('Level')
    expect(toParText(3)).toBe('+3')
    expect(toParText(-2)).toBe('−2')
  })
})
