/**
 * Finds the ten P positions of a golf swing from where the body is in each frame.
 * All coordinates are fractions of the picture, with y growing downwards, so "low" hands have a big y.
 * The body tracker can't see the club, so the shaft positions (P2, P6 and P8) are judged from hand height.
 * The player checks them all before anything is sent.
 */

export interface Pt {
  x: number
  y: number
  /** How sure the tracker is that this point is in view, 0 to 1. */
  seen: number
}
type Pair = [left: Pt, right: Pt]
export interface Body {
  nose: Pt
  shoulders: Pair
  elbows: Pair
  wrists: Pair
  hips: Pair
  knees: Pair
  ankles: Pair
  feet: Pair
}
export interface Tracked {
  /** Seconds into the video. */
  t: number
  body: Body
}

export type Angle = 'dtl' | 'face'
export const ANGLES: Record<Angle, string> = { dtl: 'Down the line', face: 'Face on' }

export const POSITIONS = [
  { id: 'P1', name: 'Address', help: 'Just before the club moves' },
  { id: 'P2', name: 'Takeaway', help: 'Shaft level with the ground, going back' },
  { id: 'P3', name: 'Halfway back', help: 'Lead arm level with the ground' },
  { id: 'P4', name: 'Top', help: 'Where the club changes direction' },
  { id: 'P5', name: 'Early downswing', help: 'Lead arm level, coming down' },
  { id: 'P6', name: 'Before impact', help: 'Shaft level, coming down' },
  { id: 'P7', name: 'Impact', help: 'Club meets ball, or the frame just before' },
  { id: 'P8', name: 'After impact', help: 'Shaft level, going through' },
  { id: 'P9', name: 'Follow-through', help: 'Trail arm level with the ground' },
  { id: 'P10', name: 'Finish', help: 'Balanced at the end' },
] as const

const mid = (p: Pair) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** Both hands are on the club, so when the tracker puts them far apart one of them is wrong. */
function handPath(track: Tracked[]): { x: number; y: number }[] {
  let last: { x: number; y: number } | null = null
  const raw = track.map(({ body: { wrists } }) => {
    const [l, r] = wrists
    let h: { x: number; y: number }
    if (Math.hypot(l.x - r.x, l.y - r.y) < 0.08) {
      const wl = l.seen ** 2 + 1e-6
      const wr = r.seen ** 2 + 1e-6
      h = { x: (l.x * wl + r.x * wr) / (wl + wr), y: (l.y * wl + r.y * wr) / (wl + wr) }
    } else if (last && l.seen > 0.3 && r.seen > 0.3) {
      const from = last
      const d = (p: Pt) => Math.hypot(p.x - from.x, p.y - from.y)
      h = d(l) < d(r) ? l : r
    } else h = l.seen > r.seen ? l : r
    last = { x: h.x, y: h.y }
    return last
  })
  // Drop single-frame jumps.
  return raw.map((h, i) => {
    if (i === 0 || i === raw.length - 1) return h
    const near = raw.slice(i - 1, i + 2)
    return { x: median(near.map((p) => p.x)), y: median(near.map((p) => p.y)) }
  })
}

export interface Found {
  /** Seconds into the video for P1 to P10. */
  times: number[]
}

/** The ten positions, or null when there's no full swing in the video. */
export function findPositions(track: Tracked[]): Found | null {
  if (track.length < 12) return null
  const hands = handPath(track)
  const y = hands.map((h) => h.y)
  const t = track.map((f) => f.t)
  // The lower shoulder is the lead one going back and coming down, and the trail one going through.
  const shoulder = track.map(({ body }) => Math.max(body.shoulders[0].y, body.shoulders[1].y))
  const hip = track.map(({ body }) => mid(body.hips).y)
  const up = y.map((v, i) => v < shoulder[i])
  const end = track.length - 1

  // A swing is the quickest trip from hands high, down past the hips, to hands high again.
  let best: { from: number; to: number } | null = null
  let lastUp = -1
  for (let i = 0; i <= end; i++) {
    if (!up[i]) continue
    if (lastUp >= 0 && i - lastUp > 1) {
      let low = lastUp + 1
      for (let j = low; j < i; j++) if (y[j] > y[low]) low = j
      if (y[low] > hip[low] - 0.01 && (!best || t[i] - t[lastUp] < t[best.to] - t[best.from])) best = { from: lastUp, to: i }
    }
    lastUp = i
  }
  if (!best) return null

  let impact = best.from
  for (let i = best.from; i <= best.to; i++) if (y[i] > y[impact]) impact = i

  // Top: the middle of the stretch where the hands are about as high as they get.
  let start = best.from
  while (start > 0 && up[start - 1]) start--
  let peak = start
  for (let i = start; i <= best.from; i++) if (y[i] < y[peak]) peak = i
  const nearTop = y[peak] + 0.06 * (y[impact] - y[peak])
  let a = peak
  let b = peak
  while (a > start && y[a - 1] <= nearTop) a--
  while (b < best.from && y[b + 1] <= nearTop) b++
  const top = Math.round((a + b) / 2)
  const down = t[impact] - t[top]
  if (down <= 0) return null

  /** Time the hands cross a height between two frames, going forwards. */
  const cross = (from: number, to: number, line: (i: number) => number, rising: boolean): number => {
    for (let i = from + 1; i <= to; i++) {
      const d0 = y[i - 1] - line(i - 1)
      const d1 = y[i] - line(i)
      if (rising ? d0 >= 0 && d1 < 0 : d0 <= 0 && d1 > 0) return t[i - 1] + ((t[i] - t[i - 1]) * d0) / (d0 - d1 || 1)
    }
    return t[Math.round((from + to) / 2)]
  }

  // Start of the backswing: going back from the takeaway, the last moment the hands were still.
  let hipUp = start
  while (hipUp > 0 && y[hipUp] < hip[hipUp]) hipUp--
  let still = hipUp
  while (still > 0) {
    const w = t[still] - 0.35 * down
    const before: number[] = []
    for (let i = still - 1; i >= 0 && (t[i] >= w || before.length < 2); i--) before.push(i)
    const moved = Math.max(...before.map((i) => Math.hypot(hands[i].x - hands[still].x, hands[i].y - hands[still].y)))
    if (moved < 0.015) break
    still--
  }
  // The club moves before the hands do, so step back a little further.
  const p1 = Math.max(t[0], t[still] - 0.7 * (t[top] - t[still]))

  const p2 = cross(still, start, (i) => hip[i], true)
  const p3 = cross(hipUp, top, (i) => shoulder[i], true)
  const p5 = cross(top, impact, (i) => shoulder[i], false)
  const p6 = cross(top, impact, (i) => hip[i] + 0.35 * (y[impact] - hip[i]), false)
  const p8 = cross(impact, best.to, (i) => hip[i], true)
  const p9 = cross(impact, best.to, (i) => shoulder[i], true)
  let finish = best.to
  for (let i = best.to; i <= end && t[i] <= t[impact] + 1.7 * down; i++) if (y[i] <= y[finish]) finish = i

  const times = [p1, p2, p3, t[top], p5, p6, t[impact], p8, p9, t[finish]]
  for (let i = 1; i < times.length; i++) times[i] = Math.max(times[i], times[i - 1])
  return { times }
}

/** Which way the camera was pointing: shoulders look wide face on and narrow from behind the hands. */
export function guessAngle(address: Body, aspect: number): Angle {
  const s = mid(address.shoulders)
  const h = mid(address.hips)
  const torso = Math.hypot((s.x - h.x) * aspect, s.y - h.y) || 1
  return Math.abs(address.shoulders[0].x - address.shoulders[1].x) * aspect / torso > 0.7 ? 'face' : 'dtl'
}

/** Frames between the top and impact. A 30 fps video has about 8, a 240 fps one about 60, however slowly it plays. */
export const downswingFrames = (times: number[], fps: number) => Math.round((times[6] - times[3]) * fps)
export const ENOUGH_FRAMES = 20

export interface MotionTime {
  t: number
  /** How far from the top to impact, as a percentage. Below 0 is the backswing and over 100 is after impact. */
  at: number
}
/**
 * Moments that let the coach follow the movement: a few in the backswing, then evenly spaced from the top to P9.
 * Timed against the downswing rather than in seconds, because slow motion may play at any speed.
 */
export function motionTimes(times: number[], fps: number, going = 4, coming = 16): MotionTime[] {
  const [p1, top, impact, p9] = [times[0], times[3], times[6], times[8]]
  if (!(impact > top)) return []
  const want = [
    ...Array.from({ length: going }, (_, i) => p1 + ((top - p1) * (i + 1)) / (going + 1)),
    ...Array.from({ length: coming }, (_, i) => top + ((p9 - top) * i) / (coming - 1)),
  ]
  // A video with few frames can't fill every slot, and the same frame twice would look like a stall.
  const frames = [...new Set(want.map((t) => Math.round(t * fps)))].sort((a, b) => a - b)
  return frames.map((f) => ({ t: f / fps, at: Math.round(((f / fps - top) / (impact - top)) * 100) }))
}

/** Backswing time over downswing time. Good players are often near 3. */
export const tempo = (times: number[]): number | null => (times[6] > times[3] ? Math.round(((times[3] - times[0]) / (times[6] - times[3])) * 10) / 10 : null)

/** A reason the clip can't be used, or null. */
export function clipProblem(address: Body): string | null {
  if (address.nose.y < 0.03) return 'Your head is out of the picture. Move the phone further back and film again.'
  if (Math.max(...address.ankles.map((p) => p.y)) > 0.97) return 'Your feet are out of the picture. Move the phone further back and film again.'
  return null
}

export interface Measure {
  /** Sideways move since address as a percentage of the length of the player's back. Positive is to the right of the picture. */
  head: number
  hips: number
  /** Head height change since address, same scale. Positive is higher. */
  headUp: number
  /** Degrees the back leans from upright. Only useful down the line. */
  lean: number
}

/** Rough body measurements at each position, compared with address. `aspect` is picture width over height. */
export function measure(bodies: (Body | null)[], aspect: number): (Measure | null)[] {
  const a = bodies[0]
  if (!a) return bodies.map(() => null)
  const sq = (p: { x: number; y: number }) => ({ x: p.x * aspect, y: p.y })
  const s0 = sq(mid(a.shoulders))
  const h0 = sq(mid(a.hips))
  const back = Math.hypot(s0.x - h0.x, s0.y - h0.y) || 1
  const pc = (d: number) => Math.round((d / back) * 100)
  return bodies.map((b) => {
    if (!b) return null
    const s = sq(mid(b.shoulders))
    const h = sq(mid(b.hips))
    return {
      head: pc(sq(b.nose).x - sq(a.nose).x),
      hips: pc(h.x - h0.x),
      headUp: pc(a.nose.y - b.nose.y),
      lean: Math.round((Math.atan2(Math.abs(s.x - h.x), h.y - s.y) * 180) / Math.PI),
    }
  })
}
