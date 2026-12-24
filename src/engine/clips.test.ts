import { describe, expect, it } from 'vitest'
import course from '../data/newbury-and-crookham.json'
import { assemble, key } from '../store/round'
import { clipFacts, scoreName } from './scoreName'
import type { Clip } from './types'

const player = (id: string, name: string) => ({ id, name, handicapIndex: 10, gender: 'm', tee: 'Purple' })
const clip = (id: string, more: Partial<Clip> = {}): Clip => ({ id, player: 'a', hole: 7, kind: 'video', ext: 'mp4', by: 'b', owner: 'pb', at: 1, ...more })
const base = {
  setup: { name: 'R', date: '2026-12-24', course, games: [], groups: [{ id: 'g1', players: ['a', 'b'] }], createdBy: 'a' },
  'p|a': player('a', 'Ann'),
  'p|b': player('b', 'Bob'),
}

describe('score names', () => {
  it('names scores against par', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((g) => scoreName(g, 4))).toEqual(['Hole in one', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double', '3 over'])
    expect(scoreName(2, 5)).toBe('Albatross')
  })
  it('has no name for a missing score or a pick up', () => {
    expect(scoreName(null, 4)).toBeNull()
    expect(scoreName(0, 4)).toBeNull()
  })
})

describe('clips in a round', () => {
  it('lists clips newest first and leaves out removed ones', () => {
    const r = assemble('ABC123', { ...base, [key.clip('1')]: clip('1'), [key.clip('2')]: clip('2', { at: 5 }), [key.clip('3')]: null })!
    expect(r.clips!.map((c) => c.id)).toEqual(['2', '1'])
  })
  it('ignores a clip of someone no longer in the round', () => {
    const r = assemble('ABC123', { ...base, [key.clip('1')]: clip('1', { player: 'gone' }) })!
    expect(r.clips).toEqual([])
  })
  it('collects reactions, and drops ones taken back', () => {
    const r = assemble('ABC123', { ...base, [key.reaction('1', 'a')]: { love: true, funny: true }, [key.reaction('1', 'b')]: { love: false, funny: true } })!
    expect(r.reactions!['1']).toEqual({ love: ['a'], funny: ['a', 'b'] })
  })
  it('follows the score if it is corrected after the clip was added', () => {
    const at = (g: number) => clipFacts(assemble('ABC123', { ...base, [key.score('a', 7)]: g })!, clip('1'))
    expect(at(3)).toMatchObject({ holeNo: 8, par: 4, name: 'Birdie', under: true })
    expect(at(5)).toMatchObject({ name: 'Bogey', under: false })
  })
})
