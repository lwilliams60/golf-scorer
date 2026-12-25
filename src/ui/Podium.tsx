import type { GameResult } from '../engine/games'
import type { Clip, Round } from '../engine/types'
import { ClipThumb } from './ClipBits'

const PLACE = ['1st', '2nd', '3rd']
const HEIGHT = [214, 172, 140]
/** Second, first, third, so the leader stands in the middle. */
const ORDER = [1, 0, 2]

/** The first three in the main game, as columns. Everyone below them is listed as rows underneath. */
export function Podium({
  round,
  result,
  me,
  onPlayer,
  onOpen,
}: {
  round: Round
  result: GameResult
  me: string
  onPlayer: (pid: string) => void
  onOpen: (clips: Clip[], id: string) => void
}) {
  const top = ORDER.filter((i) => result.standings[i]).map((i) => ({ i, s: result.standings[i] }))
  // Level players share a place and a height.
  const place = (i: number) => result.standings.findIndex((s) => s.display === result.standings[i].display)
  const clips = top.map(({ s }) => (round.clips ?? []).filter((c) => s.id.split('+').includes(c.player)))
  return (
    <>
      <div className="podium">
        {top.map(({ i, s }) => {
          const at = place(i)
          const inner = (
            <>
              <span className="pod-name">{s.id === me ? 'You' : s.label}</span>
              <span className="pod-col" style={{ height: HEIGHT[at] }}>
                <span className="v" style={s.display.length > 4 ? { fontSize: 26 } : undefined}>
                  {s.display || '–'}
                </span>
                <span>{PLACE[at]}</span>
                {s.detail && <span className="d">{s.detail}</span>}
              </span>
            </>
          )
          const cls = `pod ${s.id.split('+').includes(me) ? 'me' : ''}`
          return round.players.some((p) => p.id === s.id) ? (
            <button key={s.id} className={cls} aria-label={`${PLACE[at]}: ${s.label}, ${s.display}. Open scorecard`} onClick={() => onPlayer(s.id)}>
              {inner}
            </button>
          ) : (
            <div key={s.id} className={cls}>
              {inner}
            </div>
          )
        })}
      </div>
      {clips.some((c) => c.length > 0) && (
        <div className="podwatch">
          {top.map(({ s }, k) =>
            clips[k].length > 0 ? (
              <button
                key={s.id}
                className="cam has"
                aria-label={`Watch ${s.label}, ${clips[k].length} ${clips[k].length === 1 ? 'clip' : 'clips'}`}
                onClick={() => onOpen(clips[k], clips[k][0].id)}
              >
                <ClipThumb code={round.code} clip={clips[k][0]} play={24} />
                {clips[k].length > 1 && <span className="count">{clips[k].length}</span>}
              </button>
            ) : (
              <span key={s.id} />
            ),
          )}
        </div>
      )}
    </>
  )
}
