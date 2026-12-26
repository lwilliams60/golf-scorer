import type { MatchLine } from '../engine/tournament'

/** Cup matches, one a row: first side on the left, second on the right, and where the match stands in the colour of whoever leads. */
export function MatchRows({ lines, name, me }: { lines: MatchLine[]; name: (id: string) => string; me: string }) {
  return (
    <ul className="matches">
      {lines.map((l, k) => {
        const side = (ids: string[], cls: string) => (
          <span className={cls}>
            {ids.map((id) => (
              <span key={id} className={id === me ? 'mine' : ''}>
                {name(id)}
              </span>
            ))}
          </span>
        )
        const lead = l.up > 0 ? 'a' : l.up < 0 ? 'b' : ''
        return (
          <li key={k}>
            {side(l.match.a, `ma ${l.finished && l.up < 0 ? 'lost' : ''}`)}
            <span className={`mbadge ${lead}`}>{l.badge}</span>
            {side(l.match.b, `mb ${l.finished && l.up > 0 ? 'lost' : ''}`)}
          </li>
        )
      })}
    </ul>
  )
}
