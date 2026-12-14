import { describe, expect, it } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import { holeEntered, needsOwnScore, oneBallTeams, pairHandicap, scoreGame } from './games'
import { expandGames } from './groups'
import type { Course, GameConfig, Player, Round } from './types'

const course: Course = { id: 'nc', ...courseJson } as Course
const PARS = course.holes.map((h) => h.par_m)
// Silver tees: course handicap = index − 2.9, rounded.
const mk = (id: string, index: number): Player => ({ id, name: id, handicapIndex: index, gender: 'm', tee: 'Silver' })
const players = [mk('a', 12.9), mk('b', 22.9), mk('c', 2.9), mk('d', 2.9)] // CH 10, 20, 0, 0

function mkRound(games: GameConfig[], teamScores: Record<string, (number | null)[]> = {}): Round {
  return {
    id: 'r',
    code: 'ABCDEF',
    name: 'Test',
    date: '2026-12-14',
    course,
    players,
    groups: [{ id: 'g1', players: ['a', 'b', 'c', 'd'], scorer: null }],
    games,
    scores: {},
    teamScores,
    stats: {},
    wolf: {},
    createdBy: 'a',
    updatedAt: 0,
  }
}

const pairGame = (type: 'foursomes' | 'greensomes', pairMode: GameConfig['pairMode'], extra: Partial<GameConfig> = {}): GameConfig => ({
  id: type,
  type,
  players: ['a', 'b', 'c', 'd'],
  teams: [
    ['a', 'b'],
    ['c', 'd'],
  ],
  allowance: type === 'foursomes' ? 0.5 : 1,
  stake: 0,
  pairMode,
  ...extra,
})

describe('foursomes and greensomes', () => {
  it('works out team handicaps the WHS way', () => {
    const r = mkRound([])
    expect(pairHandicap(r, pairGame('foursomes', 'stableford'), ['a', 'b'])).toBe(15) // 50% of 10 + 20
    expect(pairHandicap(r, pairGame('greensomes', 'stableford'), ['a', 'b'])).toBe(14) // 60% of 10 + 40% of 20
  })
  it('scores Stableford off the team handicap', () => {
    const game = pairGame('foursomes', 'stableford')
    const r = mkRound([game], { 'a+b': PARS.map((p) => p + 1), 'c+d': PARS.map((p) => p) })
    const res = scoreGame(r, game)
    // a+b get a shot on SI 1–15 (net par, 2 pts) and none on SI 16–18 (net bogey, 1 pt).
    expect(res.standings.find((s) => s.id === 'a+b')?.value).toBe(33)
    expect(res.standings.find((s) => s.id === 'c+d')?.value).toBe(36)
  })
  it('gives the higher pair the difference in a match', () => {
    const game = pairGame('greensomes', 'match', { stake: 5 })
    const r = mkRound([game], { 'a+b': PARS.slice(), 'c+d': PARS.slice() })
    const res = scoreGame(r, game)
    expect(res.standings[0].id).toBe('a+b')
    expect(res.note).toContain('a & b wins 9 & 7 · a & b get 14') // shots on SI 1–14 win all but holes 3 and 6
    expect(res.money).toEqual({ a: 5, b: 5, c: -5, d: -5 })
  })
  it('shows NR in stroke play after a pick-up', () => {
    const game = pairGame('foursomes', 'stroke')
    const sc = PARS.slice() as (number | null)[]
    sc[3] = 0
    const res = scoreGame(mkRound([game], { 'a+b': sc }), game)
    expect(res.standings.find((s) => s.id === 'a+b')?.display).toBe('NR')
  })
  it('only needs the pair score when no other game needs your own', () => {
    const game = pairGame('foursomes', 'stableford')
    const r = mkRound([game], { 'a+b': [4] })
    expect(needsOwnScore(r, 'a')).toBe(false)
    expect(holeEntered(r, 'a', 0)).toBe(true)
    expect(holeEntered(r, 'c', 0)).toBe(false)
    expect(oneBallTeams(r, ['a', 'b', 'c', 'd']).map((t) => t.team.join('+'))).toEqual(['a+b', 'c+d'])
    const both = mkRound([game, { id: 'stableford', type: 'stableford', players: ['a', 'b', 'c', 'd'], allowance: 1, stake: 0 }])
    expect(needsOwnScore(both, 'a')).toBe(true)
  })
  it('lays pairs out over the groups', () => {
    const groups = [
      { id: 'g1', players: ['a', 'b', 'c', 'd'] },
      { id: 'g2', players: ['e', 'f', 'g'] },
    ]
    const sf = expandGames([{ type: 'foursomes', allowance: 0.5, stake: 0, pairMode: 'stableford' }], groups)
    expect(sf[0].teams).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f']])
    const m = expandGames([{ type: 'greensomes', allowance: 1, stake: 0, pairMode: 'match' }], groups)
    expect(m.map((x) => x.id)).toEqual(['gs-g1'])
  })
})
