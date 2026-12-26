/**
 * Launch monitor and simulator data: reading CSV exports, summarising each club,
 * and turning the numbers plus on-course stats into long game and approach drills.
 */
import type { Summary } from './stats'
import { approachBandLabel } from './stats.js'
import type { ApproachBand } from './types'

export interface SimShot {
  club: string
  /** Yards. */
  carry: number
  total?: number
  /** Yards offline at carry. Negative is left, positive is right. */
  side?: number
  ballSpeed?: number
  clubSpeed?: number
  /** Degrees. */
  launch?: number
  /** rpm */
  spin?: number
  /** Degrees. Positive is in-to-out. */
  path?: number
  /** Degrees to target. Positive is open (right for a right-hander). */
  face?: number
}

export interface SimSession {
  id: string
  /** ISO date the file was imported. */
  date: string
  source: string
  fileName: string
  shots: SimShot[]
}

// ---------- Reading files ----------

type Field = keyof SimShot
const norm = (s: string) => s.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '')

/** Header names used by TrackMan, Garmin, Rapsodo, Foresight, SkyTrak, Uneekor and others, most specific first. */
const COLUMNS: [Field, string[]][] = [
  ['club', ['club', 'clubtype', 'clubname', 'clubs']],
  ['carry', ['carry', 'carrydistance', 'carryflat', 'carrydist', 'carryyds', 'carryyards']],
  ['total', ['total', 'totaldistance', 'totaldist', 'run', 'totalyds']],
  ['side', ['carryside', 'sidecarry', 'carrydeviationdistance', 'carrylateral', 'offline', 'side', 'lateral', 'carrydeviation', 'deviation', 'sidedistance', 'totalside', 'totaldeviationdistance']],
  ['ballSpeed', ['ballspeed']],
  ['clubSpeed', ['clubspeed', 'clubheadspeed']],
  ['launch', ['launchangle', 'vla', 'verticallaunch', 'launchang', 'launch']],
  ['spin', ['spinrate', 'backspin', 'totalspin', 'spin']],
  ['path', ['clubpath', 'path']],
  ['face', ['faceangle', 'clubface', 'facetotarget', 'face']],
]

function splitRow(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"'
        i++
      } else q = !q
    } else if (c === sep && !q) {
      out.push(cur.trim())
      cur = ''
    } else cur += c
  }
  out.push(cur.trim())
  return out
}

/** Reads "152.3", "152,3", "5.2 L", "R 3", "-4.1°" and similar. Left is negative. */
export function num(raw: string | undefined, decimalComma = false): number | undefined {
  if (raw == null) return undefined
  let s = raw.trim()
  if (!s || s === '-' || /^n\/?a$/i.test(s)) return undefined
  if (decimalComma) s = s.replace(',', '.')
  const m = /-?\d+(\.\d+)?/.exec(s)
  if (!m) return undefined
  let v = Number(m[0])
  if (/\bL\b|L$|^L/i.test(s.replace(/[\d.\s°-]/g, ' ').trim()) && v > 0) v = -v
  return v
}

export interface ParseResult {
  shots: SimShot[]
  source: string
  /** Shown to the player when nothing could be read. */
  problem?: string
  skipped: number
}

/** Reads a CSV export from a launch monitor or simulator. */
export function parseSimCsv(text: string): ParseResult {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  const sep = [';', '\t', ','].find((s) => lines.slice(0, 5).some((l) => l.split(s).length > 4)) ?? ','
  const decimalComma = sep === ';'
  const rows = lines.map((l) => splitRow(l, sep))
  // The header is the first row naming both a club and a carry column.
  const hi = rows.findIndex((r) => r.some((c) => norm(c).startsWith('club')) && r.some((c) => norm(c).startsWith('carry')))
  if (hi < 0) return { shots: [], source: 'Unknown', skipped: 0, problem: "Couldn't find Club and Carry columns in this file." }
  const header = rows[hi]
  const unitRow = rows[hi + 1]?.some((c) => /^\[.*\]$|^\(.*\)$/.test(c)) ? rows[hi + 1] : null
  const col: Partial<Record<Field, number>> = {}
  const used = new Set<number>()
  for (const [f, names] of COLUMNS)
    for (const n of names) {
      const i = header.findIndex((h, j) => !used.has(j) && norm(h) === n)
      if (i >= 0) {
        col[f] = i
        used.add(i)
        break
      }
    }
  if (col.club == null || col.carry == null) return { shots: [], source: 'Unknown', skipped: 0, problem: "Couldn't find Club and Carry columns in this file." }
  const unitOf = (i: number | undefined) => (i == null ? '' : `${header[i]} ${unitRow?.[i] ?? ''}`.toLowerCase())
  const metres = (i: number | undefined) => /\(m\)|\[m\]|\bmeters?\b|\bmetres?\b|\bm\)/.test(unitOf(i))
  const yds = (i: number | undefined, v: number | undefined) => (v == null ? undefined : metres(i) ? v * 1.0936 : v)
  const h = header.join(' ').toLowerCase()
  const source = /carry deviation distance/.test(h)
    ? 'Garmin'
    : /side carry|club type/.test(h) && /spin rate|spin axis/.test(h)
      ? 'Rapsodo'
      : /face to path|smash factor/.test(h) || /trackman/i.test(text.slice(0, 400))
        ? 'TrackMan'
        : 'Launch monitor'
  const shots: SimShot[] = []
  let skipped = 0
  for (const r of rows.slice(hi + (unitRow ? 2 : 1))) {
    const get = (f: Field) => (col[f] == null ? undefined : num(r[col[f]!], decimalComma))
    const clubRaw = r[col.club]
    const carry = yds(col.carry, get('carry'))
    if (!clubRaw || carry == null || carry <= 0 || /putt/i.test(clubRaw) || /average|mean|std|dev/i.test(clubRaw)) {
      skipped++
      continue
    }
    const club = clubKey(clubRaw)
    if (!club) {
      skipped++
      continue
    }
    const s: SimShot = { club, carry: round1(carry) }
    const total = yds(col.total, get('total'))
    const side = yds(col.side, get('side'))
    if (total != null) s.total = round1(total)
    if (side != null) s.side = round1(side)
    for (const f of ['ballSpeed', 'clubSpeed', 'launch', 'spin', 'path', 'face'] as const) {
      const v = get(f)
      if (v != null) s[f] = v
    }
    shots.push(s)
  }
  return { shots, source, skipped, problem: shots.length ? undefined : 'No shots with a club and carry distance were found.' }
}

const round1 = (x: number) => Math.round(x * 10) / 10

// ---------- Clubs ----------

/** Turns "7 Iron", "7i", "Iron7", "I7", "Dr", "3W", "4 Hybrid", "PW", "56°" into one key per club. */
export function clubKey(raw: string): string | null {
  const s = raw.toLowerCase().replace(/[^a-z0-9°]/g, '')
  if (!s) return null
  if (/^(dr|drv|driver|d|1w|1wood)$/.test(s) || s.includes('driver')) return 'DR'
  let m = /^(\d)(w|wd|wood)$/.exec(s) ?? /^(?:w|wood)(\d)$/.exec(s)
  if (m) return `${m[1]}W`
  m = /^(\d)(h|hy|hyb|hybrid|r|rescue)$/.exec(s) ?? /^(?:h|hy|hybrid|rescue)(\d)$/.exec(s)
  if (m) return `${m[1]}H`
  m = /^(\d)(i|ir|iron)$/.exec(s) ?? /^(?:i|iron)(\d)$/.exec(s)
  if (m) return `${m[1]}i`
  if (/^(pw|p|pitchingwedge|pitching|wp|pwedge)$/.test(s)) return 'PW'
  if (/^(gw|aw|uw|gapwedge|approachwedge|gap|approach|g|a)$/.test(s)) return 'GW'
  if (/^(sw|sandwedge|sand|s)$/.test(s)) return 'SW'
  if (/^(lw|lobwedge|lob|l)$/.test(s)) return 'LW'
  m = /(\d{2})°?/.exec(s)
  if (m && Number(m[1]) >= 44 && Number(m[1]) <= 64) return `${m[1]}°`
  return null
}

export function clubLabel(k: string): string {
  if (k === 'DR') return 'Driver'
  const m = /^(\d)([WHi])$/.exec(k)
  if (m) return `${m[1]} ${m[2] === 'W' ? 'wood' : m[2] === 'H' ? 'hybrid' : 'iron'}`
  return { PW: 'Pitching wedge', GW: 'Gap wedge', SW: 'Sand wedge', LW: 'Lob wedge' }[k] ?? `${k} wedge`
}

export function clubOrder(k: string): number {
  if (k === 'DR') return 0
  const m = /^(\d)([WHi])$/.exec(k)
  if (m) return { W: 10, H: 20, i: 30 }[m[2] as 'W' | 'H' | 'i'] + Number(m[1])
  const fixed: Record<string, number> = { PW: 42.6, GW: 43, SW: 43.6, LW: 44 }
  return fixed[k] ?? 38 + Number(k.replace('°', '')) / 10
}

/** Short name for charts: Driver, 3 wood, 4 hybrid, 7 iron, PW, 52°. */
export function clubShort(k: string): string {
  return k === 'DR' || /^\d[WHi]$/.test(k) ? clubLabel(k) : k
}

export type ClubKind = 'driver' | 'wood' | 'hybrid' | 'iron' | 'wedge'
export function clubKind(k: string): ClubKind {
  if (k === 'DR') return 'driver'
  if (k.endsWith('W')) return 'wood'
  if (k.endsWith('H')) return 'hybrid'
  if (k.endsWith('i')) return 'iron'
  return 'wedge'
}

// ---------- Summaries ----------

export interface ClubSummary {
  club: string
  shots: number
  /** Typical carry: the median, after leaving out mishits. */
  carry: number
  total: number | null
  /** Carry of most shots: 20th to 80th percentile. */
  carryLow: number
  carryHigh: number
  /** Left and right, 20th to 80th percentile. Negative is left. */
  sideLow: number | null
  sideHigh: number | null
  /** Typical miss direction (median side). */
  sideBias: number | null
  smash: number | null
  launch: number | null
  spin: number | null
  /** Face minus path in degrees. Positive curves right for a right-hander. */
  faceToPath: number | null
  mishits: number
}

const median = (xs: number[]) => quantile(xs, 0.5)
function quantile(xs: number[], q: number): number {
  const a = [...xs].sort((x, y) => x - y)
  const p = (a.length - 1) * q
  const lo = Math.floor(p)
  return a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * (p - lo)
}
const defined = (xs: (number | undefined)[]) => xs.filter((x): x is number => x != null && Number.isFinite(x))

export function summariseClubs(shots: SimShot[], minShots = 3): ClubSummary[] {
  const by = new Map<string, SimShot[]>()
  for (const s of shots) by.set(s.club, [...(by.get(s.club) ?? []), s])
  const out: ClubSummary[] = []
  for (const [club, all] of by) {
    if (all.length < minShots) continue
    // Thin and topped shots would drag the averages down, so leave out anything far short of the typical carry.
    const mid = median(all.map((s) => s.carry))
    const good = all.filter((s) => s.carry >= mid * 0.75)
    const sides = defined(good.map((s) => s.side))
    const smash = defined(good.map((s) => (s.ballSpeed && s.clubSpeed ? s.ballSpeed / s.clubSpeed : undefined)))
    const f2p = defined(good.map((s) => (s.face != null && s.path != null ? s.face - s.path : undefined)))
    const totals = defined(good.map((s) => s.total))
    const r = (x: number) => Math.round(x)
    out.push({
      club,
      shots: good.length,
      carry: r(median(good.map((s) => s.carry))),
      total: totals.length ? r(median(totals)) : null,
      carryLow: r(quantile(good.map((s) => s.carry), 0.2)),
      carryHigh: r(quantile(good.map((s) => s.carry), 0.8)),
      sideLow: sides.length >= 3 ? r(quantile(sides, 0.2)) : null,
      sideHigh: sides.length >= 3 ? r(quantile(sides, 0.8)) : null,
      sideBias: sides.length >= 3 ? r(median(sides)) : null,
      smash: smash.length >= 3 ? Math.round(median(smash) * 100) / 100 : null,
      launch: defined(good.map((s) => s.launch)).length >= 3 ? round1(median(defined(good.map((s) => s.launch)))) : null,
      spin: defined(good.map((s) => s.spin)).length >= 3 ? r(median(defined(good.map((s) => s.spin)))) : null,
      faceToPath: f2p.length >= 3 ? round1(median(f2p)) : null,
      mishits: all.length - good.length,
    })
  }
  return out.sort((a, b) => clubOrder(a.club) - clubOrder(b.club))
}

export interface Gap {
  from: string
  to: string
  yards: number
  kind: 'overlap' | 'wide'
}

/** Clubs next to each other in the bag that carry nearly the same, or leave a big hole. */
export function gapping(clubs: ClubSummary[]): Gap[] {
  const out: Gap[] = []
  const list = clubs.filter((c) => c.club !== 'DR')
  for (let i = 0; i + 1 < list.length; i++) {
    const a = list[i]
    const b = list[i + 1]
    const yards = a.carry - b.carry
    if (yards < 6) out.push({ from: a.club, to: b.club, yards, kind: 'overlap' })
    else if (yards > 22 && clubKind(b.club) !== 'wood') out.push({ from: a.club, to: b.club, yards, kind: 'wide' })
  }
  return out
}

/** The club whose typical carry is closest to a distance. */
export function clubFor(clubs: ClubSummary[], yards: number): ClubSummary | null {
  const c = clubs.filter((x) => x.club !== 'DR')
  if (!c.length) return null
  return c.reduce((best, x) => (Math.abs(x.carry - yards) < Math.abs(best.carry - yards) ? x : best))
}

// ---------- Drills ----------

export interface Drill {
  area: 'long' | 'approach'
  title: string
  /** What in the data led to this drill. */
  why: string
  /** How to do it. */
  how: string[]
  /** Higher shows first. */
  weight: number
}

const BAND_MID: Record<ApproachBand, number> = { u100: 90, u50: 40, '50-75': 62, '75-100': 87, '100-125': 112, '125-150': 137, '150-175': 162, '175-200': 187, '200+': 210 }
const yd = (n: number) => `${Math.abs(n)} yd${Math.abs(n) === 1 ? '' : 's'}`
const lr = (n: number) => (n < 0 ? `${yd(n)} left` : `${yd(n)} right`)

/**
 * Drills for the long game and approach play, from simulator numbers and, where there are some, on-course stats.
 * Assumes a right-handed golfer for curve direction words.
 */
export function simDrills(clubs: ClubSummary[], s: Summary | null): Drill[] {
  const out: Drill[] = []
  const long = clubs.filter((c) => c.club === 'DR' || clubKind(c.club) === 'wood')
  const irons = clubs.filter((c) => clubKind(c.club) === 'iron' || clubKind(c.club) === 'hybrid')
  const wedges = clubs.filter((c) => clubKind(c.club) === 'wedge')
  const dr = clubs.find((c) => c.club === 'DR')
  const course = s && s.rounds > 0 ? s : null

  // ----- Long game -----
  const lead = dr ?? long[0]
  if (lead) {
    const name = clubLabel(lead.club).toLowerCase()
    const onCourseRight = course && course.missRight != null && course.missLeft != null && course.missRight >= 2 * course.missLeft && course.missRight >= 0.15
    const onCourseLeft = course && course.missRight != null && course.missLeft != null && course.missLeft >= 2 * course.missRight && course.missLeft >= 0.15
    const curve = lead.faceToPath
    if ((curve != null && curve >= 3) || (lead.sideBias != null && lead.sideBias >= 10)) {
      out.push({
        area: 'long',
        title: 'Straighten the slice: gate drill',
        why: `With the ${name} your typical shot finishes ${lr(lead.sideBias ?? 0)}${curve != null ? `, with the face ${curve.toFixed(1)}° open to the path` : ''}.${onCourseRight ? ' That matches your tee shots on the course, which miss right most.' : ''}`,
        how: [
          'Put a headcover just outside the ball and a little behind it, and another just inside and a little in front.',
          'Swing through the gap without touching either. That brings the path from the inside.',
          'Feel the back of your lead hand turn down through impact to close the face.',
          `Hit 10 and aim to get your face-to-path under 2°${curve != null ? ` (it's ${curve.toFixed(1)}° now)` : ''}.`,
        ],
        weight: 9 + (onCourseRight ? 3 : 0),
      })
    } else if ((curve != null && curve <= -3) || (lead.sideBias != null && lead.sideBias <= -10)) {
      out.push({
        area: 'long',
        title: 'Tame the hook: hold-off drill',
        why: `With the ${name} your typical shot finishes ${lr(lead.sideBias ?? 0)}${curve != null ? `, with the face ${Math.abs(curve).toFixed(1)}° closed to the path` : ''}.${onCourseLeft ? ' That matches your tee shots on the course, which miss left most.' : ''}`,
        how: [
          'Set an alignment stick on the ground pointing just left of the target, along your feet.',
          'Make swings where the club exits low and left after impact, keeping the clubface pointing at the sky for longer.',
          'Hold your finish with your chest facing the target.',
          'Hit 10 and aim to get your face-to-path within 2° of zero.',
        ],
        weight: 9 + (onCourseLeft ? 3 : 0),
      })
    }
    if (lead.sideLow != null && lead.sideHigh != null && lead.sideHigh - lead.sideLow >= 40) {
      const width = lead.sideHigh - lead.sideLow
      const safer = long.find((c) => c !== lead && c.sideLow != null && c.sideHigh != null && c.sideHigh - c.sideLow <= width - 12)
      out.push({
        area: 'long',
        title: 'Fairway challenge',
        why: `Most of your ${name} shots land in a ${width} yd wide strip, from ${lr(lead.sideLow)} to ${lr(lead.sideHigh)}. A typical fairway is about 30 yds wide.${course?.fairways != null ? ` You hit ${Math.round(course.fairways * 100)}% of fairways on the course.` : ''}`,
        how: [
          'On the simulator, set a fairway 30 yds wide, or pick two targets 30 yds apart on the range.',
          'Hit 10 drives with your full routine, changing target every shot as you would on the course.',
          'Count how many finish between the lines. Beat that number next session.',
          ...(safer ? [`Your ${clubLabel(safer.club).toLowerCase()} spreads only ${safer.sideHigh! - safer.sideLow!} yds. Consider it on tight holes.`] : []),
        ],
        weight: 7 + (course?.fairways != null && course.fairways < 0.45 ? 3 : 0),
      })
    }
    if (lead === dr && dr.smash != null && dr.smash < 1.42) {
      out.push({
        area: 'long',
        title: 'Find the middle of the driver',
        why: `Your driver smash factor is ${dr.smash.toFixed(2)}. Strikes from the centre get about 1.45 to 1.50, which is roughly 10 to 15 yds more carry at the same swing speed.`,
        how: [
          'Spray foot powder or dry shampoo on the face so each strike leaves a mark.',
          'Hit 5 shots and look at the marks. Toe strikes mean stand a touch closer; heel strikes, a touch further away.',
          'Tee height matters too: if marks are low on the face, tee it higher.',
          'Hit 10 more at 80% speed and only speed up once the marks are in the middle.',
        ],
        weight: 6,
      })
    }
    if (lead === dr && dr.launch != null && dr.spin != null && dr.launch < 10 && dr.spin > 3000) {
      out.push({
        area: 'long',
        title: 'Launch it higher with less spin',
        why: `Your driver launches at ${dr.launch}° with ${dr.spin} rpm of spin. Most golfers carry it further at 12° to 15° and 2,200 to 2,700 rpm.`,
        how: [
          'Tee the ball so half of it sits above the top of the driver.',
          'Move the ball forward to inside your lead heel, and tilt your spine slightly away from the target.',
          'Hit 10 and check the launch angle goes up and the spin comes down.',
        ],
        weight: 5,
      })
    }
  }

  // ----- Approach -----
  const approach = [...irons, ...wedges]
  if (course && approach.length) {
    const bands = course.approachByBand.filter((b) => b.shots >= 3 && b.topMiss && (b.topMiss === 'short' || b.topMiss === 'long') && b.topMissShare >= 0.4)
    const worst = bands.sort((a, b) => a.greens / a.shots - b.greens / b.shots)[0]
    const overall = (['short', 'long'] as const).find((k) => {
      const missed = Object.values(course.approachMiss).reduce((a, b) => a + b, 0)
      return missed >= 4 && course.approachMiss[k] / missed >= 0.4
    })
    const dir = worst?.topMiss ?? overall
    if (worst && BAND_MID[worst.band] < 100) {
      // Inside 100 yards it's about swing length, not picking another club.
      const target = BAND_MID[worst.band]
      out.push({
        area: 'approach',
        title: 'Own your wedge distances: clock drill',
        why: `On the course you mostly miss ${dir} from ${approachBandLabel(worst.band)}, hitting ${worst.greens} of ${worst.shots} greens.`,
        how: [
          'Take one wedge and make three swings: hands to hip height, to chest height, then full.',
          'Hit 5 balls with each and write down how far they carry.',
          `Pick a target ${target} yds away and choose the swing that carries closest to it. Hit 10.`,
          'Score a point for each ball that carries within 5 yds. Get to 6 out of 10, then repeat with your other wedges.',
        ],
        weight: 12,
      })
    } else if (dir === 'short' || dir === 'long') {
      const target = worst ? BAND_MID[worst.band] : 150
      const c = clubFor(clubs, target)
      const where = worst ? `from ${approachBandLabel(worst.band)}` : 'on approach shots'
      out.push({
        area: 'approach',
        title: dir === 'short' ? 'Club by carry, not total: carry ladder' : 'Stop flying the green: carry ladder',
        why: `On the course you mostly miss ${dir} ${where}.${c ? ` Your ${clubLabel(c.club).toLowerCase()} carries ${c.carry} yds, with most shots between ${c.carryLow} and ${c.carryHigh}.` : ''}${dir === 'short' ? ' Pick the club whose carry reaches the middle of the green, not the one that would roll there.' : ''}`,
        how: [
          `Set three targets ${Math.max(target - 10, 60)}, ${target} and ${target + 10} yds away.`,
          'Hit one ball to each with the club that carries closest, then repeat, changing target every shot.',
          'Score a point when the ball carries within 5 yds of the number.',
          'Write down your carry for each club and take the card on the course.',
        ],
        weight: 10 + (worst ? 2 : 0),
      })
    }
    const lrBand = course.approachByBand.filter((b) => b.shots >= 3 && (b.topMiss === 'left' || b.topMiss === 'right') && b.topMissShare >= 0.5)[0]
    const ironBias = irons.length ? median(defined(irons.map((c) => c.sideBias ?? undefined))) : NaN
    if (lrBand || Math.abs(ironBias) >= 6) {
      const side = lrBand?.topMiss ?? (ironBias > 0 ? 'right' : 'left')
      out.push({
        area: 'approach',
        title: 'Start-line drill',
        why: `${lrBand ? `On the course you mostly miss ${side} from ${approachBandLabel(lrBand.band)}.` : ''}${Number.isFinite(ironBias) && Math.abs(ironBias) >= 3 ? ` On the simulator your irons finish ${lr(Math.round(ironBias))} on average.` : ''}`.trim(),
        how: [
          'Push an alignment stick into the ground about 3 yds in front of you, a little to the side of your target line.',
          'Hit 7 irons that start on the correct side of the stick and finish at the target.',
          'Count how many of 10 do both. Get to 7 before moving to a longer club.',
        ],
        weight: 7 + (lrBand ? 2 : 0),
      })
    }
  }
  const loose = approach
    .filter((c) => c.shots >= 5 && (c.carryHigh - c.carryLow) / c.carry > (clubKind(c.club) === 'wedge' ? 0.1 : 0.08))
    .sort((a, b) => (b.carryHigh - b.carryLow) / b.carry - (a.carryHigh - a.carryLow) / a.carry)[0]
  if (loose) {
    const wedge = clubKind(loose.club) === 'wedge'
    out.push({
      area: 'approach',
      title: wedge ? 'Wedge clock drill' : 'Distance control: same club, same carry',
      why: `Your ${clubLabel(loose.club).toLowerCase()} carries anywhere from ${loose.carryLow} to ${loose.carryHigh} yds, a ${loose.carryHigh - loose.carryLow} yd spread. Tighter carry means more greens hit.`,
      how: wedge
        ? [
            'Hit 5 balls with your lead arm swinging back to 9 o’clock, 5 to 10 o’clock and 5 with a full swing.',
            'Write down the average carry of each. That gives you three set distances per wedge.',
            'Next session, call a distance and hit the matching swing.',
          ]
        : [
            'Hit 10 balls at 80% effort with the same club, all to one target.',
            'Keep the same tempo and finish every time. Count how many carry within 5 yds of your average.',
            'Only add speed once 7 of 10 are inside that window.',
          ],
      weight: 6,
    })
  }
  const gaps = gapping(clubs)
  const overlap = gaps.find((g) => g.kind === 'overlap')
  const wide = gaps.find((g) => g.kind === 'wide')
  if (overlap || wide) {
    out.push({
      area: 'approach',
      title: 'Check your gapping',
      why: [
        overlap ? `Your ${clubLabel(overlap.from).toLowerCase()} and ${clubLabel(overlap.to).toLowerCase()} carry within ${yd(overlap.yards)} of each other.` : '',
        wide ? `There's a ${wide.yards} yd gap between your ${clubLabel(wide.from).toLowerCase()} and ${clubLabel(wide.to).toLowerCase()}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      how: [
        'Hit 10 shots with each of the clubs involved and compare the carries.',
        ...(overlap ? ['If two clubs still carry the same, it may be a strike problem with the longer one. Check its smash factor.'] : []),
        ...(wide ? ['For the distance in between, practise a three-quarter swing with the shorter club, or ask a club fitter about filling the gap.'] : []),
      ],
      weight: 4,
    })
  }
  return out.sort((a, b) => b.weight - a.weight)
}
