/** Photos and videos kept on this phone: clips waiting to send, and every clip when the app runs in test mode. */
import type { Clip } from '../engine/types'

export interface Waiting {
  id: string
  code: string
  clip: Clip
  media: Blob
  thumb: Blob
}

/** Stored as raw bytes because some iPhones lose Blobs kept in IndexedDB. */
interface Bytes {
  type: string
  data: ArrayBuffer
}
interface StoredWaiting {
  id: string
  code: string
  clip: Clip
  media: Bytes
  thumb: Bytes
}

let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('golf-clips', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('outbox', { keyPath: 'id' })
      req.result.createObjectStore('files')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }).catch((e) => {
    db = null
    throw e
  })
  return db
}

async function run<T>(store: 'outbox' | 'files', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open()
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode)
    const req = f(tx.objectStore(store))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

const pack = async (b: Blob): Promise<Bytes> => ({ type: b.type, data: await b.arrayBuffer() })
const unpack = (b: Bytes) => new Blob([b.data], { type: b.type })

export async function addWaiting(w: Waiting) {
  const row: StoredWaiting = { ...w, media: await pack(w.media), thumb: await pack(w.thumb) }
  await run('outbox', 'readwrite', (s) => s.put(row))
}
export async function listWaiting(): Promise<Waiting[]> {
  const rows = (await run('outbox', 'readonly', (s) => s.getAll())) as StoredWaiting[]
  return rows.map((r) => ({ ...r, media: unpack(r.media), thumb: unpack(r.thumb) })).sort((a, b) => a.clip.at - b.clip.at)
}
export const dropWaiting = (id: string) => run('outbox', 'readwrite', (s) => s.delete(id))
export const clearWaiting = () => run('outbox', 'readwrite', (s) => s.clear())

export async function putFile(path: string, b: Blob) {
  const row = await pack(b)
  await run('files', 'readwrite', (s) => s.put(row, path))
}
export async function getFile(path: string): Promise<Blob | null> {
  const row = (await run('files', 'readonly', (s) => s.get(path))) as Bytes | undefined
  return row ? unpack(row) : null
}
export const dropFile = (path: string) => run('files', 'readwrite', (s) => s.delete(path))
