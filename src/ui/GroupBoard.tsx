import { useState } from 'react'
import { indexText } from '../engine/handicap'
import { GROUP, placeSide, sideSize, type Format, type Places, type TPlayer } from '../engine/tournament'

/**
 * Where everyone goes, by hand. Tap a waiting player to put them in the next free place, or tap two places to swap them.
 * In a cup, `format` is set and each side's players only fit that side's places.
 * Partners in `pairs` sit side by side and move as one.
 */
export function GroupBoard({
  players,
  teams,
  format,
  pairs,
  places,
  onChange,
  starts,
  onStart,
  holes,
}: {
  players: TPlayer[]
  teams: string[]
  format?: Format
  pairs: string[][]
  places: Places
  onChange: (p: Places) => void
  /** Hole each group tees off on, or null when they all start on the 1st. */
  starts: number[] | null
  onStart: (group: number, hole: number) => void
  holes: number[]
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const byId = new Map(players.map((p) => [p.id, p]))
  const waiting = players.filter((p) => !places.includes(p.id))
  const fits = (p: TPlayer, i: number) => !format || p.team === placeSide(i, format)
  const pairOf = (id: string | null) => pairs.find((x) => id !== null && x.includes(id))
  /** First of the two places side by side that hold place i. */
  const row = (i: number) => i - (i % 2)
  const pairAt = (i: number) => {
    const pair = pairOf(places[i])
    return pair?.includes(places[row(i)] ?? '') && pair.includes(places[row(i) + 1] ?? '') ? pair : undefined
  }
  /** Partners who are both waiting go in together, so they are offered as one. */
  const waitingPair = (id: string) => {
    const pair = pairOf(id)
    return pair?.every((x) => !places.includes(x)) ? pair : undefined
  }
  const nextFree = (p: TPlayer) => (waitingPair(p.id) ? places.findIndex((x, i) => i % 2 === 0 && x === null && places[i + 1] === null) : places.findIndex((x, i) => x === null && fits(p, i)))
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.name).join(' & ')
  const at = picked !== null ? places[picked] : null
  const pickedPlayer = at ? byId.get(at) : undefined

  function put(p: TPlayer) {
    const i = picked !== null && fits(p, picked) ? picked : nextFree(p)
    if (i < 0) return
    const pair = waitingPair(p.id)
    // One player taking a place from a pair sends both of them back to the waiting list.
    const both = pair ?? pairAt(i)
    onChange(places.map((x, k) => (pair && row(k) === row(i) ? pair[k % 2] : k === i ? p.id : both && row(k) === row(i) ? null : x)))
    setPicked(null)
  }
  function tap(i: number) {
    if (picked === null) return setPicked(i)
    if (picked !== i && (!format || placeSide(i, format) === placeSide(picked, format))) {
      const next = [...places]
      if (row(i) !== row(picked) && (pairAt(i) || pairAt(picked))) for (const k of [0, 1]) [next[row(i) + k], next[row(picked) + k]] = [places[row(picked) + k], places[row(i) + k]]
      else [next[i], next[picked]] = [next[picked], next[i]]
      onChange(next)
    }
    setPicked(null)
  }
  const canTake = (p: TPlayer) => (picked !== null && fits(p, picked)) || (picked === null && nextFree(p) >= 0)

  const place = (i: number) => {
    const p = places[i] ? byId.get(places[i]) : undefined
    const on = picked === i || (picked !== null && row(picked) === row(i) && pairAt(i) !== undefined)
    const other = picked !== null && format !== undefined && placeSide(i, format) !== placeSide(picked, format)
    return (
      <button
        key={i}
        className={`place ${p ? '' : 'empty'} ${on ? 'on' : ''} ${format ? `t${placeSide(i, format)}` : ''}`}
        aria-pressed={on}
        aria-label={p ? undefined : `Empty place${format ? ` for ${teams[placeSide(i, format)]}` : ''} in group ${Math.floor(i / GROUP) + 1}`}
        disabled={other}
        onClick={() => tap(i)}
      >
        {p ? (
          <>
            <span className="nm">{p.name}</span>
            <span className="muted small">{indexText(p.handicapIndex)}</span>
          </>
        ) : (
          <span className="muted small">Empty</span>
        )}
      </button>
    )
  }

  const count = places.length / GROUP
  return (
    <>
      {waiting.length > 0 && (
        <section className="grp">
          <h3>
            Not in a group <span className="muted small">{waiting.length}</span>
          </h3>
          <div className="chips">
            {waiting.filter((p) => (waitingPair(p.id)?.[0] ?? p.id) === p.id).map((p) => (
              <button key={p.id} className={`chip ${format && p.team !== null ? `side t${p.team}` : ''}`} disabled={!canTake(p)} onClick={() => put(p)}>
                {names(waitingPair(p.id) ?? [p.id])} <span className="muted small">{(waitingPair(p.id) ?? [p.id]).map((id) => indexText(byId.get(id)!.handicapIndex)).join(' & ')}</span>
              </button>
            ))}
          </div>
          {format && waiting.some((p) => p.team === null) && <p className="muted small">Some players aren't in a team yet. Put them in one on the Players tab first.</p>}
        </section>
      )}
      {Array.from({ length: count }, (_, g) => {
        const idx = Array.from({ length: GROUP }, (_, k) => g * GROUP + k)
        const size = format ? sideSize(format) : 0
        return (
          <section className="grp board" key={g}>
            <div className="grouphead">
              <h3>Group {g + 1}</h3>
              {starts && (
                <label className="small">
                  Starts on hole
                  <select aria-label={`Group ${g + 1} starts on hole`} value={starts[g] ?? 0} onChange={(e) => onStart(g, Number(e.target.value))}>
                    {holes.map((n, i) => (
                      <option key={n} value={i}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {format ? (
              Array.from({ length: GROUP / (size * 2) }, (_, m) => {
                const from = g * GROUP + m * size * 2
                return (
                  <div className="matchplaces" key={m}>
                    <div>{idx.filter((i) => i >= from && i < from + size).map(place)}</div>
                    <span className="muted small">v</span>
                    <div>{idx.filter((i) => i >= from + size && i < from + size * 2).map(place)}</div>
                  </div>
                )
              })
            ) : (
              <div className="fourplaces">{idx.map(place)}</div>
            )}
          </section>
        )
      })}
      {picked !== null && (
        <div className="pickbar" role="status">
          <span>{pickedPlayer ? `Tap ${pairAt(picked) ? 'a pair' : 'someone'} to swap with ${names(pairAt(picked) ?? [pickedPlayer.id])}` : 'Tap a player to put here'}</span>
          {pickedPlayer && (
            <button
              className="link"
              onClick={() => {
                onChange(places.map((x, i) => (i === picked || (pairAt(picked) && row(i) === row(picked)) ? null : x)))
                setPicked(null)
              }}
            >
              Take out
            </button>
          )}
          <button className="link" onClick={() => setPicked(null)}>
            Cancel
          </button>
        </div>
      )}
    </>
  )
}
