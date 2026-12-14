import { describe, expect, it } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import { defaultContestHoles, scoreGame } from './games'
import { expandGames } from './groups'
import { assemble, key, type Setup } from '../store/round'
import type { Course, GameConfig, Player, Round } from './types'

const course: Course = { id: 'nc', ...courseJson } as Course
const mk = (id: string): Player => ({ id, name: id, handicapIndex: 10, gender: 'm', tee: 'Silver' })
const players = ['a', 'b', 'c'].map(mk)

function mkRound(games: GameConfig[], contests: Round['contests']): Round {
  return {
    id: 'r',
    code: 'ABCDEF',
    name: 'Test',
    date: '2026-12-14',
    course,
    players,
    groups: [{ id: 'g1', players: ['a', 'b', 'c'], scorer: null }],
    games,
    scores: {},
    teamScores: {},
    stats: {},
    wolf: {},
    contests,
    createdBy: 'a',
    updatedAt: 0,
  }
}

describe('side contests', () => {
  it('picks every par 3 for nearest the pin and the first par 5 for longest drive', () => {
    expect(defaultContestHoles(course, 'nearestPin')).toEqual([2, 5, 8, 14, 16])
    expect(defaultContestHoles(course, 'longestDrive')).toEqual([12])
  })
  it('gives nearest the pin to the closest and pays the pot to the winner', () => {
    const game: GameConfig = { id: 'nearestPin', type: 'nearestPin', players: ['a', 'b', 'c'], allowance: 0, stake: 2, contestHoles: [2, 5] }
    const r = mkRound([game], { nearestPin: { a: [null, null, 12], b: [null, null, 4.5], c: [] } })
    const res = scoreGame(r, game)
    expect(res.standings).toEqual([{ id: 'b', label: 'b', value: 1, display: '1 won', detail: 'Hole 3 · 4.5 ft' }])
    expect(res.money).toEqual({ a: -2, b: 4, c: -2 })
    expect(res.note).toContain('Still to play: 6')
  })
  it('gives longest drive to the longest and shares a tie', () => {
    const game: GameConfig = { id: 'longestDrive', type: 'longestDrive', players: ['a', 'b', 'c'], allowance: 0, stake: 3, contestHoles: [12] }
    const ld: (number | null)[] = []
    ld[12] = 280
    const r = mkRound([game], { longestDrive: { a: ld, b: [...ld], c: [] } })
    const res = scoreGame(r, game)
    expect(res.standings.map((s) => s.value)).toEqual([0.5, 0.5])
    expect(res.money).toEqual({ a: 1.5, b: 1.5, c: -3 })
  })
  it('reads distances back from the stored round', () => {
    const groups = [{ id: 'g1', players: ['a'] }]
    const games = expandGames([{ type: 'nearestPin', allowance: 0, stake: 0, contestHoles: [2] }], groups)
    const setup: Setup = { name: 'x', date: '2026-12-14', course, games, groups, createdBy: 'a' }
    const r = assemble('ABCDEF', { [key.setup]: setup, [key.player('a')]: players[0], [key.contest('nearestPin', 'a', 2)]: 7 })!
    expect(r.contests?.nearestPin?.a[2]).toBe(7)
    expect(scoreGame(r, r.games[0]).standings[0].detail).toBe('Hole 3 · 7 ft')
  })
})
