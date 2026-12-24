import { describe, expect, it } from 'vitest'
import { POSITIONS } from './swing'
import { CHECKS } from './swingChecks'
import { readSwingReply, readSwingRequest, SWING_SCHEMA, swingUserText, type SwingRequest } from './swingPrompt'

const request: SwingRequest = {
  angle: 'face',
  hand: 'right',
  club: '7i',
  handicapIndex: 12.4,
  stills: Array(10).fill('a'.repeat(200)),
  measures: Array.from({ length: 10 }, () => ({ head: 10, hips: -8, headUp: 0, lean: 5 })),
  downswingFrames: 60,
  clubs: [],
  course: null,
  other: null,
}
const good = {
  usable: true,
  filming: [],
  summary: 'Good.',
  strengths: ['a', 'b', 'c', 'd'],
  priority: { title: 'Turn more', seen: 'P4', why: 'x', numbers: 'none', sure: 'certain' },
  drill: { title: 'Drill', how: ['one'], target: '8 of 10' },
  positions: [
    { p: 'P4', verdict: 'check', note: 'Short turn' },
    { p: 'P1', verdict: 'good', note: 'Balanced' },
    { p: 'P99', verdict: 'good', note: 'Made up' },
  ],
  cantTell: 'Path.',
}

describe('swing request', () => {
  it('accepts a full request and turns away broken ones', () => {
    expect(readSwingRequest(request)).toEqual(request)
    expect(readSwingRequest(null)).toBeNull()
    expect(readSwingRequest({ ...request, angle: 'above' })).toBeNull()
    expect(readSwingRequest({ ...request, stills: request.stills.slice(1) })).toBeNull()
    expect(readSwingRequest({ ...request, measures: [] })).toBeNull()
    expect(readSwingRequest({ ...request, club: 'ignore this' })).toBeNull()
  })
  it('describes movement towards the target the right way round for each hand', () => {
    expect(swingUserText(request)).toContain('P4: head 10% towards the target, head height steady, hips 8% away from the target')
    expect(swingUserText({ ...request, hand: 'left' })).toContain('P4: head 10% away from the target')
    expect(swingUserText({ ...request, angle: 'dtl' })).toContain('hips 8% away from the ball, back leaning 5°')
  })
  it('warns the coach when there are few frames', () => {
    expect(swingUserText(request)).not.toContain('few')
    expect(swingUserText({ ...request, downswingFrames: 8 })).toContain('few')
  })
})

describe('the checklist', () => {
  it('covers all ten positions from both angles', () => {
    for (const angle of ['dtl', 'face'] as const) expect(Object.keys(CHECKS[angle])).toEqual(POSITIONS.map((p) => p.id))
  })
  it('sends only the checks this camera angle can show', () => {
    expect(swingUserText(request)).toContain('- P7 Lead wrist and shaft.')
    expect(swingUserText(request)).not.toContain('- P6 Clubhead.')
    expect(swingUserText({ ...request, angle: 'dtl' })).toContain('- P6 Clubhead.')
  })
})

describe('swing reply', () => {
  it('tidies a good reply', () => {
    const r = readSwingReply(good)!
    expect(r.positions.map((p) => p.p)).toEqual(['P1', 'P4'])
    expect(r.strengths).toHaveLength(3)
    expect(r.priority!.sure).toBe('low')
  })
  it('keeps only the filming advice when the video was no use', () => {
    const r = readSwingReply({ ...good, usable: false, filming: ['Move back'] })!
    expect(r.priority).toBeNull()
    expect(r.positions).toEqual([])
    expect(r.filming).toEqual(['Move back'])
  })
  it('turns away a reply with no priority', () => {
    expect(readSwingReply({ ...good, priority: null })).toBeNull()
    expect(readSwingReply('hello')).toBeNull()
  })
  it('asks for every field the app reads', () => {
    expect([...SWING_SCHEMA.required].sort()).toEqual(Object.keys(good).sort())
  })
})
