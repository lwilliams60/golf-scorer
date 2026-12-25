import type { ReactNode } from 'react'

const C = 160
const INNER = 122
const rad = (deg: number) => (deg * Math.PI) / 180
const at = (r: number, deg: number) => `${(C + r * Math.cos(rad(deg))).toFixed(1)} ${(C + r * Math.sin(rad(deg))).toFixed(1)}`

function slice(r0: number, r1: number, a0: number, a1: number) {
  const big = a1 - a0 > 180 ? 1 : 0
  return `M${at(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${at(r1, a1)}L${at(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${at(r0, a0)}Z`
}

export interface DialHole {
  n: number
  par: number
  /** null = not played, 0 = picked up. */
  score: number | null
  /** Everyone in the group has a score. */
  done: boolean
}

/** The round as a ring of holes: colour shows the result, a thicker slice is further from par. Tap a hole to open it. */
export function HoleDial({ holes, current, onPick, children }: { holes: DialHole[]; current: number; onPick: (i: number) => void; children: ReactNode }) {
  const step = 360 / holes.length
  return (
    <div className="dial">
      <svg viewBox="0 0 320 320" role="group" aria-label="Holes">
        {holes.map((h, i) => {
          const a0 = -90 + i * step + 1.6
          const a1 = -90 + (i + 1) * step - 1.6
          const d = h.score ? h.score - h.par : null
          const on = i === current
          const color = d == null ? (h.score === 0 ? '#C9822B' : '#DCE4D9') : d < 0 ? '#3E7A4E' : d === 0 ? '#A9C3A8' : '#C9822B'
          const thick = d == null ? (h.score === 0 ? 34 : 16) : d === 0 ? 16 : Math.abs(d) === 1 ? 24 : 34
          const result = h.score == null ? 'not played' : h.score === 0 ? 'picked up' : `${h.score} on a par ${h.par}`
          const mid = rad(-90 + (i + 0.5) * step)
          return (
            <g
              key={i}
              role="button"
              tabIndex={0}
              aria-label={`Hole ${h.n}, ${result}`}
              aria-current={on || undefined}
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onPick(i)
              }}
            >
              <path className="hit" d={slice(82, 159, a0 - 1.6, a1 + 1.6)} fill="transparent" />
              <path d={slice(INNER, INNER + thick, a0, a1)} fill={on && d == null && h.score !== 0 ? '#17352A' : color} />
              {on && <circle cx={C + 104 * Math.cos(mid)} cy={C + 104 * Math.sin(mid)} r={18} fill="#17352A" />}
              <text
                x={C + 104 * Math.cos(mid)}
                y={C + 104 * Math.sin(mid) + 7}
                textAnchor="middle"
                fontSize={20}
                fontWeight={on || h.done ? 600 : 400}
                fill={on ? '#fff' : h.done ? '#17352A' : '#4C6257'}
              >
                {h.n}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="dial-mid">{children}</div>
    </div>
  )
}
