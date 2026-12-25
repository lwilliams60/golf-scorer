import { useState } from 'react'
import { clubLabel, clubShort, type ClubSummary } from '../engine/sim'

const PINE = '#17352A'
const W = 326
const CX = 128
const LABEL_GAP = 17

/** Spreads the club names out so close yardages don't print on top of each other. */
function spaced(ys: number[], top: number, bottom: number) {
  const out = [...ys]
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + LABEL_GAP)
  const over = out.length ? out[out.length - 1] - bottom : 0
  if (over > 0) {
    out[out.length - 1] = bottom
    for (let i = out.length - 2; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - LABEL_GAP)
  }
  return out.map((y) => Math.max(y, top))
}

/** Every club on a range: how far it carries, how far left or right it finishes and how much both vary. */
export function BagChart({ clubs }: { clubs: ClubSummary[] }) {
  const byCarry = [...clubs].sort((a, b) => b.carry - a.carry)
  const [picked, setPicked] = useState(byCarry[0].club)
  const club = byCarry.find((c) => c.club === picked) ?? byCarry[0]
  const hi = Math.max(...clubs.map((c) => c.carryHigh)) + 8
  const lo = Math.max(0, Math.min(...clubs.map((c) => c.carryLow)) - 12)
  const H = Math.max(230, clubs.length * LABEL_GAP + 40, Math.min(330, (hi - lo) * 1.7))
  const y = (d: number) => 16 + ((hi - d) / (hi - lo || 1)) * (H - 32)
  // One scale for left and right, wide enough for the wildest club.
  const widest = Math.max(20, ...clubs.map((c) => Math.max(Math.abs(c.sideLow ?? 0), Math.abs(c.sideHigh ?? 0))))
  const x = (side: number) => CX + (side / widest) * 78
  const every = hi - lo > 130 ? 50 : 25
  const lines = Array.from({ length: Math.floor(hi / every) + 1 }, (_, i) => i * every).filter((d) => d > lo + 4 && d < hi - 2)
  const labels = spaced(
    byCarry.map((c) => y(c.carry)),
    14,
    H - 12,
  )
  const hasSide = clubs.some((c) => c.sideBias != null)
  const width = club.sideLow != null && club.sideHigh != null ? Math.round(club.sideHigh - club.sideLow) : null
  const facts: [string, string][] = [[String(club.carry), 'yards carry']]
  if (club.sideBias != null) facts.push([String(Math.abs(Math.round(club.sideBias))), club.sideBias > 0.5 ? 'yards right' : club.sideBias < -0.5 ? 'yards left' : 'on target'])
  if (width) facts.push([String(width), 'yards wide'])
  if (club.smash != null) facts.push([club.smash.toFixed(2), 'smash'])
  if (club.faceToPath != null && facts.length < 4) facts.push([`${Math.abs(club.faceToPath).toFixed(1)}°`, club.faceToPath >= 0 ? 'face open' : 'face closed'])
  return (
    <section className="card">
      <div className="sechead" style={{ marginBottom: 12 }}>
        <h2 className="ct">My bag</h2>
        <span className="muted small">typical carry, yards</span>
      </div>
      <div className="panel">
        <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Typical carry and spread for each club">
          <rect width={W} height={H} fill="#CFDECB" />
          <path
            d={`M${CX - 46} ${H}C${CX - 54} ${H * 0.65} ${CX - 44} ${H * 0.3} ${CX - 36} 0H${CX + 36}C${CX + 44} ${H * 0.3} ${CX + 54} ${H * 0.65} ${CX + 46} ${H}Z`}
            fill="#B4CFAE"
          />
          {lines.map((d) => (
            <g key={d}>
              <path d={`M10 ${y(d)}H${W - 128}`} stroke={PINE} strokeOpacity={0.3} strokeDasharray="2 5" />
              <text x={10} y={y(d) - 5} fontSize={12} fill={PINE}>
                {d}
              </text>
            </g>
          ))}
          {hasSide && <path d={`M${CX} ${H}V6`} stroke="#fff" strokeWidth={1.5} strokeDasharray="5 6" />}
          {byCarry.map((c, i) => {
            const on = c.club === club.club
            const rx = c.sideLow != null && c.sideHigh != null ? Math.max(8, ((c.sideHigh - c.sideLow) / widest) * 39) : 8
            const ry = Math.max(6, (y(c.carryLow) - y(c.carryHigh)) / 2)
            const mid = c.sideLow != null && c.sideHigh != null ? (c.sideLow + c.sideHigh) / 2 : 0
            return (
              <g
                key={c.club}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`${clubLabel(c.club)}, ${c.carry} yards`}
                style={{ cursor: 'pointer' }}
                onClick={() => setPicked(c.club)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return
                  e.preventDefault()
                  setPicked(c.club)
                }}
              >
                <ellipse cx={x(mid)} cy={(y(c.carryLow) + y(c.carryHigh)) / 2} rx={rx} ry={ry} fill={on ? '#C9822B' : '#3E7A4E'} fillOpacity={on ? 0.55 : 0.4} />
                <circle cx={x(c.sideBias ?? 0)} cy={y(c.carry)} r={4.5} fill={on ? '#B86E1B' : PINE} />
                <rect x={W - 118} y={labels[i] - LABEL_GAP / 2} width={114} height={LABEL_GAP} rx={6} fill={on ? '#fff' : 'transparent'} />
                <text x={W - 44} y={labels[i] + 4.5} textAnchor="end" fontSize={13} fontWeight={on ? 600 : 400} fill={PINE}>
                  {clubShort(c.club)}
                </text>
                <text x={W - 10} y={labels[i] + 4.5} textAnchor="end" fontSize={13} fontWeight={600} fill={PINE}>
                  {c.carry}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="clubhead">
        <h3>{clubLabel(club.club)}</h3>
        <select aria-label="Club" value={club.club} onChange={(e) => setPicked(e.target.value)}>
          {byCarry.map((c) => (
            <option key={c.club} value={c.club}>
              {clubLabel(c.club)}
            </option>
          ))}
        </select>
      </div>
      <div className="clubnums">
        {facts.slice(0, 4).map(([v, l]) => (
          <span key={l}>
            <b>{v}</b>
            {l}
          </span>
        ))}
      </div>
      <p className="muted small" style={{ margin: '12px 0 0' }}>
        Most shots carry {club.carryLow} to {club.carryHigh} yards. Mishits are left out.
      </p>
    </section>
  )
}
