import type { Summary } from '../engine/stats'
import { APPROACH_BANDS, PUTT_BANDS } from '../engine/stats'
import type { StatsView, Tip } from '../engine/statsView'

const PINE = '#17352A'
const AMBER = '#B86E1B'
const SAND = '#EFE3C4'
const BUNKER = '#7A6532'
const RED = '#A83A2A'
const ROUGH = '#CFDECB'
const SERIF = { fontFamily: 'var(--display)' }
/** Dot colours, shared with the legends under each graphic. */
export const DOT = { good: PINE, miss: AMBER, bunker: BUNKER, penalty: RED }
const pc = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '–')

/** A repeatable 0..1 value, so the dots don't jump about on every render. */
function jitter(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

type Spot = [x: number, y: number]

/** Up to `max` repeatable spots, kept apart from each other while there is room. */
function scatter(n: number, seed: number, place: (a: number, b: number) => Spot, max = 60): Spot[] {
  const out: Spot[] = []
  let k = 0
  for (let i = 0; i < Math.min(n, max); i++) {
    let best: Spot = [0, 0]
    let bestGap = -1
    for (let t = 0; t < 14; t++, k++) {
      const p = place(jitter(seed + k * 2), jitter(seed + k * 2 + 1))
      const gap = Math.min(...out.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1])), 99)
      if (gap > bestGap) [best, bestGap] = [p, gap]
      if (gap > 10) break
    }
    out.push(best)
  }
  return out
}

function Dots({ spots, color }: { spots: Spot[]; color: string }) {
  return (
    <>
      {spots.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={4.3} fill={color} stroke="#fff" strokeWidth={1.2} />
      ))}
    </>
  )
}

function Figure({ x, y, value, label, anchor = 'middle', size = 24 }: { x: number; y: number; value: string; label: string; anchor?: 'start' | 'middle' | 'end'; size?: number }) {
  return (
    <g textAnchor={anchor} fill={PINE}>
      <text x={x} y={y} fontSize={size} style={SERIF}>
        {value}
      </text>
      <text x={x} y={y + 16} fontSize={12.5}>
        {label}
      </text>
    </g>
  )
}

export function TipBox({ tip }: { tip: Tip | null }) {
  if (!tip) return null
  return (
    <div className="tip">
      <b>{tip.title.replace(/\.$/, '')}</b>
      <span>{tip.body}</span>
    </div>
  )
}

/** Top-down fairway with one dot per drive in the zone it finished. */
export function FairwayGraphic({ v }: { v: StatsView }) {
  const t = v.tee
  const H = t.bunker || t.penalty ? 316 : 276
  const fw = `M116 ${H}C106 210 116 110 126 0H200C210 110 220 210 210 ${H}Z`
  const zone =
    (x0: number, x1: number) =>
    (a: number, b: number): Spot => [x0 + a * (x1 - x0), 72 + b * 138]
  return (
    <div className="panel">
      <svg
        viewBox={`0 0 326 ${H}`}
        role="img"
        aria-label={`Fairways ${pc(t.fairway, t.total)}, left ${pc(t.left, t.total)}, right ${pc(t.right, t.total)}, bunker ${pc(t.bunker, t.total)}, penalty ${pc(t.penalty, t.total)}`}
      >
        <defs>
          <clipPath id="fwclip">
            <path d={fw} />
          </clipPath>
        </defs>
        <rect width="326" height={H} fill={ROUGH} />
        <path d={fw} fill="#8DB585" />
        <g clipPath="url(#fwclip)">
          {Array.from({ length: 5 }, (_, i) => (
            <rect key={i} x={100} y={i * 64 + 8} width={126} height={32} fill="#9BC092" />
          ))}
        </g>
        <path d={`M163 ${H - 14}V${H - 52}`} stroke={PINE} strokeWidth={1.5} strokeDasharray="3 5" />
        <circle cx={163} cy={H - 14} r={5} fill="#fff" stroke={PINE} strokeWidth={1.5} />
        <Dots spots={scatter(t.left, 11, zone(16, 104))} color={AMBER} />
        <Dots spots={scatter(t.fairway, 101, zone(130, 196))} color={PINE} />
        <Dots spots={scatter(t.right, 211, zone(222, 310))} color={AMBER} />
        <Figure x={60} y={34} value={pc(t.left, t.total)} label="Left" />
        <Figure x={163} y={34} value={pc(t.fairway, t.total)} label="Fairway" />
        <Figure x={266} y={34} value={pc(t.right, t.total)} label="Right" />
        {t.bunker > 0 && (
          <g>
            <path d="M16 262C28 246 80 244 96 256C112 270 96 286 58 287C22 288 6 276 16 262Z" fill={SAND} />
            <Dots spots={scatter(t.bunker, 600, (a, b) => [26 + a * 62, 258 + b * 18], 20)} color={BUNKER} />
            <text x={58} y={304} textAnchor="middle" fontSize={12.5} fill={PINE}>
              {t.bunker} in bunkers
            </text>
          </g>
        )}
        {t.penalty > 0 && (
          <g>
            <Dots spots={scatter(t.penalty, 311, (a, b) => [232 + a * 74, 258 + b * 18], 20)} color={RED} />
            <text x={269} y={304} textAnchor="middle" fontSize={12.5} fill={PINE}>
              {t.penalty} {t.penalty === 1 ? 'penalty' : 'penalties'}
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}

/** Green from above with a dot for every approach: on the green, or where it missed. */
export function GreenGraphic({ v }: { v: StatsView }) {
  const a = v.approach
  const cx = 163
  const cy = 122
  const ring =
    (a0: number, a1: number) =>
    (p: number, q: number): Spot => {
      const t = ((a0 + p * (a1 - a0)) * Math.PI) / 180
      const k = 0.83 + q * 0.17
      return [cx + 100 * k * Math.cos(t), cy + 90 * k * Math.sin(t)]
    }
  const onGreen = (p: number, q: number): Spot => {
    const r = Math.sqrt(q)
    return [cx + 56 * r * Math.cos(p * 2 * Math.PI), cy + 4 + 45 * r * Math.sin(p * 2 * Math.PI)]
  }
  return (
    <div className="panel">
      <svg
        viewBox="0 0 326 244"
        role="img"
        aria-label={`${a.total} approaches: ${pc(a.green, a.total)} on the green, ${pc(a.short, a.total)} short, ${pc(a.long, a.total)} long, ${pc(a.left, a.total)} left, ${pc(a.right, a.total)} right, ${pc(a.bunker, a.total)} in a bunker`}
      >
        <rect width="326" height="244" fill={ROUGH} />
        <ellipse cx={cx} cy={cy} rx={108} ry={98} fill="#B4CFAE" />
        <path d={`M${cx - 68} ${cy + 6}c-4-42 36-64 74-60s68 30 64 64-36 56-74 52-60-18-64-56z`} fill="#7FAE78" />
        <Dots spots={scatter(a.green, 7, onGreen)} color={PINE} />
        <Dots spots={scatter(a.short, 41, ring(55, 125))} color={AMBER} />
        <Dots spots={scatter(a.long, 83, ring(238, 302))} color={AMBER} />
        <Dots spots={scatter(a.left, 127, ring(150, 212))} color={AMBER} />
        <Dots spots={scatter(a.right, 163, ring(-32, 30))} color={AMBER} />
        {a.bunker > 0 && (
          <g>
            <path d="M262 182c14-12 42-10 48 4s-10 24-28 23-32-15-20-27z" fill={SAND} />
            <Dots spots={scatter(a.bunker, 400, (p, q) => [268 + p * 34, 184 + q * 16], 14)} color={BUNKER} />
          </g>
        )}
        <path d={`M${cx + 4} ${cy + 2}v-30l18 6-18 7`} fill="#F0B65C" stroke={PINE} strokeWidth={1.6} />
        <Figure x={12} y={26} value={pc(a.long, a.total)} label="Long" anchor="start" size={20} />
        <Figure x={12} y={cy} value={pc(a.left, a.total)} label="Left" anchor="start" size={20} />
        <Figure x={314} y={cy} value={pc(a.right, a.total)} label="Right" anchor="end" size={20} />
        <Figure x={12} y={220} value={pc(a.short, a.total)} label="Short" anchor="start" size={20} />
        <Figure x={314} y={26} value={pc(a.bunker, a.total)} label="Bunker" anchor="end" size={20} />
      </svg>
    </div>
  )
}

/** Greens hit from each approach distance, as columns. */
export function DistanceBars({ s, typical }: { s: Summary; typical: number }) {
  const bands = APPROACH_BANDS.map((b) => {
    const x = s.approachByBand.find((y) => y.band === b.id)
    return { label: b.label.replace('Under 50', '<50'), shots: x?.shots ?? 0, rate: x && x.shots ? x.greens / x.shots : null }
  })
  const old = s.approachByBand.find((y) => y.band === 'u100')
  const oldNote = old && old.shots > 0 && (
    <p className="muted small">
      Earlier shots logged as under 100 yards: {old.greens} of {old.shots} found the green.
    </p>
  )
  if (!bands.some((b) => b.shots)) return oldNote || <p className="muted small">Tap a distance when you log an approach and you'll see greens hit from each yardage here.</p>
  return (
    <>
      <div className="dbars">
        {bands.map((b) => (
          <div className="dbar" key={b.label}>
            <span className="dv">{b.rate == null ? '–' : `${Math.round(b.rate * 100)}%`}</span>
            <div className="dtrack">{b.rate != null && <i className={b.rate >= typical ? 'hi' : 'lo'} style={{ height: `${Math.max(4, b.rate * 100)}%` }} />}</div>
            <span className="dl">{b.label}</span>
            <span className="dn">{b.shots ? `${b.shots} shot${b.shots > 1 ? 's' : ''}` : ''}</span>
          </div>
        ))}
      </div>
      {oldNote}
    </>
  )
}

/** A percentage ring with a tick for the typical figure. */
export function Ring({ value, typical, good }: { value: number | null; typical: number; good: boolean | null }) {
  const r = 56
  const c = 2 * Math.PI * r
  const color = good == null ? '#A9C3A8' : good ? 'var(--up-bar)' : 'var(--down)'
  return (
    <svg viewBox="0 0 140 140" className="ring" aria-hidden="true">
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--track)" strokeWidth="14" />
      {value != null && value > 0 && (
        <circle cx="70" cy="70" r={r} fill="none" stroke={color} strokeWidth="14" strokeDasharray={`${value * c} ${c}`} transform="rotate(-90 70 70)" />
      )}
      <line x1="70" y1="4" x2="70" y2="24" transform={`rotate(${typical * 360} 70 70)`} stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
      <text x="70" y="80" textAnchor="middle" fontSize="32" fill="var(--ink)" style={SERIF}>
        {value == null ? '–' : `${Math.round(value * 100)}%`}
      </text>
    </svg>
  )
}

/** Average putts from each first-putt distance, laid out as rings around the hole. */
export function PuttingGraphic({ s }: { s: Summary }) {
  const cx = 163
  const cy = 262
  const rings: [number, string][] = [
    [262, '#BCD4B6'],
    [214, '#A8C7A1'],
    [166, '#94B98D'],
    [118, '#7FAA79'],
    [70, '#8DB585'],
  ]
  // Nearest the hole first, like the bands.
  const at = [48, 96, 144, 192, 240]
  return (
    <div className="panel">
      <svg viewBox="0 0 326 288" role="img" aria-label="Average putts from each first-putt distance">
        <rect width="326" height="288" fill={ROUGH} />
        {rings.map(([r, c]) => (
          <circle key={r} cx={cx} cy={cy} r={r} fill={c} />
        ))}
        {PUTT_BANDS.map((b, i) => {
          const x = s.puttsByBand.find((y) => y.band === b.id)
          return (
            <g key={b.id} fill={PINE}>
              <text x={cx - 8} y={cy - at[i] + 8} textAnchor="end" fontSize={25} style={SERIF}>
                {x?.avgPutts == null ? '–' : x.avgPutts.toFixed(1)}
              </text>
              <text x={cx + 6} y={cy - at[i] + (x?.holes ? 0 : 6)} fontSize={13} fontWeight={500}>
                {b.label}
              </text>
              {x?.holes ? (
                <text x={cx + 6} y={cy - at[i] + 14} fontSize={11}>
                  {x.holes} hole{x.holes === 1 ? '' : 's'}
                </text>
              ) : null}
            </g>
          )
        })}
        <circle cx={cx} cy={cy} r={8} fill={PINE} />
      </svg>
    </div>
  )
}

/** Score to par per full round, oldest to newest, with the typical figure as a dashed line. Up is better. */
export function TrendLine({ trend, typical }: { trend: { toPar: number }[]; typical: number }) {
  if (trend.length < 2) return null
  const pts = trend.slice(-8)
  const vals = [...pts.map((p) => p.toPar), typical]
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const y = (v: number) => 5 + ((v - lo) / (hi - lo || 1)) * 38
  const x = (i: number) => 3 + (i / (pts.length - 1)) * 132
  return (
    <div className="trend">
      <svg viewBox="0 0 140 48" role="img" aria-label={`Score to par over your last ${pts.length} full rounds, up is better`}>
        <line x1={3} y1={y(typical)} x2={135} y2={y(typical)} stroke="#4C6257" strokeOpacity={0.6} strokeDasharray="2 4" />
        <polyline points={pts.map((p, i) => `${x(i)},${y(p.toPar)}`).join(' ')} fill="none" stroke="#3E7A4E" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={135} cy={y(pts[pts.length - 1].toPar)} r={4} fill="#3E7A4E" />
      </svg>
      <span>Last {pts.length} rounds to par</span>
    </div>
  )
}
