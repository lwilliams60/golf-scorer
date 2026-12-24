/**
 * What the AI coach is sent and what it must send back. Kept free of the SDK so the app and tests can use it.
 * Only golf numbers go to the coach: no names, emails or round codes.
 */
import type { Summary } from './stats'
import type { ClubSummary, Drill } from './sim.js'
import { clubLabel } from './sim.js'

export interface CoachRequest {
  handicapIndex: number
  clubs: ClubSummary[]
  /** On-course numbers from recent rounds, or null when there are none. */
  course: CourseFacts | null
  /** The rule-based drills the app already shows, so the coach builds on them rather than repeating them. */
  ruleDrills: string[]
}

export interface CourseFacts {
  rounds: number
  fairways: number | null
  missLeft: number | null
  missRight: number | null
  teePenaltiesPerRound: number | null
  gir: number | null
  approachMiss: Summary['approachMiss']
  approachByBand: Summary['approachByBand']
  sgTee: number | null
  sgApproach: number | null
}

export interface CoachReply {
  summary: string
  drills: Drill[]
}

export function courseFacts(s: Summary | null): CourseFacts | null {
  if (!s || !s.rounds) return null
  return {
    rounds: s.rounds,
    fairways: s.fairways,
    missLeft: s.missLeft,
    missRight: s.missRight,
    teePenaltiesPerRound: s.teePenaltiesPerRound,
    gir: s.gir,
    approachMiss: s.approachMiss,
    approachByBand: s.approachByBand.filter((b) => b.shots > 0),
    sgTee: s.sg.tee,
    sgApproach: s.sg.approach,
  }
}

export const COACH_SYSTEM = `You are a PGA-qualified golf coach inside a golf scoring app. A player has shared launch monitor numbers for each club and, where available, stats from their recent rounds.

Give practice recommendations for the long game (driver, woods, hybrids) and approach play (irons and wedges) only. Do not cover chipping, bunker play or putting.

Each drill must:
- be tied to specific numbers in the data, quoted in the "why"
- be something the player can do alone on a range or a simulator bay in 10 to 20 minutes
- have 3 to 5 short, concrete steps and a measurable target to beat
- use yards, and words for a right-handed golfer unless the data suggests otherwise

Prefer the 2 to 4 changes that would save the most shots for a player of this handicap. Link simulator patterns to on-course misses where both point the same way, and say so when they disagree. Do not repeat a drill the app already shows (listed under "Drills already shown"); build on it or pick something else. If the data is too thin to say something, say so in the summary rather than guessing.

Write in plain British English for a club golfer, with no jargon left unexplained. Keep the summary to two sentences.`

/** The player's numbers in words, shared by the practice coach and the swing coach. */
export function coachDataLines(r: Pick<CoachRequest, 'handicapIndex' | 'clubs' | 'course'>): string[] {
  const pct = (x: number | null) => (x == null ? 'not logged' : `${Math.round(x * 100)}%`)
  const lines: string[] = [`Handicap index: ${r.handicapIndex}`, '', r.clubs.length ? 'Launch monitor, per club (carry in yards; side: negative is left):' : 'No launch monitor numbers yet.']
  for (const c of r.clubs) {
    const bits = [
      `${clubLabel(c.club)}: ${c.shots} shots`,
      `carry ${c.carry} (most ${c.carryLow}-${c.carryHigh})`,
      c.total != null ? `total ${c.total}` : '',
      c.sideLow != null ? `side ${c.sideLow} to ${c.sideHigh}, typical ${c.sideBias}` : '',
      c.smash != null ? `smash ${c.smash}` : '',
      c.launch != null ? `launch ${c.launch}°` : '',
      c.spin != null ? `spin ${c.spin} rpm` : '',
      c.faceToPath != null ? `face to path ${c.faceToPath}°` : '',
      c.mishits ? `${c.mishits} mishits left out` : '',
    ].filter(Boolean)
    lines.push(`- ${bits.join(', ')}`)
  }
  lines.push('')
  if (r.course) {
    const c = r.course
    lines.push(`On the course, last ${c.rounds} rounds:`)
    lines.push(`- Fairways hit ${pct(c.fairways)}; tee misses left ${pct(c.missLeft)}, right ${pct(c.missRight)}; tee penalties a round ${c.teePenaltiesPerRound ?? 'not logged'}`)
    lines.push(`- Greens in regulation ${pct(c.gir)}; missed approaches: ${Object.entries(c.approachMiss).map(([k, v]) => `${k} ${v}`).join(', ')}`)
    for (const b of c.approachByBand) lines.push(`- From ${b.band} yds: ${b.greens} of ${b.shots} greens, most common miss ${b.topMiss ?? 'none'}`)
    if (c.sgTee != null || c.sgApproach != null) lines.push(`- Estimated shots gained a round against scratch: tee ${c.sgTee ?? 'n/a'}, approach ${c.sgApproach ?? 'n/a'}`)
  } else lines.push('No on-course stats yet.')
  return lines
}

export function coachUserMessage(r: CoachRequest): string {
  const lines = coachDataLines(r)
  lines.push('', `Drills already shown: ${r.ruleDrills.length ? r.ruleDrills.join('; ') : 'none'}`)
  return lines.join('\n')
}

export const COACH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'drills'],
  properties: {
    summary: { type: 'string' },
    drills: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area', 'title', 'why', 'how'],
        properties: {
          area: { type: 'string', enum: ['long', 'approach'] },
          title: { type: 'string' },
          why: { type: 'string' },
          how: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const

/** Checks the reply before the app shows it. */
export function readCoachReply(x: unknown): CoachReply | null {
  if (!x || typeof x !== 'object') return null
  const o = x as { summary?: unknown; drills?: unknown }
  if (typeof o.summary !== 'string' || !Array.isArray(o.drills)) return null
  const drills: Drill[] = []
  for (const d of o.drills as Record<string, unknown>[]) {
    if (!d || (d.area !== 'long' && d.area !== 'approach') || typeof d.title !== 'string' || typeof d.why !== 'string' || !Array.isArray(d.how)) continue
    drills.push({ area: d.area, title: d.title, why: d.why, how: d.how.filter((h): h is string => typeof h === 'string').slice(0, 6), weight: 0 })
  }
  return { summary: o.summary, drills: drills.slice(0, 5) }
}
