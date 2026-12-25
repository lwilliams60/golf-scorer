import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CourseFacts } from '../engine/coachPrompt'
import { clubLabel, clubOrder, type ClubSummary } from '../engine/sim'
import { ANGLES, clipProblem, downswingFrames, ENOUGH_FRAMES, guessAngle, measure, motionTimes, POSITIONS, tempo, type Angle, type Tracked } from '../engine/swing'
import type { Hand, SwingPart, SwingReply } from '../engine/swingPrompt'
import { newId } from '../store/round'
import { today } from '../today'
import type { Analysed } from '../store/swingVideo'
import { addSwing, askSwingCoach, loadHand, loadSwings, removeSwing, saveHand, type SavedSwing } from '../store/swings'
import { CloseIcon } from './ClipBits'
import { shortDate } from './Insights'

const CLUBS = ['DR', '3W', '5W', '4H', '3i', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW']
const NO_SWING = "Couldn't find a full swing in that video. Film one swing from start to finish with your whole body in the picture."

/** The swing section on the Practice tab. */
export function SwingCard({ handicapIndex, clubs, course }: { handicapIndex: number; clubs: ClubSummary[]; course: CourseFacts | null }) {
  const [swings, setSwings] = useState(loadSwings)
  const [adding, setAdding] = useState<{ file: File | null; compare: boolean } | null>(null)
  const [open, setOpen] = useState<SavedSwing | null>(null)
  const pick = useRef<HTMLInputElement>(null)
  const close = useCallback(() => {
    setAdding(null)
    setOpen(null)
    setSwings(loadSwings())
  }, [])

  return (
    <section className="card swing-card">
      <h2 className="ct">Swing review</h2>
      <p className="cs">Add a video of one swing and the AI coach picks the one thing to work on, using your range and course numbers too.</p>
      <details>
        <summary className="small">How to film it</summary>
        <ul className="small">
          <li>Use slow motion at 240 frames a second, in bright light.</li>
          <li>Rest the phone at hand height, about 10 feet away.</li>
          <li>
            <strong>Down the line:</strong> behind you, in line with your hands and pointing at the target.
          </li>
          <li>
            <strong>Face on:</strong> facing your chest, in line with the middle of your stance.
          </li>
          <li>Keep your feet, the ball and the whole club in the picture, and stand still for a second before you start.</li>
        </ul>
      </details>
      <input
        ref={pick}
        type="file"
        accept="video/*"
        hidden
        data-pick="swing"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) setAdding({ file: f, compare: false })
        }}
      />
      <button className="primary block" onClick={() => pick.current?.click()}>
        Add a swing video
      </button>
      <button className="secondary block" onClick={() => setAdding({ file: null, compare: true })}>
        Compare a good and a poor strike
      </button>
      {swings.length > 0 && (
        <ul className="swing-list">
          {swings.map((s) => (
            <li key={s.id}>
              <button onClick={() => setOpen(s)}>
                <strong>{s.reply.priority?.title}</strong>
                <span className="muted small">
                  {shortDate(s.date)} · {s.compared ? 'Good against poor · ' : ''}
                  {ANGLES[s.angle]}
                  {s.club ? ` · ${clubLabel(s.club)}` : ''}
                </span>
              </button>
              <button
                className="x"
                aria-label={`Remove the review from ${shortDate(s.date)}`}
                onClick={() => {
                  removeSwing(s.id)
                  setSwings(loadSwings())
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && <SwingFlow first={adding.file} compare={adding.compare} handicapIndex={handicapIndex} clubs={clubs} course={course} onClose={close} />}
      {open && (
        <Sheet title="Swing review" onClose={close}>
          <Review reply={open.reply} />
        </Sheet>
      )}
    </section>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="clip-full scroll" role="dialog" aria-modal="true" aria-label={title}>
      <div className="share-clip swing">
        <div className="sheet-top">
          <h2>{title}</h2>
          <button className="plain-icon" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

const nearest = (track: Tracked[], t: number) => track.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).body

interface Settings {
  angle: Angle
  hand: Hand
  club: string
}

/** One swing, or a good strike and then a poor one, through to the review. */
function SwingFlow({
  first,
  compare,
  handicapIndex,
  clubs,
  course,
  onClose,
}: {
  first: File | null
  compare: boolean
  handicapIndex: number
  clubs: ClubSummary[]
  course: CourseFacts | null
  onClose: () => void
}) {
  const [file, setFile] = useState(first)
  const [good, setGood] = useState<{ part: SwingPart; settings: Settings } | null>(null)
  const [reply, setReply] = useState<SwingReply | null>(null)

  async function ready(part: SwingPart, settings: Settings) {
    if (compare && !good) {
      setGood({ part, settings })
      setFile(null)
      return
    }
    const { angle, hand, club } = settings
    const other = loadSwings().find((s) => s.angle !== angle && s.reply.priority)
    const got = await askSwingCoach({
      ...(good?.part ?? part),
      poor: good ? part : null,
      angle,
      hand,
      club: club || null,
      handicapIndex,
      clubs,
      course,
      other: other ? { angle: other.angle, club: other.club, priority: other.reply.priority!.title.slice(0, 300), summary: other.reply.summary.slice(0, 1500) } : null,
    })
    if (got.usable) addSwing({ id: newId(), date: today(), angle, club: club || null, compared: compare, reply: got })
    setReply(got)
  }

  if (reply)
    return (
      <Sheet title="Swing review" onClose={onClose}>
        <Review reply={reply} />
        <button className="primary block" onClick={onClose}>
          Done
        </button>
      </Sheet>
    )
  if (!file)
    return (
      <Sheet title={good ? 'Now a poor strike' : 'First, a good strike'} onClose={onClose}>
        <p>{good ? 'Add a swing that came out badly.' : 'Add a swing you struck well. You add a poor one next, and the coach looks for what changed.'}</p>
        <p className="muted small">Use the same club and camera angle for both, and leave the phone in the same spot between swings.</p>
        <label className="primary block swing-pick">
          {good ? 'Add the poor strike' : 'Add the good strike'}
          <input type="file" accept="video/*" data-pick="compare" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      </Sheet>
    )
  return (
    <Reader
      key={good ? 'poor' : 'good'}
      file={file}
      name={!compare ? '' : good ? 'Poor strike: ' : 'Good strike: '}
      clubs={clubs}
      given={good?.settings ?? null}
      // Two swings share the space one would have.
      budget={compare ? 2_000_000 : 4_100_000}
      button={compare && !good ? 'Next: the poor strike' : 'Get my review'}
      onReady={ready}
      onAgain={compare ? () => setFile(null) : onClose}
      onClose={onClose}
    />
  )
}

interface CheckProps {
  clubs: ClubSummary[]
  /** Already chosen on the first swing of a comparison. */
  given: Settings | null
  budget: number
  button: string
  onReady: (part: SwingPart, settings: Settings) => Promise<void>
}

/** Reads one video on the phone, then shows its positions to check. */
function Reader({ file, name, onAgain, onClose, ...check }: CheckProps & { file: File; name: string; onAgain: () => void; onClose: () => void }) {
  const [progress, setProgress] = useState(0)
  const [found, setFound] = useState<(Analysed & { times: number[] }) | null>(null)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let stop = false
    let got: Analysed | null = null
    ;(async () => {
      const m = await import('../store/swingVideo')
      try {
        got = await m.analyse(file, (p) => !stop && setProgress(p), () => stop)
        if (stop) return got.video.close()
        if (!got.times) return setProblem(NO_SWING)
        const bad = clipProblem(nearest(got.track, got.times[0]))
        if (bad) return setProblem(bad)
        setFound({ ...got, times: got.times })
      } catch (e) {
        if (stop) return
        console.warn('Swing not read', e)
        setProblem(e instanceof m.TooLong ? `That video is longer than ${m.MAX_SWING_SECS} seconds. Trim it to one swing and try again.` : "This phone couldn't read that video. Try filming it again with your phone's own camera.")
      }
    })().catch(() => !stop && setProblem("Couldn't load the swing reader. Check your signal and try again."))
    return () => {
      stop = true
      got?.video.close()
    }
  }, [file])

  return (
    <Sheet title={name + (found ? 'Check the positions' : 'Reading your swing')} onClose={onClose}>
      {problem ? (
        <>
          <p>{problem}</p>
          <button className="primary block" onClick={onAgain}>
            Choose another video
          </button>
        </>
      ) : found ? (
        <Check found={found} {...check} />
      ) : (
        <>
          <progress value={progress} max={1} aria-label="Reading your swing" />
          <p className="muted small">Finding the ten key positions. The video stays on your phone.</p>
        </>
      )}
    </Sheet>
  )
}

function Check({ found, clubs, given, budget, button, onReady }: CheckProps & { found: Analysed & { times: number[] } }) {
  const { video, track } = found
  const aspect = video.width / video.height
  const [times, setTimes] = useState(found.times)
  const [pics, setPics] = useState<string[]>([])
  const [on, setOn] = useState<number | null>(null)
  const [angle, setAngle] = useState<Angle>(() => given?.angle ?? guessAngle(nearest(track, found.times[0]), aspect))
  const [hand, setHand] = useState<Hand>(() => given?.hand ?? loadHand())
  const [club, setClub] = useState(given?.club ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const frames = downswingFrames(times, video.fps)
  const seen = useMemo(() => guessAngle(nearest(track, found.times[0]), aspect), [track, found.times, aspect])
  const options = useMemo(() => [...new Set([...clubs.map((c) => c.club), ...CLUBS])].sort((a, b) => clubOrder(a) - clubOrder(b)), [clubs])

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { still } = await import('../store/swingVideo')
      const out: string[] = []
      for await (const { image } of video.frames(found.times)) {
        if (!alive) return
        out.push(still(image, video.width, video.height, 1280).toDataURL('image/jpeg', 0.8))
        setPics([...out])
      }
    })().catch(() => alive && setErr("Some pictures couldn't be read. Close this and try the video again."))
    return () => {
      alive = false
    }
  }, [video, found.times])

  async function send() {
    setBusy(true)
    setErr('')
    try {
      const { still } = await import('../store/swingVideo')
      const moments = motionTimes(times, video.fps)
      const motion: SwingPart['motion'] = []
      let i = 0
      try {
        for await (const { t, image } of video.frames(moments.map((m) => m.t))) {
          while (i < moments.length && moments[i].t !== t) i++
          motion.push({ at: moments[i].at, jpg: still(image, video.width, video.height, 960).toDataURL('image/jpeg', 0.7) })
        }
      } catch {
        throw new Error("Some pictures couldn't be read. Close this and try the video again.")
      }
      // Keep under the 4.5 MB the server accepts.
      let stills = pics
      const size = () => [...stills, ...motion.map((m) => m.jpg)].reduce((n, x) => n + x.length, 0)
      for (const [edge, q] of [
        [1280, 0.65],
        [960, 0.65],
        [800, 0.5],
      ]) {
        if (size() < budget) break
        stills = await Promise.all(pics.map((p) => reshrink(p, edge, q)))
        if (edge < 960) for (const m of motion) m.jpg = await reshrink(m.jpg, edge, q)
      }
      const bare = (x: string) => x.split(',')[1]
      await onReady(
        {
          stills: stills.map(bare),
          measures: measure(times.map((t) => nearest(track, t)), aspect),
          downswingFrames: frames,
          motion: motion.map((m) => ({ at: m.at, jpg: bare(m.jpg) })),
          tempo: tempo(times),
        },
        { angle, hand, club },
      )
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  if (on != null)
    return (
      <Adjust
        key={on}
        found={found}
        i={on}
        t={times[on]}
        min={on ? times[on - 1] : 0}
        max={on < 9 ? times[on + 1] : video.secs - 1 / video.fps}
        pic={pics[on]}
        onDone={(t, pic) => {
          setTimes(times.map((x, j) => (j === on ? t : x)))
          setPics(pics.map((x, j) => (j === on ? pic : x)))
          setOn(null)
        }}
      />
    )

  const ready = pics.length === POSITIONS.length
  return (
    <>
      <p className="muted small">Tap any picture that isn't quite right to move it.</p>
      {frames < ENOUGH_FRAMES && (
        <p className="warn small">
          This video only has {frames} frames between the top and impact, so the fast part may be blurred. Filming in slow motion at 240 frames a second gives a better review.
        </p>
      )}
      <div className="swing-grid">
        {POSITIONS.map((p, i) => (
          <button key={p.id} disabled={!pics[i] || busy} onClick={() => setOn(i)} aria-label={`${p.id} ${p.name}: move it`}>
            {pics[i] ? <img src={pics[i]} alt="" /> : <span className="swing-blank" style={{ aspectRatio: aspect }} />}
            <span>
              <strong>{p.id}</strong> {p.name}
            </span>
          </button>
        ))}
      </div>
      {!given && (
        <>
          <div className="field">
            Camera angle
            <div className="seg">
              {(Object.keys(ANGLES) as Angle[]).map((a) => (
                <button key={a} className={angle === a ? 'on' : ''} aria-pressed={angle === a} onClick={() => setAngle(a)}>
                  {ANGLES[a]}
                </button>
              ))}
            </div>
          </div>
          <div className="row2">
            <label className="field">
              Club
              <select value={club} onChange={(e) => setClub(e.target.value)}>
                <option value="">Not sure</option>
                {options.map((c) => (
                  <option key={c} value={c}>
                    {clubLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              You play
              <select
                value={hand}
                onChange={(e) => {
                  const h = e.target.value as Hand
                  setHand(h)
                  saveHand(h)
                }}
              >
                <option value="right">Right-handed</option>
                <option value="left">Left-handed</option>
              </select>
            </label>
          </div>
        </>
      )}
      {given && seen !== given.angle && <p className="warn small">This one looks {ANGLES[seen].toLowerCase()}, but the good strike was {ANGLES[given.angle].toLowerCase()}. Both need the same angle.</p>}
      {err && <p className="warn small">{err}</p>}
      <button className="primary block" disabled={!ready || busy} onClick={send}>
        {busy ? 'Working… (up to two minutes)' : button}
      </button>
      <p className="muted small share-who">
        The coach gets these ten pictures, up to 20 more from between them and your golf numbers. They go to Claude, the AI behind the coach. The video, its sound and where you filmed it are never sent.{' '}
        <span className="swing-fps">
          Read at {Math.round(video.fps)} frames a second, {frames} between the top and impact.
        </span>
      </p>
    </>
  )
}

async function reshrink(src: string, longSide: number, q: number): Promise<string> {
  const img = new Image()
  img.src = src
  await img.decode()
  const { still } = await import('../store/swingVideo')
  return still(img, img.naturalWidth, img.naturalHeight, longSide).toDataURL('image/jpeg', q)
}

/** Step one position forwards or backwards a frame at a time. */
function Adjust({ found, i, t, min, max, pic, onDone }: { found: Analysed; i: number; t: number; min: number; max: number; pic: string; onDone: (t: number, pic: string) => void }) {
  const { video } = found
  const [at, setAt] = useState(t)
  const [shown, setShown] = useState({ t, pic })
  const [err, setErr] = useState('')
  const want = useRef(t)
  const busy = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const frame = 1 / video.fps
  const p = POSITIONS[i]

  /** Reads one frame at a time and always ends on the latest one asked for. */
  async function show(next: number) {
    const to = Math.min(max, Math.max(min, Math.round(next * video.fps) / video.fps))
    setAt(to)
    want.current = to
    if (busy.current) return
    busy.current = true
    try {
      const { still } = await import('../store/swingVideo')
      for (let done = NaN; done !== want.current && alive.current; ) {
        const now = want.current
        for await (const { image } of video.frames([now])) {
          const url = still(image, video.width, video.height, 1280).toDataURL('image/jpeg', 0.8)
          if (alive.current) setShown({ t: now, pic: url })
        }
        done = now
      }
    } catch {
      if (alive.current) setErr("That picture couldn't be read. Try the next one.")
    } finally {
      busy.current = false
    }
  }

  return (
    <div className="swing-adjust">
      <div>
        <strong>
          {p.id} {p.name}
        </strong>
        <span className="muted small">{p.help}</span>
      </div>
      <img src={shown.pic} alt={`${p.id} ${p.name}`} />
      <input type="range" aria-label="Move through the video" min={min} max={max} step={frame} value={at} onChange={(e) => show(Number(e.target.value))} />
      <div className="row2">
        <button className="secondary" disabled={at <= min} onClick={() => show(want.current - frame)}>
          Back a frame
        </button>
        <button className="secondary" disabled={at >= max - frame / 2} onClick={() => show(want.current + frame)}>
          On a frame
        </button>
      </div>
      {err && <p className="warn small">{err}</p>}
      <button className="primary block" disabled={Math.abs(shown.t - at) > frame / 2} onClick={() => onDone(shown.t, shown.pic)}>
        Use this picture
      </button>
    </div>
  )
}

const SURE = { high: 'Clear in several positions', medium: 'Fairly sure', low: 'Worth checking, not certain' }
const MARK = { good: 'Good', check: 'Check', unclear: "Can't tell" }

function Review({ reply: r }: { reply: SwingReply }) {
  if (!r.usable)
    return (
      <>
        <p>
          <strong>The coach couldn't review this one.</strong> {r.summary}
        </p>
        <Filming tips={r.filming} />
      </>
    )
  return (
    <>
      <p className="ai-summary">{r.summary}</p>
      {r.priority && (
        <section className="card ai-coach">
          <p className="cs">Work on this first</p>
          <h3>{r.priority.title}</h3>
          <p>{r.priority.why}</p>
          <p className="small">
            <strong>In the pictures:</strong> {r.priority.seen}
          </p>
          <p className="small">
            <strong>In your numbers:</strong> {r.priority.numbers}
          </p>
          <span className="cres">{SURE[r.priority.sure]}</span>
        </section>
      )}
      {r.differences.length > 0 && (
        <section className="card">
          <h3>What changed</h3>
          {r.differences.map((d, i) => (
            <div key={i} className="swing-diff small">
              <strong>{d.p}</strong>
              <p>
                <strong>Good:</strong> {d.good}
              </p>
              <p>
                <strong>Poor:</strong> {d.poor}
              </p>
            </div>
          ))}
        </section>
      )}
      {r.motion && (
        <section className="card">
          <h3>How you moved</h3>
          {(
            [
              ['Starting down', r.motion.start],
              ['Through impact', r.motion.impact],
              ['Tempo', r.motion.tempo],
            ] as const
          ).map(
            ([name, words]) =>
              words && (
                <p key={name} className="small">
                  <strong>{name}:</strong> {words}
                </p>
              ),
          )}
        </section>
      )}
      {r.drill && (
        <section className="card">
          <p className="cs">Drill</p>
          <h3>{r.drill.title}</h3>
          <ol className="small">
            {r.drill.how.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ol>
          <p className="small">
            <strong>Target:</strong> {r.drill.target}
          </p>
        </section>
      )}
      {r.strengths.length > 0 && (
        <section className="card">
          <h3>What's working</h3>
          <ul className="small">
            {r.strengths.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </section>
      )}
      {r.positions.length > 0 && (
        <details className="card">
          <summary>
            <strong>Position by position</strong>
          </summary>
          <ul className="swing-notes small">
            {r.positions.map((p) => (
              <li key={p.p}>
                <strong>{p.p}</strong>
                <span>{p.note}</span>
                <span className={`cres ${p.verdict === 'good' ? 'good' : ''}`}>{MARK[p.verdict]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Filming tips={r.filming} />
      {r.cantTell && <p className="muted small">{r.cantTell}</p>}
      <p className="muted small">This is AI advice from still pictures, so it can be wrong. A lesson with a PGA professional is the best check.</p>
    </>
  )
}

const Filming = ({ tips }: { tips: string[] }) =>
  tips.length ? (
    <section className="card">
      <h3>Filming next time</h3>
      <ul className="small">
        {tips.map((f, i) => (
          <li key={i}>{f}</li>
        ))}
      </ul>
    </section>
  ) : null
