/**
 * Reading launch monitor numbers from a photo or screenshot. The server asks Claude to transcribe the
 * numbers into this shape; the app checks them and turns them into shots.
 */
import { clubKey, type SimShot } from './sim.js'

export const PHOTO_SYSTEM = `You read golf launch monitor and simulator data from photos and screenshots: TrackMan, Garmin, Rapsodo, Foresight, SkyTrak, Toptracer, Full Swing, Uneekor and similar, including photos of a bay screen taken at an angle.

Transcribe only numbers you can actually read. Never estimate or fill in a number that is cut off, blurred or missing: leave that field out. If the image shows no shot data, return an empty rows list and say why in "note".

Each row is either one shot or, when the screen shows averages per club, one club's average; for an average set "average" to true and "count" to the number of shots it covers if shown.

Use the club name as written (for example "7 Iron", "Dr", "PW", "56°"). Record the units the screen uses for distance (yards or metres) in "distanceUnit". For side or offline distance, use negative for left and positive for right; screens often show "L 5" or "5 R". Angles are in degrees; for face and path, positive means open or in-to-out (right for a right-hander).`

const n = { type: 'number' } as const
export const PHOTO_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['distanceUnit', 'rows', 'note'],
  properties: {
    distanceUnit: { type: 'string', enum: ['yards', 'metres'] },
    note: { type: 'string' },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['club', 'carry', 'average'],
        properties: {
          club: { type: 'string' },
          carry: n,
          total: n,
          side: n,
          ballSpeed: n,
          clubSpeed: n,
          launch: n,
          spin: n,
          path: n,
          face: n,
          average: { type: 'boolean' },
          count: { type: 'integer' },
        },
      },
    },
  },
} as const

export interface PhotoRow {
  club: string
  carry: number
  total?: number
  side?: number
  ballSpeed?: number
  clubSpeed?: number
  launch?: number
  spin?: number
  path?: number
  face?: number
  average: boolean
  count?: number
}

export interface PhotoReading {
  distanceUnit: 'yards' | 'metres'
  note: string
  rows: PhotoRow[]
}

const fin = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)

/** Checks what came back from the server before showing it. */
export function readPhotoReply(x: unknown): PhotoReading | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  if (!Array.isArray(o.rows)) return null
  const rows: PhotoRow[] = []
  for (const r of o.rows as Record<string, unknown>[]) {
    const carry = fin(r?.carry)
    if (!r || typeof r.club !== 'string' || carry == null || carry <= 0 || carry > 450) continue
    const row: PhotoRow = { club: r.club, carry, average: r.average === true }
    for (const k of ['total', 'side', 'ballSpeed', 'clubSpeed', 'launch', 'spin', 'path', 'face'] as const) {
      const v = fin(r[k])
      if (v != null) row[k] = v
    }
    const c = fin(r.count)
    if (c != null && c >= 1) row.count = Math.round(c)
    rows.push(row)
  }
  return { distanceUnit: o.distanceUnit === 'metres' ? 'metres' : 'yards', note: typeof o.note === 'string' ? o.note : '', rows: rows.slice(0, 300) }
}

/**
 * Turns rows the player has checked into shots. An average row stands in for its shots, so it is repeated
 * `count` times (3 if not shown): carry and direction stay right, and spread stays at zero rather than being made up.
 */
export function photoShots(p: PhotoReading): { shots: SimShot[]; unknownClubs: string[] } {
  const m = p.distanceUnit === 'metres' ? 1.0936 : 1
  const shots: SimShot[] = []
  const unknownClubs: string[] = []
  for (const r of p.rows) {
    const club = clubKey(r.club)
    if (!club) {
      if (!/putt/i.test(r.club)) unknownClubs.push(r.club)
      continue
    }
    const s: SimShot = { club, carry: Math.round(r.carry * m * 10) / 10 }
    if (r.total != null) s.total = Math.round(r.total * m * 10) / 10
    if (r.side != null) s.side = Math.round(r.side * m * 10) / 10
    for (const k of ['ballSpeed', 'clubSpeed', 'launch', 'spin', 'path', 'face'] as const) if (r[k] != null) s[k] = r[k]
    const times = r.average ? Math.min(Math.max(r.count ?? 3, 1), 30) : 1
    for (let i = 0; i < times; i++) shots.push({ ...s })
  }
  return { shots, unknownClubs }
}

/**
 * Joins the readings from several screenshots of one session into one table.
 * If they disagree on units, metres are turned into yards so every row matches.
 */
export function mergeReadings(list: PhotoReading[]): PhotoReading | null {
  if (!list.length) return null
  const unit = list.every((p) => p.distanceUnit === list[0].distanceUnit) ? list[0].distanceUnit : 'yards'
  const yd = (x: number | undefined) => (x == null ? x : Math.round(x * 1.0936 * 10) / 10)
  const rows = list.flatMap((p) =>
    p.distanceUnit === unit ? p.rows : p.rows.map((r) => ({ ...r, carry: yd(r.carry)!, total: yd(r.total), side: yd(r.side) })),
  )
  const notes = [...new Set(list.map((p) => p.note.trim()).filter(Boolean))]
  return { distanceUnit: unit, note: notes.join(' '), rows }
}
