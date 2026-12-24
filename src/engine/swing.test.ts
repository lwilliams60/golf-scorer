import { describe, expect, it } from 'vitest'
import { clipProblem, downswingFrames, findPositions, guessAngle, measure, motionTimes, POSITIONS, tempo, type Body, type Pt, type Tracked } from './swing'

const pt = (x: number, y: number): Pt => ({ x, y, seen: 0.9 })
const SHOULDER = 0.35
const HIP = 0.52

/** A golfer standing still with their hands at (x, y). `wide` is how far apart the shoulders look. */
function body(x: number, y: number, wide = 0.2): Body {
  const pair = (h: number, w: number): [Pt, Pt] => [pt(0.5 + w / 2, h), pt(0.5 - w / 2, h)]
  return {
    nose: pt(0.5, 0.25),
    shoulders: pair(SHOULDER, wide),
    elbows: pair(0.45, wide),
    wrists: [pt(x + 0.01, y), pt(x - 0.01, y)],
    hips: pair(HIP, 0.12),
    knees: pair(0.7, 0.12),
    ankles: pair(0.88, 0.14),
    feet: pair(0.9, 0.16),
  }
}

/** Hand height through a made-up swing: [seconds, height], with straight lines between. */
const SWING: [number, number][] = [
  [0, 0.58],
  [1, 0.58],
  [2.5, 0.2],
  [2.7, 0.2],
  [3.4, 0.58],
  [4.1, 0.2],
  [5, 0.2],
]
const heightAt = (t: number) => {
  const i = SWING.findIndex(([at]) => at >= t)
  if (i <= 0) return SWING[0][1]
  const [[t0, y0], [t1, y1]] = [SWING[i - 1], SWING[i]]
  return y0 + ((y1 - y0) * (t - t0)) / (t1 - t0)
}
const film = (step: number, height = heightAt, secs = 5): Tracked[] =>
  Array.from({ length: Math.floor(secs / step) + 1 }, (_, i) => ({ t: i * step, body: body(0.5, height(i * step)) }))

describe('finding the ten positions', () => {
  it('finds the top, impact and level-arm positions of a swing', () => {
    const { times } = findPositions(film(1 / 30))!
    expect(times).toHaveLength(POSITIONS.length)
    expect(times[2]).toBeCloseTo(1.91, 1)
    expect(times[3]).toBeCloseTo(2.6, 1)
    expect(times[4]).toBeCloseTo(2.98, 1)
    expect(times[6]).toBeCloseTo(3.4, 1)
    expect(times[8]).toBeCloseTo(3.82, 1)
  })
  it('starts at address, before the hands move', () => {
    const { times } = findPositions(film(1 / 30))!
    expect(times[0]).toBeLessThanOrEqual(1.1)
  })
  it('keeps the positions in order', () => {
    const { times } = findPositions(film(1 / 15))!
    expect([...times].sort((a, b) => a - b)).toEqual(times)
  })
  it('ignores one frame where the hands jump', () => {
    const clean = findPositions(film(1 / 30))!
    const track = film(1 / 30)
    track[95].body = body(0.9, 0.9)
    expect(findPositions(track)!.times[6]).toBeCloseTo(clean.times[6], 1)
  })
  it('finds nothing without a full swing', () => {
    expect(findPositions(film(1 / 30, () => 0.58))).toBeNull()
    // Hands go up and never come down.
    expect(findPositions(film(1 / 30, (t) => heightAt(Math.min(t, 2.6))))).toBeNull()
    expect(findPositions([])).toBeNull()
  })
})

describe('reading the picture', () => {
  it('tells face on from down the line by how wide the shoulders look', () => {
    expect(guessAngle(body(0.5, 0.58, 0.3), 9 / 16)).toBe('face')
    expect(guessAngle(body(0.5, 0.58, 0.08), 9 / 16)).toBe('dtl')
  })
  it('counts frames between the top and impact', () => {
    expect(downswingFrames([0, 0, 0, 2, 0, 0, 2.25], 240)).toBe(60)
  })
  it('spots a golfer who is cut off', () => {
    const b = body(0.5, 0.58)
    expect(clipProblem(b)).toBeNull()
    expect(clipProblem({ ...b, nose: pt(0.5, 0.01) })).toMatch(/head/)
    expect(clipProblem({ ...b, ankles: [pt(0.5, 0.99), pt(0.5, 0.99)] })).toMatch(/feet/)
  })
  it('measures movement since address and copes with a missing frame', () => {
    const a = body(0.5, 0.58)
    const moved = { ...a, nose: pt(0.5, 0.25 + 0.017) }
    const [first, second, third] = measure([a, moved, null], 1)
    expect(first).toEqual({ head: 0, hips: 0, headUp: 0, lean: 0 })
    expect(second!.headUp).toBe(-10)
    expect(third).toBeNull()
  })
})

describe('following the movement', () => {
  const times = [0, 0.3, 0.5, 0.75, 0.85, 0.95, 1, 1.05, 1.15, 1.5]
  it('spaces pictures evenly from the top to the follow-through', () => {
    const m = motionTimes(times, 240)
    expect(m).toHaveLength(20)
    expect(m.filter((x) => x.at < 0)).toHaveLength(4)
    expect(m[4].at).toBe(0)
    expect(m[19].at).toBe(160)
  })
  it('never repeats a frame when there are only a few', () => {
    const t = motionTimes(times, 30).map((x) => x.t)
    expect(new Set(t).size).toBe(t.length)
    expect(t.length).toBeLessThan(20)
  })
  it('works out tempo, and gives up when the positions make no sense', () => {
    expect(tempo(times)).toBe(3)
    const bad = times.map(() => 1)
    expect(tempo(bad)).toBeNull()
    expect(motionTimes(bad, 240)).toEqual([])
  })
})
