/** Gets photos and videos small enough to send from a golf course. Loaded only when someone adds a clip. */
import { ALL_FORMATS, BlobSource, BufferTarget, canEncodeAudio, CanvasSink, Conversion, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output } from 'mediabunny'
import { MAX_SECS } from '../engine/scoreName'

/** Matches the limit on the clips store in supabase/clips.sql. */
const MAX_BYTES = 25 * 1024 * 1024
const LONG_SIDE = 1280

export interface Ready {
  media: Blob
  thumb: Blob
  ext: string
  secs?: number
}

const inputFor = (file: Blob) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

function canvasOf(src: CanvasImageSource, w: number, h: number, longSide: number) {
  const f = Math.min(1, longSide / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * f)
  c.height = Math.round(h * f)
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
  return c
}
const jpeg = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/jpeg', q))

export async function preparePhoto(file: Blob): Promise<Ready> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const { naturalWidth: w, naturalHeight: h } = img
    return { media: await jpeg(canvasOf(img, w, h, 1600), 0.82), thumb: await jpeg(canvasOf(img, w, h, 480), 0.7), ext: 'jpg' }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function shrink(file: Blob, start: number, onProgress: (p: number) => void): Promise<Blob> {
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9'], { width: LONG_SIDE, height: 720 })
  if (!codec) throw new Error('This phone cannot shrink video')
  const aac = await canEncodeAudio('aac')
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const conversion = await Conversion.init({
    input: inputFor(file),
    output,
    tracks: 'primary',
    trim: { start, end: start + MAX_SECS },
    video: async (track) => {
      const w = await track.getDisplayWidth()
      const h = await track.getDisplayHeight()
      const f = Math.min(1, LONG_SIDE / Math.max(w, h))
      return { width: even(w * f), height: even(h * f), fit: 'contain', codec, bitrate: 2_000_000, frameRate: 30 }
    },
    audio: aac ? { codec: 'aac', bitrate: 96_000 } : {},
  })
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) throw new Error('Cannot read this video')
  conversion.onProgress = (p) => onProgress(p)
  await conversion.execute()
  return new Blob([output.target.buffer!], { type: 'video/mp4' })
}

async function frameWith(file: Blob, at: number): Promise<Blob> {
  const track = await inputFor(file).getPrimaryVideoTrack()
  if (!track) throw new Error('No video')
  const first = await track.getFirstTimestamp()
  const got = await new CanvasSink(track).getCanvas(first + at)
  if (!got) throw new Error('No picture')
  return jpeg(canvasOf(got.canvas, got.canvas.width, got.canvas.height, 480), 0.7)
}

/** For phones that can play the video but not take it apart. */
function frameFromPlayer(file: Blob, at: number): Promise<Blob> {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  return new Promise<Blob>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('No picture')), 8000)
    v.onloadeddata = () => (v.currentTime = at || 0.05)
    v.onseeked = () => {
      clearTimeout(t)
      jpeg(canvasOf(v, v.videoWidth, v.videoHeight, 480), 0.7).then(resolve, reject)
    }
    v.onerror = () => {
      clearTimeout(t)
      reject(new Error('Cannot read this video'))
    }
    v.src = url
  }).finally(() => URL.revokeObjectURL(url))
}

export async function videoSecs(file: Blob): Promise<number> {
  try {
    const input = inputFor(file)
    return (await input.computeDuration()) - Math.max(0, await input.getFirstTimestamp())
  } catch {
    return 0
  }
}

export async function prepareVideo(file: Blob, start: number, onProgress: (p: number) => void): Promise<Ready> {
  const full = await videoSecs(file)
  let media: Blob
  let ext = 'mp4'
  try {
    media = await shrink(file, start, onProgress)
  } catch (e) {
    // Some older phones can't shrink video. Short clips still go as they are.
    const type = file.type.split(';')[0]
    const known: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
    if (!known[type] || full === 0 || full > MAX_SECS + 1 || file.size > MAX_BYTES) throw e
    media = new Blob([file], { type })
    ext = known[type]
  }
  const secs = Math.min(MAX_SECS, (await videoSecs(media)) || full)
  // A little way in, as the first frame is often a blur.
  const at = Math.min(1, secs / 3)
  const thumb = await frameWith(media, at).catch(() => frameFromPlayer(media, at))
  return { media, thumb, ext, secs }
}
