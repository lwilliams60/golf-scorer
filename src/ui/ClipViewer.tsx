import { useEffect, useRef, useState } from 'react'
import type { Clip, Reaction, Round } from '../engine/types'
import { CLIP_LABELS, clipFacts } from '../engine/scoreName'
import { mediaPath, removeClip, useClipUrl } from '../store/clips'
import { key } from '../store/round'
import { CloseIcon, HeartIcon, LaughIcon, MoreIcon, PauseIcon, PlayIcon, SkipIcon } from './ClipBits'

type SetEntry = (k: string, v: unknown) => Promise<void>

export function Reactions({ round, clip, me, set }: { round: Round; clip: Clip; me: string; set: SetEntry }) {
  const r = round.reactions?.[clip.id] ?? { love: [], funny: [] }
  const mine = { love: r.love.includes(me), funny: r.funny.includes(me) }
  const tap = (k: Reaction) => set(key.reaction(clip.id, me), { ...mine, [k]: !mine[k] })
  return (
    <div className="reacts">
      <button className={mine.love ? 'on' : ''} aria-pressed={mine.love} aria-label={`Love it, ${r.love.length}`} onClick={() => tap('love')}>
        <HeartIcon /> {r.love.length}
      </button>
      <button className={mine.funny ? 'on' : ''} aria-pressed={mine.funny} aria-label={`Funny, ${r.funny.length}`} onClick={() => tap('funny')}>
        <LaughIcon /> {r.funny.length}
      </button>
    </div>
  )
}

/** Full-screen clips, one after another. */
export function ClipViewer({
  round,
  clips,
  first,
  me,
  set,
  onClose,
  onAdd,
}: {
  round: Round
  clips: Clip[]
  first: string
  me: string
  set: SetEntry
  onClose: () => void
  /** Offered when opened from score entry. */
  onAdd?: () => void
}) {
  const [id, setId] = useState(first)
  const [menu, setMenu] = useState<'open' | 'sure' | 'busy' | null>(null)
  const [err, setErr] = useState('')
  const i = Math.max(0, clips.findIndex((c) => c.id === id))
  const clip = clips[i]

  useEffect(() => {
    // Someone removed the clip being watched.
    if (!clip) onClose()
  }, [clip, onClose])
  const go = (d: number) => {
    const n = clips[i + d]
    if (!n) return
    setMenu(null)
    setErr('')
    setId(n.id)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      // The arrow keys move the timeline while it's selected.
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  if (!clip) return null
  const f = clipFacts(round, clip)
  const by = round.players.find((p) => p.id === clip.by)?.name
  const canRemove = clip.by === me || clip.player === me || round.createdBy === me

  async function remove() {
    setMenu('busy')
    setErr('')
    try {
      const next = clips[i + 1] ?? clips[i - 1]
      await removeClip(round.code, clip)
      setMenu(null)
      if (next) setId(next.id)
      else onClose()
    } catch {
      setMenu('sure')
      setErr("Couldn't remove it. Check your signal and try again.")
    }
  }

  return (
    <div className="clip-full" role="dialog" aria-modal="true" aria-label={`${f.player.name} on hole ${f.holeNo}`}>
      <Media key={clip.id} round={round} clip={clip} />
      <div className="clip-top">
        <button className="round-btn" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
        {clips.length > 1 && (
          <span className="clip-pill nav-pill">
            <button aria-label="Previous clip" disabled={i === 0} onClick={() => go(-1)}>
              ‹
            </button>
            {i + 1} of {clips.length}
            <button aria-label="Next clip" disabled={i === clips.length - 1} onClick={() => go(1)}>
              ›
            </button>
          </span>
        )}
        {canRemove ? (
          <button className="round-btn" aria-label="More" aria-expanded={menu != null} onClick={() => setMenu(menu ? null : 'open')}>
            <MoreIcon />
          </button>
        ) : (
          <span style={{ width: 48 }} />
        )}
      </div>
      {menu && (
        <div className="clip-menu">
          {menu === 'open' ? (
            <button onClick={() => setMenu('sure')}>Remove this {clip.kind}</button>
          ) : (
            <>
              <p>Remove it for everyone? This can't be undone.</p>
              <button className="danger" disabled={menu === 'busy'} onClick={remove}>
                {menu === 'busy' ? 'Removing…' : 'Remove'}
              </button>
              <button disabled={menu === 'busy'} onClick={() => setMenu(null)}>
                Keep it
              </button>
              {err && <p className="warn small">{err}</p>}
            </>
          )}
        </div>
      )}
      <div className="clip-info">
        <div className="clip-info-top">
          <h2>
            {f.player.name} · Hole {f.holeNo}
          </h2>
          {f.name && (
            <span className={`cres ${f.under ? 'good' : ''}`}>
              {f.name} {f.gross}
            </span>
          )}
        </div>
        {clip.caption && <p>{clip.caption}</p>}
        <p className="muted small">{[`Par ${f.par}`, by && `added by ${by}`, clip.label && CLIP_LABELS[clip.label]].filter(Boolean).join(' · ')}</p>
        <div className="clip-info-foot">
          <Reactions round={round} clip={clip} me={me} set={set} />
          {onAdd && (
            <button className="link" onClick={onAdd}>
              + Add another
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Media({ round, clip }: { round: Round; clip: Clip }) {
  const [retry, setRetry] = useState(0)
  const [broken, setBroken] = useState(false)
  const [muted, setMuted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(clip.secs ?? 0)
  const url = useClipUrl(mediaPath(round.code, clip), retry)
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!url || !video.current) return
    const v = video.current
    // Phones may refuse to start a video with sound, so fall back to silent.
    v.play().catch((e) => {
      if (e?.name !== 'NotAllowedError') return
      setMuted(true)
      v.muted = true
      v.play().catch(() => {})
    })
  }, [url])

  const toggle = () => {
    const v = video.current
    if (!v) return
    if (v.paused) v.play().catch(() => {})
    else v.pause()
  }
  const seek = (t: number) => {
    const v = video.current
    if (!v) return
    v.currentTime = Math.max(0, Math.min(length, t))
    setAt(v.currentTime)
  }

  if (url === '' || broken)
    return (
      <div className="clip-wait">
        <p>This {clip.kind} couldn't load. Check your signal.</p>
        <button
          className="secondary"
          onClick={() => {
            setBroken(false)
            setRetry(retry + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  if (!url) return <div className="clip-wait muted">Loading…</div>
  if (clip.kind === 'photo') return <img className="clip-media" src={url} alt={clip.caption ?? 'Photo from the round'} onError={() => setBroken(true)} />
  return (
    <>
      <div className="clip-stage">
        <video
          ref={video}
          className="clip-media"
          src={url}
          playsInline
          muted={muted}
          onError={() => setBroken(true)}
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
        />
        {!playing && (
          <button className="big-play" aria-label="Play" onClick={toggle}>
            <PlayIcon size={40} />
          </button>
        )}
      </div>
      <div className="clip-controls">
        <button aria-label="Back 5 seconds" onClick={() => seek((video.current?.currentTime ?? 0) - 5)}>
          <SkipIcon back />
        </button>
        <button aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
          {playing ? <PauseIcon size={28} /> : <PlayIcon size={28} />}
        </button>
        <button aria-label="Forward 5 seconds" onClick={() => seek((video.current?.currentTime ?? 0) + 5)}>
          <SkipIcon />
        </button>
        <input type="range" aria-label="Timeline" min={0} max={length || 1} step={0.05} value={Math.min(at, length || 1)} onChange={(e) => seek(Number(e.target.value))} />
        <span className="clip-time">
          {clock(at)} / {clock(length)}
        </span>
      </div>
      {muted && (
        <button
          className="clip-pill sound"
          onClick={() => {
            setMuted(false)
            if (video.current) video.current.muted = false
          }}
        >
          Tap for sound
        </button>
      )}
    </>
  )
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
