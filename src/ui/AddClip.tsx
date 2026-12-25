import { useCallback, useEffect, useRef, useState } from 'react'
import type { Clip, ClipLabel, Round } from '../engine/types'
import { CLIP_LABELS, clipFacts, MAX_SECS } from '../engine/scoreName'
import { shareClip } from '../store/clips'
import type { Profile } from '../store/profile'
import { CameraIcon, CloseIcon, FlipIcon, PhotosIcon, VideoIcon } from './ClipBits'

type Step = { at: 'choose' } | { at: 'record' } | { at: 'share'; file: Blob; kind: 'video' | 'photo'; from: 'record' | 'choose' }

/** Add a photo or video of one player on one hole: record it, take a photo or choose from the camera roll. */
export function AddClip({ round, player, hole, me, profile, onClose }: { round: Round; player: string; hole: number; me: string; profile: Profile; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ at: 'choose' })
  const [err, setErr] = useState('')
  const photo = useRef<HTMLInputElement>(null)
  const roll = useRef<HTMLInputElement>(null)
  const phoneCamera = useRef<HTMLInputElement>(null)
  const f = clipFacts(round, { player, hole })
  const who = `${f.player.name} on hole ${f.holeNo}`

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const kind = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'photo' : null
    if (!kind) return setErr('That file is not a photo or video.')
    setErr('')
    setStep({ at: 'share', file, kind, from: 'choose' })
  }

  const recorded = useCallback((file: Blob) => setStep({ at: 'share', file, kind: 'video', from: 'record' }), [])

  const inputs = (
    <>
      <input ref={photo} hidden type="file" accept="image/*" capture="environment" onChange={picked} data-pick="photo" />
      <input ref={roll} hidden type="file" accept="image/*,video/*" onChange={picked} data-pick="roll" />
      <input ref={phoneCamera} hidden type="file" accept="video/*" capture="environment" onChange={picked} data-pick="camera" />
    </>
  )

  if (step.at === 'record')
    return (
      <div className="clip-full" role="dialog" aria-modal="true" aria-label={`Record ${who}`}>
        {inputs}
        <Recorder title={`${f.player.name} · Hole ${f.holeNo}`} onDone={recorded} onCancel={() => setStep({ at: 'choose' })} onPhoneCamera={() => phoneCamera.current?.click()} />
      </div>
    )

  if (step.at === 'share')
    return (
      <Share
        key={step.file.size}
        round={round}
        player={player}
        hole={hole}
        me={me}
        profile={profile}
        file={step.file}
        kind={step.kind}
        backLabel={step.from === 'record' ? 'Retake' : 'Change'}
        onBack={() => setStep({ at: step.from })}
        onClose={onClose}
      />
    )

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Add a photo or video of ${who}`} onClick={(e) => e.stopPropagation()}>
        {inputs}
        <div className="sheet-top">
          <div>
            <h2>{who}</h2>
            <p className="muted small">{f.name ? `Tagged with ${f.player.name}'s ${f.name.toLowerCase()} for you.` : "The score is added once it's entered."}</p>
          </div>
          <button className="plain-icon" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <button className="sheet-opt main" onClick={() => setStep({ at: 'record' })}>
          <VideoIcon />
          <span>
            <strong>Record a video</strong>
            <span>Up to {MAX_SECS} seconds</span>
          </span>
        </button>
        <button className="sheet-opt" onClick={() => photo.current?.click()}>
          <CameraIcon />
          <span>
            <strong>Take a photo</strong>
            <span>Opens the camera</span>
          </span>
        </button>
        <button className="sheet-opt" onClick={() => roll.current?.click()}>
          <PhotosIcon />
          <span>
            <strong>Choose from camera roll</strong>
            <span>A photo or video you already have</span>
          </span>
        </button>
        {err && <p className="warn small">{err}</p>}
      </div>
    </div>
  )
}

/** MP4 plays on every phone, so it's used wherever the browser can record it. */
const recordType = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))

function Recorder({ title, onDone, onCancel, onPhoneCamera }: { title: string; onDone: (b: Blob) => void; onCancel: () => void; onPhoneCamera: () => void }) {
  const view = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [state, setState] = useState<'starting' | 'ready' | 'recording' | 'blocked'>('starting')
  const [secs, setSecs] = useState(0)

  useEffect(() => {
    let alive = true
    const video = { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('No camera')
        // No microphone is fine: record without sound.
        const s = await navigator.mediaDevices.getUserMedia({ video, audio: true }).catch(() => navigator.mediaDevices.getUserMedia({ video }))
        if (!alive) return s.getTracks().forEach((t) => t.stop())
        stream.current = s
        if (view.current) {
          view.current.srcObject = s
          view.current.play().catch(() => {})
        }
        setState('ready')
      } catch {
        if (alive) setState('blocked')
      }
    })()
    return () => {
      alive = false
      // Leaving part way through throws the recording away.
      if (rec.current) rec.current.onstop = null
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
  }, [facing])

  const stop = useCallback(() => {
    if (rec.current?.state === 'recording') rec.current.stop()
  }, [])

  useEffect(() => {
    if (state !== 'recording') return
    const began = performance.now()
    const t = setInterval(() => {
      const s = (performance.now() - began) / 1000
      setSecs(Math.min(MAX_SECS, s))
      if (s >= MAX_SECS) stop()
    }, 100)
    // A call or switching apps ends the recording, but keeps what was filmed.
    const away = () => document.visibilityState === 'hidden' && stop()
    document.addEventListener('visibilitychange', away)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', away)
    }
  }, [state, stop])

  function start() {
    if (!stream.current) return
    const chunks: Blob[] = []
    const type = recordType()
    const r = new MediaRecorder(stream.current, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 4_000_000 })
    r.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
    r.onstop = () => onDone(new Blob(chunks, { type: (r.mimeType || type || 'video/mp4').split(';')[0] }))
    rec.current = r
    r.start()
    setSecs(0)
    setState('recording')
  }

  const on = state === 'recording'
  return (
    <>
      <video ref={view} className={`rec-view ${facing === 'user' ? 'mirror' : ''}`} muted playsInline autoPlay />
      <div className="clip-top">
        <button className="round-btn" aria-label="Cancel" onClick={onCancel}>
          <CloseIcon />
        </button>
        <span className="clip-pill">{title}</span>
        {on ? (
          <span style={{ width: 48 }} />
        ) : (
          <button
            className="round-btn"
            aria-label="Switch camera"
            onClick={() => {
              setState('starting')
              setFacing(facing === 'user' ? 'environment' : 'user')
            }}
          >
            <FlipIcon />
          </button>
        )}
      </div>
      <div className="rec-bar">
        {state === 'blocked' ? (
          <>
            <p>The app can't use your camera. You can allow it in your phone's settings, or film with your phone's own camera.</p>
            <button className="primary" onClick={onPhoneCamera}>
              Open phone camera
            </button>
          </>
        ) : (
          <>
            <span className="rec-time">
              {on && <span className="rec-dot">● </span>}0:{String(Math.floor(secs)).padStart(2, '0')} <span className="muted">of 0:{MAX_SECS}</span>
            </span>
            <button className={`rec-btn ${on ? 'on' : ''}`} disabled={state === 'starting'} aria-label={on ? 'Stop recording' : 'Start recording'} onClick={on ? stop : start}>
              <svg aria-hidden="true" viewBox="0 0 88 88">
                <circle cx="44" cy="44" r="40" />
                <circle className="done" cx="44" cy="44" r="40" pathLength={100} strokeDasharray={`${(secs / MAX_SECS) * 100} 100`} />
              </svg>
              <span />
            </button>
            <span className="muted small">{on ? `Tap to stop. It stops itself at ${MAX_SECS} seconds.` : 'Tap to record'}</span>
          </>
        )}
      </div>
    </>
  )
}

function Share({
  round,
  player,
  hole,
  me,
  profile,
  file,
  kind,
  backLabel,
  onBack,
  onClose,
}: {
  round: Round
  player: string
  hole: number
  me: string
  profile: Profile
  file: Blob
  kind: 'video' | 'photo'
  backLabel: string
  onBack: () => void
  onClose: () => void
}) {
  const [url, setUrl] = useState('')
  const [secs, setSecs] = useState(0)
  const [start, setStart] = useState(0)
  const [label, setLabel] = useState<ClipLabel | undefined>()
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const f = clipFacts(round, { player, hole })
  const long = secs > MAX_SECS + 0.5

  useEffect(() => {
    const u = URL.createObjectURL(file)
    setUrl(u)
    let alive = true
    if (kind === 'video') import('../store/clipMedia').then((m) => m.videoSecs(file)).then((s) => alive && setSecs(s), () => {})
    return () => {
      alive = false
      URL.revokeObjectURL(u)
    }
  }, [file, kind])

  async function share() {
    setErr('')
    setBusy(0)
    video.current?.pause()
    try {
      const m = await import('../store/clipMedia')
      const r = kind === 'photo' ? await m.preparePhoto(file) : await m.prepareVideo(file, start, setBusy)
      const clip: Clip = {
        id: crypto.randomUUID(),
        player,
        hole,
        kind,
        ext: r.ext,
        by: me,
        owner: profile.id,
        at: Date.now(),
        ...(r.secs ? { secs: Math.round(r.secs) } : {}),
        ...(label ? { label } : {}),
        ...(caption.trim() ? { caption: caption.trim() } : {}),
      }
      await shareClip(round.code, clip, r.media, r.thumb)
      onClose()
    } catch (e) {
      console.warn('Clip not ready', e)
      setBusy(null)
      setErr(kind === 'photo' ? "This photo couldn't be read. Try another one." : "This phone couldn't get that video ready. Try a shorter one, or record it in the app.")
    }
  }

  return (
    <div className="clip-full scroll" role="dialog" aria-modal="true" aria-label="Share this clip">
      <div className="share-clip">
        <div className="sheet-top">
          <h2>Share this {kind === 'photo' ? 'photo' : 'clip'}</h2>
          <button className="link" disabled={busy != null} onClick={onBack}>
            {backLabel}
          </button>
          <button className="plain-icon" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className="share-view">
          {url && (kind === 'photo' ? <img src={url} alt="Your photo" /> : <video ref={video} src={url} controls playsInline preload="auto" />)}
        </div>
        {long && (
          <label className="trim">
            <span>
              <strong>Pick the best {MAX_SECS} seconds</strong>
              <span className="muted small">
                {clock(start)} to {clock(Math.min(secs, start + MAX_SECS))} of {clock(secs)}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0, secs - MAX_SECS)}
              step={0.1}
              value={start}
              onChange={(e) => {
                const v = Number(e.target.value)
                setStart(v)
                if (video.current) video.current.currentTime = v
              }}
            />
          </label>
        )}
        <div className="share-tag">
          <div>
            <strong>
              {f.player.name} · Hole {f.holeNo}
            </strong>
            <span className="muted small">
              Par {f.par}
              {f.gross ? `, scored ${f.gross}` : ''}
            </span>
          </div>
          {f.name && <span className={`cres ${f.under ? 'good' : ''}`}>{f.name}</span>}
        </div>
        <div>
          <strong>Add a label</strong> <span className="muted small">if you like</span>
          <div className="chips">
            {(Object.keys(CLIP_LABELS) as ClipLabel[]).map((l) => (
              <button key={l} className={`chip ${label === l ? 'on' : ''}`} aria-pressed={label === l} onClick={() => setLabel(label === l ? undefined : l)}>
                {CLIP_LABELS[l]}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          Caption
          <input value={caption} maxLength={80} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. From off the green!" />
        </label>
        {err && <p className="warn small">{err}</p>}
        <button className="primary block" disabled={busy != null} onClick={share}>
          {busy == null ? 'Share with everyone playing' : kind === 'photo' ? 'Getting it ready…' : `Getting it ready… ${Math.round(busy * 100)}%`}
        </button>
        <p className="muted small share-who">{round.players.length === 1 ? 'Only players in this round can see it' : `Only the ${round.players.length} players in this round can see it`}</p>
      </div>
    </div>
  )
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
