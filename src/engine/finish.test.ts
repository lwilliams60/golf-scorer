import { describe, expect, it } from 'vitest'
import course from '../data/newbury-and-crookham.json'
import { assemble } from '../store/round'
import { indexText, parseIndex, playingHandicap } from './handicap'
import { betterBallAllowance } from './games'
import { expandGames } from './groups'
import type { Course, Player } from './types'
import { canOpen, holeNeeds, missingScores, teamsOnly } from './finish'

const player = (id: string, name: string) => ({ id, name, handicapIndex: 10, gender: 'm', tee: 'Purple' })
const round = (types: string[], more: Record<string, unknown> = {}) =>
  assemble('ABC123', {
    setup: {
      name: 'R',
      date: '2026-12-25',
      course,
      games: [],
      templates: types.map((type) => ({ type, allowance: 1, stake: 0 })),
      groups: [{ id: 'g1', players: ['a', 'b'] }],
      createdBy: 'a',
    },
    'p|a': player('a', 'Ann'),
    'p|b': player('b', 'Bob'),
    ...more,
  })!
const team = (holes: number) => Object.fromEntries(Array.from({ length: holes }, (_, i) => [`t|a+b|${i}`, 4]))

describe('finishing a round', () => {
  it('needs only the team score in a scramble', () => {
    expect(missingScores(round(['scramble'], team(18)), ['a', 'b'])).toEqual([])
    expect(missingScores(round(['scramble'], team(17)), ['a', 'b'])).toEqual([{ id: 'a+b', label: 'Ann & Bob', holes: [17] }])
  })
  it("needs each player's score when there is another game too", () => {
    const r = round(['scramble', 'stableford'], team(18))
    expect(teamsOnly(r)).toBeNull()
    expect(missingScores(r, ['a', 'b']).map((m) => m.label)).toEqual(['Ann', 'Bob'])
  })
})

describe('completing a hole', () => {
  const shots = { tee: 'fairway', approachDist: '100-125', approach: 'green', firstPutt: '10-20', putts: 2 }
  const kinds = (r: ReturnType<typeof round>, hole = 0) => holeNeeds(r, 'a', hole).map((x) => x.label)

  it('asks for my score and shots when everyone scores themselves', () => {
    expect(kinds(round(['stableford']))).toEqual(['your score', 'your tee shot', 'approach distance', 'approach', 'first putt', 'putts'])
    expect(kinds(round(['stableford'], { 's|a|0': 4, 'st|a|0': shots }))).toEqual([])
  })
  it('asks the scorer for every score, and nobody else', () => {
    const done = { 's|a|0': 4, 'st|a|0': shots }
    expect(kinds(round(['stableford'], { ...done, 'scorer|g1': 'a' }))).toEqual(["Bob's score"])
    expect(kinds(round(['stableford'], { 'st|a|0': shots, 'scorer|g1': 'b' }))).toEqual([])
  })
  it('skips shots after picking up, the tee shot on a par 3 and the first putt when holed from off the green', () => {
    expect(kinds(round(['stableford'], { 's|a|0': 0 }))).toEqual([])
    const par3 = course.holes.findIndex((h) => h.par_m === 3)
    expect(kinds(round(['stableford']), par3)).not.toContain('your tee shot')
    expect(kinds(round(['stableford'], { 's|a|0': 4, 'st|a|0': { ...shots, firstPutt: undefined, putts: 0 } }))).toEqual([])
  })
  it('asks only for the team score in a scramble', () => {
    expect(kinds(round(['scramble']))).toEqual(['the team score'])
    expect(kinds(round(['scramble'], team(1)))).toEqual([])
  })
  it('opens the next hole once this one is done, any hole to start on, and holes already started', () => {
    expect(canOpen(round(['stableford']), 'a', 0, 9)).toBe(true)
    const part = round(['stableford'], { 's|a|0': 4 })
    expect(canOpen(part, 'a', 0, 1)).toBe(false)
    const done = round(['stableford'], { 's|a|0': 4, 'st|a|0': shots, 's|a|9': 4 })
    expect(canOpen(done, 'a', 0, 1)).toBe(true)
    expect(canOpen(done, 'a', 0, 2)).toBe(false)
    expect(canOpen(done, 'a', 0, 9)).toBe(true)
    expect(canOpen(done, 'a', 9, 3)).toBe(true)
  })
})

describe('handicap index', () => {
  it('reads plus handicaps the way golfers write them', () => {
    expect(['14.2', '0', '54', '+2', '+1.4', '-2', '14,2'].map(parseIndex)).toEqual([14.2, 0, 54, -2, -1.4, -2, 14.2])
    expect(['', '142', '54.1', '+11', 'abc', '1.2.3'].map(parseIndex)).toEqual([null, null, null, null, null, null])
    expect([14.2, 0, -2].map(indexText)).toEqual(['14.2', '0', '+2'])
    expect(Object.is(parseIndex('+0'), 0)).toBe(true)
  })
})

describe('playing handicap', () => {
  const p = (handicapIndex: number, tee = 'Purple') => ({ ...player('a', 'Ann'), handicapIndex, tee }) as Player
  it('puts the allowance on the unrounded course handicap in new rounds', () => {
    const c = course as unknown as Course
    // 13.4 × 122/113 − 0.7 = 13.767 → 14 rounded. × 0.9: 12.6 → 13 the old way, 12.39 → 12.
    expect(playingHandicap(c, p(13.4), 0.9)).toBe(13)
    expect(playingHandicap(c, p(13.4), 0.9, true)).toBe(12)
    // Nothing changes at 100%.
    expect(playingHandicap(c, p(13.4), 1, true)).toBe(playingHandicap(c, p(13.4), 1))
  })
  it('rounds a plus handicap up towards zero', () => {
    const c = course as unknown as Course
    expect(playingHandicap(c, { ...p(0), courseHandicapOverride: -3 }, 0.5, true)).toBe(-1)
  })
  it('uses 90% for better ball match play and 85% for Stableford', () => {
    expect([betterBallAllowance('match'), betterBallAllowance('stableford')]).toEqual([0.9, 0.85])
  })
  it('leaves rounds made before the change as they were', () => {
    const t = (exact?: boolean) => expandGames([{ type: 'stableford', allowance: 0.85, stake: 0, ...(exact ? { exact } : {}) }], [{ id: 'g1', players: ['a'] }])[0]
    expect(t().exact).toBeUndefined()
    expect(t(true).exact).toBe(true)
  })
})
