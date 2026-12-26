import { describe, expect, it } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import { assemble, key, type Setup } from '../store/round'
import { parseDistance, prizes, usualHoles } from './contests'
import type { Course } from './types'

const course: Course = { id: 'nc', ...courseJson } as Course
const player = (id: string) => ({ id, name: id, handicapIndex: 10, gender: 'm', tee: 'Silver' })
const setup: Setup = { name: 'x', date: '2027-05-07', course, games: [], groups: [{ id: 'g1', players: ['a', 'b'] }], createdBy: 'a', prizes: { nearestPin: [2, 5], longestDrive: [12] } }
const base = { [key.setup]: setup, [key.player('a')]: player('a'), [key.player('b')]: player('b') }

describe('prizes on a hole', () => {
  it('suggests every par 3 and the first par 5', () => {
    expect(usualHoles(course, 'nearestPin')).toEqual([2, 5, 8, 14, 16])
    expect(usualHoles(course, 'longestDrive')).toEqual([12])
  })
  it('goes to the closest and the longest, and is shared when level', () => {
    const r = assemble('ABCDEF', {
      ...base,
      [key.distance('nearestPin', 'a', 2)]: 12,
      [key.distance('nearestPin', 'b', 2)]: 4.5,
      [key.distance('longestDrive', 'a', 12)]: 260,
      [key.distance('longestDrive', 'b', 12)]: 260,
    })!
    expect(prizes(r)).toEqual([
      { type: 'nearestPin', hole: 2, leader: { players: ['b'], distance: 4.5 } },
      { type: 'nearestPin', hole: 5, leader: null },
      { type: 'longestDrive', hole: 12, leader: { players: ['a', 'b'], distance: 260 } },
    ])
  })
  it('forgets a distance that is taken away, and players who are out of the round', () => {
    const far = { ...base, [key.distance('nearestPin', 'a', 2)]: 12 }
    expect(prizes(assemble('A', { ...far, [key.distance('nearestPin', 'b', 2)]: null })!)[0].leader?.players).toEqual(['a'])
    expect(prizes(assemble('A', { ...far, [key.distance('nearestPin', 'b', 2)]: 3, [key.player('b')]: null })!)[0].leader?.players).toEqual(['a'])
  })
  it('reads distances', () => {
    expect(['12', '4.5', '4,5', '0', '', 'x', '-3', '1200'].map((s) => parseDistance('nearestPin', s))).toEqual([12, 4.5, 4.5, 0, null, null, null, null])
    expect(['0', '265', '600'].map((s) => parseDistance('longestDrive', s))).toEqual([null, 265, null])
  })
})
