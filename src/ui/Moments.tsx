import { useState } from 'react'
import type { Clip, Round } from '../engine/types'
import { CLIP_LABELS, clipFacts } from '../engine/scoreName'
import { cancelSending, sendClips, useSending } from '../store/clips'
import { ClipThumb } from './ClipBits'
import { Reactions } from './ClipViewer'

type Filter = 'all' | 'group' | 'birdies' | 'funny'
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['group', 'My group'],
  ['birdies', 'Birdies'],
  ['funny', 'Funny'],
]

function ago(at: number) {
  const m = Math.round((Date.now() - at) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 24 * 60) return `${Math.round(m / 60)} hr ago`
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function SendingList({ round }: { round: Round }) {
  const sending = useSending(round.code)
  return (
    <>
      {sending.map((s) => {
        const name = round.players.find((p) => p.id === s.clip.player)?.name
        return (
          <div className="sending" role="status" key={s.id}>
            <img src={s.thumbUrl} alt="" />
            <div>
              <strong>{s.problem ?? `Sending ${name}'s ${s.clip.kind}`}</strong>
              <span className="muted small">
                {s.problem ? 'You can try again or cancel it.' : s.progress > 0 ? 'Carry on scoring, it sends by itself' : 'Waiting for signal. Carry on scoring, it sends by itself'}
              </span>
            </div>
            {s.problem ? (
              <button className="link" onClick={() => void sendClips()}>
                Retry
              </button>
            ) : (
              s.progress > 0 && <strong className="pct">{Math.round(s.progress * 100)}%</strong>
            )}
            {(s.problem || s.progress === 0) && (
              <button className="link" onClick={() => void cancelSending(s.id)}>
                Cancel
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}

export function Moments({ round, me, set, onOpen }: { round: Round; me: string; set: (k: string, v: unknown) => Promise<void>; onOpen: (clips: Clip[], id: string) => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const all = round.clips ?? []
  const mine = round.groups.find((g) => g.players.includes(me))?.players ?? []
  const clips = all.filter((c) => {
    if (filter === 'group') return mine.includes(c.player)
    if (filter === 'birdies') return clipFacts(round, c).under
    if (filter === 'funny') return c.label === 'funny' || c.label === 'shank'
    return true
  })
  return (
    <main className="pad">
      {all.length > 0 && (
        <div className="chips mfilter">
          {FILTERS.map(([id, label]) => (
            <button key={id} className={`chip ${filter === id ? 'on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <SendingList round={round} />
      {all.length === 0 && (
        <section className="result">
          <h3>No moments yet</h3>
          <p className="muted small">Tap the camera beside a player's score to add a photo or video. Everyone in the round can watch it here.</p>
        </section>
      )}
      {all.length > 0 && clips.length === 0 && <p className="muted">Nothing here yet.</p>}
      {clips.map((c) => {
        const f = clipFacts(round, c)
        return (
          <article className="moment" key={c.id}>
            <button className="moment-pic" aria-label={`Open ${f.player.name} on hole ${f.holeNo}`} onClick={() => onOpen(clips, c.id)}>
              <ClipThumb code={round.code} clip={c} play={54} />
              {c.label && <span className="moment-label">{CLIP_LABELS[c.label]}</span>}
            </button>
            <div className="moment-text">
              <div className="clip-info-top">
                <h3>
                  {f.player.name} · Hole {f.holeNo}
                </h3>
                {f.name && (
                  <span className={`cres ${f.under ? 'good' : ''}`}>
                    {f.name} {f.gross}
                  </span>
                )}
              </div>
              <p>
                {c.caption}{' '}
                <span className="muted">
                  {round.players.find((p) => p.id === c.by)?.name}, {ago(c.at)}
                </span>
              </p>
              <Reactions round={round} clip={c} me={me} set={set} />
            </div>
          </article>
        )
      })}
    </main>
  )
}
