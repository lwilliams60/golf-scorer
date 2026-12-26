import { useMemo } from 'react'
import type { Clip, Round } from '../engine/types'
import { holePar, indexText, playingHandicap } from '../engine/handicap'
import { stablefordPoints } from '../engine/games'
import { roundResults } from '../engine/settle'
import { clipFacts } from '../engine/scoreName'
import { ClipMark, ClipThumb, ScoreKey, ScoreMark } from './ClipBits'

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** One player's scorecard, opened from the leaderboard. Holes with a photo or video can be tapped to watch. */
export function PlayerCard({ round, pid, onBack, onOpen }: { round: Round; pid: string; onBack: () => void; onOpen: (clips: Clip[], id: string) => void }) {
  const results = useMemo(() => roundResults(round), [round])
  const p = round.players.find((x) => x.id === pid)
  if (!p) return null
  const holes = round.course.holes
  const scores = holes.map((_, i) => round.scores[pid]?.[i] ?? null)
  const pars = holes.map((h) => holePar(h, p))
  const thru = scores.filter((s) => s != null).length
  const stableford = round.games.find((g) => g.type === 'stableford' && g.players.includes(pid))
  const hcpGame = stableford ?? round.games.find((g) => g.type !== 'snake')
  const ph = playingHandicap(round.course, p, hcpGame?.allowance ?? 1, hcpGame?.exact)
  const points = stableford && scores.map((_, i) => stablefordPoints(round, pid, i, stableford.gross ? 0 : ph))
  const total = scores.reduce<number>((s, v) => s + (v ?? 0), 0)
  const toPar = scores.reduce<number>((s, v, i) => (v ? s + v - pars[i] : s), 0)
  const main = results.find((r) => r.standings.some((s) => s.id === pid))
  const at = main?.standings.findIndex((s) => s.id === pid) ?? -1
  const clips = (round.clips ?? []).filter((c) => c.player === pid).sort((a, b) => a.hole - b.hole || a.at - b.at)
  const sum = (xs: (number | null)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((s, v) => s + (v ?? 0), 0) : '–')
  const nines = holes.length === 18 ? [[0, 9, 'Out'] as const, [9, 18, 'In'] as const] : [[0, holes.length, 'Tot'] as const]

  return (
    <main className="pad pcard-screen">
      <button className="link" onClick={onBack}>
        ‹ Back
      </button>
      <h2>{p.name}'s scorecard</h2>
      <p className="muted small">
        Playing handicap {indexText(ph)} · {p.tee} tees · {thru === 0 ? 'not started' : `thru ${thru}`}
      </p>
      <div className="minis">
        {main && at >= 0 && thru > 0 && (
          <div className="mini">
            <span className="v">{ordinal(at + 1)}</span>
            <span className="l">{main.title}</span>
          </div>
        )}
        {points && (
          <div className="mini">
            <span className="v">{sum(points)}</span>
            <span className="l">Points</span>
          </div>
        )}
        <div className="mini">
          <span className="v">{total || '–'}</span>
          <span className="l">Gross{total ? ` (${toPar > 0 ? `+${toPar}` : toPar === 0 ? 'level' : `−${-toPar}`})` : ''}</span>
        </div>
      </div>
      <section className="result">
        {nines.map(([a, b, label]) => (
          <table className="nine" key={label}>
            <tbody>
              <tr>
                <th scope="row">Hole</th>
                {holes.slice(a, b).map((h) => (
                  <th scope="col" key={h.n}>
                    {h.n}
                  </th>
                ))}
                <td className="tot">{label}</td>
              </tr>
              <tr className="muted">
                <th scope="row">Par</th>
                {pars.slice(a, b).map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
                <td className="tot">{sum(pars.slice(a, b))}</td>
              </tr>
              <tr className={`scores ${clips.some((c) => c.hole >= a && c.hole < b) ? 'withclips' : ''}`}>
                <th scope="row">Score</th>
                {scores.slice(a, b).map((v, j) => {
                  const i = a + j
                  const here = clips.filter((c) => c.hole === i)
                  const mark = v == null ? <span className="muted">–</span> : <ScoreMark gross={v} par={pars[i]} />
                  return (
                    <td key={i}>
                      {here.length > 0 ? (
                        <button aria-label={`Hole ${holes[i].n}, ${v ? `scored ${v}` : 'no score'}, watch ${here.length === 1 ? `the ${here[0].kind}` : `${here.length} clips`}`} onClick={() => onOpen(clips, here[0].id)}>
                          {mark}
                          <ClipMark video={here.some((c) => c.kind === 'video')} />
                        </button>
                      ) : (
                        mark
                      )}
                    </td>
                  )
                })}
                <td className="tot">{sum(scores.slice(a, b))}</td>
              </tr>
              {points && (
                <tr>
                  <th scope="row">Points</th>
                  {points.slice(a, b).map((v, i) => (
                    <td key={i}>{v ?? '–'}</td>
                  ))}
                  <td className="tot">{sum(points.slice(a, b))}</td>
                </tr>
              )}
            </tbody>
          </table>
        ))}
        <ScoreKey video={clips.some((c) => c.kind === 'video')} photo={clips.some((c) => c.kind === 'photo')} />
      </section>
      {clips.length > 0 && (
        <>
          <h3 className="cliprow-h">{p.name}'s moments</h3>
          <div className="cliprow">
            {clips.map((c) => {
              const f = clipFacts(round, c)
              return (
                <button key={c.id} onClick={() => onOpen(clips, c.id)}>
                  <ClipThumb code={round.code} clip={c} play={34} />
                  <strong>
                    Hole {f.holeNo}
                    {f.name ? ` · ${f.name}` : ''}
                  </strong>
                  {c.caption && <span className="muted small">{c.caption}</span>}
                </button>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}
