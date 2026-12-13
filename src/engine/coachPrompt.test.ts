import { describe, expect, it } from 'vitest'
import { coachUserMessage, courseFacts, readCoachReply } from './coachPrompt'
import { summarise } from './stats'

const clubs = [{ club: 'DR', shots: 10, carry: 236, total: 258, carryLow: 230, carryHigh: 241, sideLow: 4, sideHigh: 20, sideBias: 12, smash: 1.41, launch: 11, spin: 2950, faceToPath: 4.4, mishits: 1 }]

describe('coach prompt', () => {
  it('describes the bag and rounds without personal details', () => {
    const s = summarise([])
    s.rounds = 6
    const msg = coachUserMessage({ handicapIndex: 8.4, clubs, course: courseFacts(s), ruleDrills: ['Straighten the slice: gate drill'] })
    expect(msg).toMatch(/Driver: 10 shots, carry 236 \(most 230-241\)/)
    expect(msg).toMatch(/face to path 4.4°/)
    expect(msg).toMatch(/last 6 rounds/)
    expect(msg).toMatch(/Drills already shown: Straighten the slice/)
  })
  it('says when there are no rounds', () => {
    expect(courseFacts(summarise([]))).toBeNull()
    expect(coachUserMessage({ handicapIndex: 10, clubs, course: null, ruleDrills: [] })).toMatch(/No on-course stats yet/)
  })
  it('keeps only well-formed drills from the reply', () => {
    const r = readCoachReply({
      summary: 'Work on the slice.',
      drills: [
        { area: 'long', title: 'Gate', why: 'Face open 4°', how: ['a', 'b', 3] },
        { area: 'putting', title: 'x', why: 'y', how: [] },
      ],
    })
    expect(r?.drills).toHaveLength(1)
    expect(r?.drills[0].how).toEqual(['a', 'b'])
    expect(readCoachReply({ drills: [] })).toBeNull()
  })
})
