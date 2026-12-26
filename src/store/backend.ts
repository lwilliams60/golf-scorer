import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type Entries = Record<string, unknown>
/** The server turned a write down, as opposed to not being reachable. Sending it again won't help on its own. */
export class Refused extends Error {}

export type Listener = (k: string, v: unknown) => void

/** Where rounds are stored and synced. Every piece of a round is one key/value "entry". */
export interface Backend {
  kind: 'local' | 'supabase'
  /** Everything stored under a code, or only what changed since a time. Null when nothing is there. */
  load(code: string, since?: Date): Promise<Entries | null>
  upsert(code: string, k: string, v: unknown): Promise<void>
  subscribe(code: string, cb: Listener): () => void
  /** Add something to a shared list. If it's already there, only the player who added it can change it. */
  addShared(code: string, k: string, v: unknown): Promise<void>
  /** Round codes a profile has played in. */
  roundsFor(profileId: string): Promise<string[]>
}

// ---------- Local (single device, for testing without a server) ----------
const LS_PREFIX = 'golf:round:'

function readLocal(code: string): Entries | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + code)
    return raw ? (JSON.parse(raw) as Entries) : null
  } catch {
    return null
  }
}

function writeLocal(code: string, e: Entries) {
  try {
    localStorage.setItem(LS_PREFIX + code, JSON.stringify(e))
  } catch {
    /* storage full or blocked */
  }
}

/** Keep a copy of a round on this phone, so it opens with no signal. Nothing is sent. */
export function keepCopy(code: string, e: Entries) {
  writeLocal(code, { ...readLocal(code), ...e })
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('golf-sync') : null

export const localBackend: Backend = {
  kind: 'local',
  async load(code) {
    return readLocal(code)
  },
  async upsert(code, k, v) {
    const e = readLocal(code) ?? {}
    e[k] = v
    writeLocal(code, e)
    channel?.postMessage({ code, k, v })
  },
  async addShared(code, k, v) {
    await localBackend.upsert(code, k, v)
  },
  subscribe(code, cb) {
    if (!channel) return () => {}
    const h = (ev: MessageEvent) => {
      if (ev.data?.code === code) cb(ev.data.k, ev.data.v)
    }
    channel.addEventListener('message', h)
    return () => channel.removeEventListener('message', h)
  },
  async roundsFor(profileId) {
    const out: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(LS_PREFIX)) continue
      const e = readLocal(key.slice(LS_PREFIX.length))
      if (e && Object.entries(e).some(([k, v]) => k.startsWith('p|') && (v as { profileId?: string })?.profileId === profileId))
        out.push(key.slice(LS_PREFIX.length))
    }
    return out
  },
}

// ---------- Supabase (live sync between phones) ----------
/** Round codes are what the app's 6-character codes look like; 'library' and 'share:…' are shared areas, not rounds. */
const isRoundCode = (code: string) => /^[A-Z0-9]{4,12}$/.test(code)

/** Weak signal can leave a request hanging. Give up after this long so the next try can go. */
const GIVE_UP_MS = 15_000
/** Supabase returns at most this many rows at a time. A 32-player round with stats has more. */
export const PAGE = 1000

function failed(error: { message: string }, status: number): Error {
  // 401 is an expired sign-in, which renews itself. 408 and 429 mean try later.
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status) ? new Refused(error.message) : new Error(error.message)
}

export function supabaseBackend(sb: SupabaseClient): Backend {
  // With accounts switched on (supabase/auth.sql), a signed-in player can only see rounds they have joined.
  // Knowing the code is what lets you join, so join before the first read or write of a round.
  const joined = new Map<string, Promise<void>>()
  const ensureJoined = (code: string): Promise<void> => {
    if (!isRoundCode(code)) return Promise.resolve()
    let p = joined.get(code)
    if (!p) {
      p = (async () => {
        const { data } = await sb.auth.getSession()
        if (!data.session) return
        const { error, status } = await sb.rpc('join_round', { p_code: code }).abortSignal(AbortSignal.timeout(GIVE_UP_MS))
        // Before auth.sql has been run the function doesn't exist; rounds are open then anyway.
        if (error && error.code !== 'PGRST202') throw failed(error, status)
      })()
      p.catch(() => joined.delete(code))
      joined.set(code, p)
    }
    return p
  }
  sb.auth.onAuthStateChange((e) => {
    if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') joined.clear()
  })

  return {
    kind: 'supabase',
    async load(code, since) {
      await ensureJoined(code)
      const out: Entries = {}
      let after = ''
      for (;;) {
        const rows = sb.from('entries').select('k,v').eq('code', code)
        const { data, error } = await (since ? rows.gt('updated_at', since.toISOString()) : rows)
          .gt('k', after)
          .order('k')
          .limit(PAGE)
          .abortSignal(AbortSignal.timeout(GIVE_UP_MS))
        if (error) throw error
        for (const r of data) out[r.k] = r.v
        if (data.length < PAGE) break
        after = data[data.length - 1].k
      }
      return Object.keys(out).length ? out : null
    },
    async upsert(code, k, v) {
      await ensureJoined(code)
      const { error, status } = await sb
        .from('entries')
        .upsert({ code, k, v, updated_at: new Date().toISOString() })
        .abortSignal(AbortSignal.timeout(GIVE_UP_MS))
      if (error) throw failed(error, status)
    },
    async addShared(code, k, v) {
      const row = { code, k, v, updated_at: new Date().toISOString() }
      const { error, status } = await sb.from('entries').upsert(row, { ignoreDuplicates: true }).abortSignal(AbortSignal.timeout(GIVE_UP_MS))
      if (error) throw failed(error, status)
      const me = (await sb.auth.getSession()).data.session?.user.id
      if (!me) return
      const own = await sb
        .from('entries')
        .update({ v, updated_at: row.updated_at })
        .eq('code', code)
        .eq('k', k)
        .eq('owner', me)
        .abortSignal(AbortSignal.timeout(GIVE_UP_MS))
      if (own.error) throw failed(own.error, own.status)
    },
    subscribe(code, cb) {
      let ch: ReturnType<SupabaseClient['channel']> | null = null
      let stopped = false
      // Live updates only reach players who have joined, so join first.
      ensureJoined(code)
        .catch(() => {})
        .then(() => {
          if (stopped) return
          ch = sb
            .channel(`round-${code}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'entries', filter: `code=eq.${code}` }, (payload) => {
              const row = payload.new as { k?: string; v?: unknown }
              if (row?.k) cb(row.k, row.v)
            })
            .subscribe()
        })
      return () => {
        stopped = true
        if (ch) sb.removeChannel(ch)
      }
    },
    async roundsFor(profileId) {
      const { data, error } = await sb.from('entries').select('code').like('k', 'p|%').eq('v->>profileId', profileId)
      if (error) throw error
      return [...new Set((data ?? []).map((r) => r.code as string))]
    },
  }
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** The shared Supabase client, or null in test mode. */
// PKCE keeps Google and Apple sign-in tokens out of the # part of the address, which the app uses for screens.
export const sb: SupabaseClient | null = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null
export const backend: Backend = sb ? supabaseBackend(sb) : localBackend
/** Address and key for calling Supabase Storage directly. */
export const storageUrl = (path: string) => ({ url: `${url}/storage/v1/${path}`, apikey: key ?? '' })

/** Headers for the app's own AI functions, which only answer signed-in players once accounts are on. */
export async function aiHeaders(): Promise<Record<string, string>> {
  const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined
  return { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }
}
