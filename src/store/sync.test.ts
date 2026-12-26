import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store: Record<string, string> = {}
let full = false
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error('Quota')
    store[k] = v
  },
  removeItem: (k: string) => delete store[k],
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() {
    return Object.keys(store).length
  },
})

const upsert = vi.fn<(code: string, k: string, v: unknown) => Promise<void>>()
vi.mock('./backend', async (real) => {
  const m = await real<typeof import('./backend')>()
  return { ...m, backend: { ...m.localBackend, kind: 'supabase', upsert } }
})
const { Refused, supabaseBackend, PAGE } = await import('./backend')
const { pendingCount, write } = await import('./round')
const { claimPhone } = await import('./phone')

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  full = false
  upsert.mockReset().mockResolvedValue(undefined)
})

describe('sending scores', () => {
  it('carries on with other rounds when the server turns one down', async () => {
    upsert.mockImplementation(async (code) => {
      if (code === 'BADONE') throw new Refused('no')
    })
    await write('BADONE', 's|a|0', 4)
    await write('GOODIE', 's|a|0', 5)
    expect(upsert).toHaveBeenCalledWith('GOODIE', 's|a|0', 5)
    // The refused one is kept, not lost.
    expect(pendingCount()).toBe(1)
  })
  it('stops at the first sign of no signal', async () => {
    upsert.mockRejectedValue(new Error('offline'))
    await write('AAAAAA', 's|a|0', 4)
    upsert.mockClear()
    await write('BBBBBB', 's|a|0', 5)
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(pendingCount()).toBe(2)
  })
  it("still sends a score when the phone's storage is full", async () => {
    full = true
    await write('AAAAAA', 's|a|0', 4)
    expect(upsert).toHaveBeenCalledWith('AAAAAA', 's|a|0', 4)
    expect(pendingCount()).toBe(0)
  })
})

describe('loading a big round', () => {
  it('reads past the 1,000 rows Supabase returns at a time', async () => {
    const rows = Array.from({ length: PAGE * 2 + 5 }, (_, i) => ({ k: `s|${String(i).padStart(5, '0')}`, v: i }))
    let after = ''
    let since = ''
    const q = {
      select: () => q,
      eq: () => q,
      gt: (col: string, k: string) => {
        if (col === 'updated_at') since = k
        else after = k
        return q
      },
      order: () => q,
      limit: () => q,
      abortSignal: async () => ({ data: rows.filter((r) => r.k > after).slice(0, PAGE), error: null }),
    }
    const sb = { from: () => q, auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => {} } }
    const got = await supabaseBackend(sb as unknown as SupabaseClient).load('ABC123')
    expect(Object.keys(got!)).toHaveLength(rows.length)
    expect(since).toBe('')
    // The regular check asks only for what has changed.
    after = ''
    await supabaseBackend(sb as unknown as SupabaseClient).load('ABC123', new Date('2027-05-07T10:00:00Z'))
    expect(since).toBe('2027-05-07T10:00:00.000Z')
  })
})

describe('two players sharing a phone', () => {
  it("puts one player's details aside and brings them back", () => {
    store['golf:profile'] = 'luke'
    store['golf:me:ABC123'] = 'p1'
    store['golf:queue'] = 'waiting'
    expect(claimPhone('u1')).toBe(false)
    expect(claimPhone('u2')).toBe(true)
    expect(store['golf:profile']).toBeUndefined()
    expect(store['golf:me:ABC123']).toBeUndefined()
    expect(store['golf:queue']).toBe('waiting')
    store['golf:profile'] = 'sam'
    expect(claimPhone('u1')).toBe(true)
    expect(store['golf:profile']).toBe('luke')
    expect(store['golf:me:ABC123']).toBe('p1')
  })
})
