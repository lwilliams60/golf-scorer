import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Clip } from '../engine/types'
import { sb, storageUrl } from './backend'
import { key, writeAndShow } from './round'
import { loadProfile } from './profile'
import { addWaiting, clearWaiting, dropFile, dropWaiting, getFile, listWaiting, putFile, type Waiting } from './clipFiles'

const BUCKET = 'clips'
/** Clips are private to a round, which needs accounts. In test mode they stay on this phone. */
export const clipsOn = !sb || Boolean(import.meta.env.VITE_SIGNIN || import.meta.env.VITE_PHONE_SIGNIN)

export const mediaPath = (code: string, c: Clip) => `${code}/${c.id}.${c.ext}`
export const thumbPath = (code: string, c: Clip) => `${code}/${c.id}-small.jpg`

// ---------- Sending ----------
export interface Sending {
  id: string
  code: string
  clip: Clip
  thumbUrl: string
  /** 0 to 1 */
  progress: number
  /** Set when the server turned the clip down, as opposed to having no signal. */
  problem?: string
}

let sending: Sending[] = []
const listeners = new Set<() => void>()
function update(next: Sending[]) {
  sending = next
  listeners.forEach((f) => f())
}
const patch = (id: string, p: Partial<Sending>) => update(sending.map((s) => (s.id === id ? { ...s, ...p } : s)))
function track(w: Waiting) {
  if (sending.some((s) => s.id === w.id)) return
  update([...sending, { id: w.id, code: w.code, clip: w.clip, thumbUrl: URL.createObjectURL(w.thumb), progress: 0 }])
}
function untrack(id: string) {
  const s = sending.find((x) => x.id === id)
  if (!s) return
  update(sending.filter((x) => x.id !== id))
  URL.revokeObjectURL(s.thumbUrl)
}

/** Clips from this phone still on their way for a round. */
export function useSending(code: string): Sending[] {
  const all = useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => sending,
  )
  return all.filter((s) => s.code === code)
}

class Refused extends Error {}

/** Upload with progress, which the Supabase library doesn't report. */
async function upload(path: string, body: Blob, onProgress?: (p: number) => void): Promise<void> {
  const { data } = await sb!.auth.getSession()
  if (!data.session) throw new Error('Signed out')
  const { url, apikey } = storageUrl(`object/${BUCKET}/${path}`)
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', url)
    x.setRequestHeader('authorization', `Bearer ${data.session!.access_token}`)
    x.setRequestHeader('apikey', apikey)
    x.setRequestHeader('content-type', body.type)
    x.setRequestHeader('cache-control', 'max-age=31536000')
    // A stalled connection must not block the clips behind it.
    x.timeout = 300_000
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    x.onload = () => {
      if (x.status < 300) return resolve()
      // An earlier try got through but the reply was lost.
      if (x.status === 409 || /Duplicate/i.test(x.responseText)) return resolve()
      const wait = x.status >= 500 || x.status === 401 || x.status === 408 || x.status === 429 || /jwt|exp/i.test(x.responseText)
      reject(wait ? new Error(`Upload ${x.status}`) : new Refused(x.responseText))
    }
    x.onerror = () => reject(new Error('No signal'))
    x.ontimeout = () => reject(new Error('Too slow'))
    x.send(body)
  })
}

let flushing = false
/** Send everything waiting, oldest first. Stops at the first sign of no signal and picks up again later. */
export async function sendClips() {
  if (flushing) return
  flushing = true
  try {
    const me = loadProfile()?.id
    const tried = new Set<string>()
    for (;;) {
      const all = (await listWaiting()).filter((w) => w.clip.owner === me)
      all.forEach(track)
      const w = all.find((x) => !tried.has(x.id))
      if (!w) return
      tried.add(w.id)
      try {
        if (sb) {
          await upload(thumbPath(w.code, w.clip), w.thumb)
          await upload(mediaPath(w.code, w.clip), w.media, (p) => patch(w.id, { progress: p }))
        } else {
          await putFile(thumbPath(w.code, w.clip), w.thumb)
          await putFile(mediaPath(w.code, w.clip), w.media)
        }
      } catch (e) {
        patch(w.id, { progress: 0, problem: e instanceof Refused ? "This clip couldn't be sent." : undefined })
        if (e instanceof Refused) continue
        return
      }
      // Cancelled while it was going up: take it back down instead of showing it.
      if (!(await listWaiting()).some((x) => x.id === w.id)) {
        await removeFiles(w.code, w.clip).catch(() => {})
        continue
      }
      // Only now do the other players hear about it, so nobody sees a clip that won't play.
      await writeAndShow(w.code, key.clip(w.id), w.clip)
      await dropWaiting(w.id)
      untrack(w.id)
    }
  } catch (e) {
    console.warn('Clips are waiting', e)
  } finally {
    flushing = false
  }
}

export async function shareClip(code: string, clip: Clip, media: Blob, thumb: Blob) {
  const w: Waiting = { id: clip.id, code, clip, media, thumb }
  await addWaiting(w)
  track(w)
  void sendClips()
}

export async function cancelSending(id: string) {
  await dropWaiting(id)
  untrack(id)
}

/** Keep trying in the background for as long as the app is open. */
export function startSending() {
  if (!clipsOn || typeof indexedDB === 'undefined') return () => {}
  void sendClips()
  const again = () => void (document.visibilityState === 'visible' && sendClips())
  const t = setInterval(() => sending.length > 0 && again(), 15_000)
  window.addEventListener('online', again)
  document.addEventListener('visibilitychange', again)
  return () => {
    clearInterval(t)
    window.removeEventListener('online', again)
    document.removeEventListener('visibilitychange', again)
  }
}

// ---------- Removing ----------
async function removeFiles(code: string, clip: Clip) {
  const paths = [mediaPath(code, clip), thumbPath(code, clip)]
  if (!sb) {
    await Promise.all(paths.map(dropFile))
    return
  }
  const { error } = await sb.storage.from(BUCKET).remove(paths)
  if (error) throw error
}

/** Deletes the files first, so a clip never disappears from the app while still being stored. */
export async function removeClip(code: string, clip: Clip) {
  await removeFiles(code, clip)
  await writeAndShow(code, key.clip(clip.id), null)
}

/** Everything this player has shared, for when they delete their account. */
export async function removeMyClips(profileId: string) {
  await clearWaiting().catch(() => {})
  if (!sb || !clipsOn) return
  const { data, error } = await sb.from('entries').select('code,v').like('k', 'clip|%').eq('v->>owner', profileId)
  if (error) throw error
  for (const row of data ?? []) await removeClip(row.code as string, row.v as Clip)
}

// ---------- Watching ----------
const LINK_SECS = 6 * 3600
const links = new Map<string, { url: Promise<string>; until: number }>()

let asking: { path: string; ok: (url: string) => void; fail: (e: unknown) => void }[] = []
/** Asks for all the links a screen needs in one request. */
function signedUrl(path: string): Promise<string> {
  return new Promise((ok, fail) => {
    asking.push({ path, ok, fail })
    if (asking.length > 1) return
    setTimeout(async () => {
      const batch = asking
      asking = []
      try {
        const { data, error } = await sb!.storage.from(BUCKET).createSignedUrls(batch.map((b) => b.path), LINK_SECS)
        if (error) throw error
        for (const b of batch) {
          const url = data.find((d) => d.path === b.path)?.signedUrl
          if (url) b.ok(url)
          else b.fail(new Error('Clip not found'))
        }
      } catch (e) {
        batch.forEach((b) => b.fail(e))
      }
    }, 10)
  })
}

async function localUrl(path: string) {
  const b = await getFile(path)
  if (!b) throw new Error('Clip not on this phone')
  return URL.createObjectURL(b)
}

/** A private link to a clip, reused so the phone's own cache saves downloading it twice. */
export function clipUrl(path: string): Promise<string> {
  const have = links.get(path)
  if (have && have.until > Date.now()) return have.url
  const url = sb ? signedUrl(path) : localUrl(path)
  links.set(path, { url, until: sb ? Date.now() + (LINK_SECS - 600) * 1000 : Infinity })
  url.catch(() => links.delete(path))
  return url
}

/** null while loading, '' if it can't be loaded. `retry` changes to ask again. */
export function useClipUrl(path: string, retry = 0): string | null {
  const [got, setGot] = useState<{ path: string; retry: number; url: string } | null>(null)
  useEffect(() => {
    let alive = true
    clipUrl(path).then(
      (url) => alive && setGot({ path, retry, url }),
      () => alive && setGot({ path, retry, url: '' }),
    )
    return () => {
      alive = false
    }
  }, [path, retry])
  return got?.path === path && got.retry === retry ? got.url : null
}
