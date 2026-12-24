/**
 * Reads a swing video on the phone: steps through its frames and follows the golfer's body in them.
 * The video itself never leaves the phone. Loaded only when someone adds a swing.
 */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
// Version 1 and later of this package reports usage to Google, so package.json pins the last one that doesn't.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny'
import modelPath from '../assets/pose_landmarker_lite.task?url'
import { findPositions, type Body, type Pt, type Tracked } from '../engine/swing'

/** Long enough for a slow-motion swing with some standing around. */
export const MAX_SWING_SECS = 60

export interface SwingVideo {
  secs: number
  fps: number
  width: number
  height: number
  /** Frames at these times, in order. */
  frames(times: number[]): AsyncGenerator<{ t: number; image: HTMLCanvasElement | OffscreenCanvas | HTMLVideoElement }>
  close(): void
}

export async function openSwing(file: Blob): Promise<SwingVideo> {
  try {
    return await openDecoded(file)
  } catch (e) {
    console.warn('Reading the swing with the video player instead', e)
    return openPlayer(file)
  }
}

async function openDecoded(file: Blob): Promise<SwingVideo> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) throw new Error('Cannot decode this video')
  const first = await track.getFirstTimestamp()
  const secs = (await track.computeDuration()) - first
  const { averagePacketRate: fps } = await track.computePacketStats(200)
  const sink = new CanvasSink(track, { poolSize: 2 })
  return {
    secs,
    fps,
    width: await track.getDisplayWidth(),
    height: await track.getDisplayHeight(),
    async *frames(times) {
      let i = 0
      for await (const f of sink.canvasesAtTimestamps(times.map((t) => first + t))) {
        const t = times[i++]
        if (f) yield { t, image: f.canvas }
      }
    },
    close: () => input.dispose(),
  }
}

/** For phones that can play the video but not take it apart. Slower, and it can't tell the frame rate. */
async function openPlayer(file: Blob): Promise<SwingVideo> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  const once = (ev: 'loadeddata' | 'seeked', act: () => void) =>
    new Promise<void>((resolve, reject) => {
      const done = (f: () => void) => {
        clearTimeout(timer)
        v.removeEventListener(ev, ok)
        v.removeEventListener('error', bad)
        f()
      }
      const ok = () => done(resolve)
      const bad = () => done(() => reject(new Error('Cannot read this video')))
      const timer = setTimeout(bad, 8000)
      v.addEventListener(ev, ok)
      v.addEventListener('error', bad)
      act()
    })
  try {
    await once('loadeddata', () => (v.src = url))
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
  return {
    secs: v.duration,
    fps: 30,
    width: v.videoWidth,
    height: v.videoHeight,
    async *frames(times) {
      for (const t of times) {
        // Half a frame in, so rounding never lands on the frame before.
        const to = Math.min(t + 1 / 60, v.duration)
        if (Math.abs(v.currentTime - to) > 1e-4) await once('seeked', () => (v.currentTime = to))
        yield { t, image: v }
      }
    },
    close: () => {
      v.removeAttribute('src')
      URL.revokeObjectURL(url)
    },
  }
}

export interface Tracker {
  body(image: TexImageSource): Body | null
  close(): void
}

export async function loadTracker(): Promise<Tracker> {
  if (!(await FilesetResolver.isSimdSupported())) throw new Error('This phone is too old to follow a swing')
  const pose = await PoseLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    { baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 },
  )
  let clock = 0
  return {
    body(image) {
      // Only the order matters to the tracker, and it refuses to go backwards.
      const r = pose.detectForVideo(image, (clock += 33))
      const l = r.landmarks[0]
      if (!l) return null
      const p = (i: number): Pt => ({ x: l[i].x, y: l[i].y, seen: l[i].visibility ?? 1 })
      return {
        nose: p(0),
        shoulders: [p(11), p(12)],
        elbows: [p(13), p(14)],
        wrists: [p(15), p(16)],
        hips: [p(23), p(24)],
        knees: [p(25), p(26)],
        ankles: [p(27), p(28)],
        feet: [p(31), p(32)],
      }
    },
    close: () => pose.close(),
  }
}

/** A still small enough to send. Drawing it afresh leaves out everything else in the file, such as where it was filmed. */
export function still(image: CanvasImageSource, w: number, h: number, longSide: number): HTMLCanvasElement {
  const k = Math.min(1, longSide / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height)
  return c
}

export interface Analysed {
  video: SwingVideo
  track: Tracked[]
  /** Null when no full swing was found. */
  times: number[] | null
}

const grid = (from: number, to: number, step: number) => {
  const out: number[] = []
  for (let t = from; t <= to; t += step) out.push(t)
  return out
}

/** Follows the golfer through the video: quickly over the whole of it, then closely through the swing. */
export async function analyse(file: Blob, onProgress: (p: number) => void, stopped: () => boolean): Promise<Analysed> {
  const video = await openSwing(file)
  let tracker: Tracker | null = null
  try {
    if (!Number.isFinite(video.secs) || video.secs <= 0) throw new Error('Cannot read this video')
    if (video.secs > MAX_SWING_SECS + 1) throw new TooLong()
    tracker = await loadTracker()
    const frame = 1 / video.fps
    const last = Math.max(0, video.secs - frame)
    const track: Tracked[] = []
    const follow = async (times: number[], from: number, to: number) => {
      const got: Tracked[] = []
      let n = 0
      for await (const { t, image } of video.frames(times)) {
        if (stopped()) throw new Stopped()
        const body = tracker!.body(image)
        if (body) got.push({ t, body })
        onProgress(from + ((to - from) * ++n) / times.length)
        // Let the screen update between frames.
        if (n % 4 === 0) await new Promise((r) => setTimeout(r))
      }
      return got
    }

    const coarse = Math.max(frame, video.secs / 240)
    track.push(...(await follow(grid(0, last, coarse), 0, 0.65)))
    let times = findPositions(track)?.times ?? null
    if (times && coarse > frame * 1.5) {
      const from = Math.max(0, times[3] - (times[6] - times[3]) * 0.5)
      const to = Math.min(last, times[8] + coarse)
      const close = await follow(grid(from, to, Math.max(frame, (to - from) / 160)), 0.65, 1)
      const both = [...track.filter((f) => f.t < from || f.t > to), ...close].sort((a, b) => a.t - b.t)
      const finer = findPositions(both)
      if (finer) {
        times = finer.times
        track.splice(0, track.length, ...both)
      }
    }
    onProgress(1)
    return { video, track, times: times && times.map((t) => Math.min(last, Math.max(0, Math.round(t * video.fps) / video.fps))) }
  } catch (e) {
    video.close()
    throw e
  } finally {
    tracker?.close()
  }
}

export class TooLong extends Error {}
export class Stopped extends Error {}
