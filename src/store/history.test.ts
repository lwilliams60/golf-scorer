import { beforeEach, describe, expect, it, vi } from 'vitest'

const store: Record<string, string> = {}
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => (store[k] = v),
  removeItem: (k: string) => delete store[k],
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() {
    return Object.keys(store).length
  },
})

const never = () => new Promise<never>(() => {})
vi.mock('./backend', () => ({
  Refused: class extends Error {},
  localBackend: { kind: 'local', load: async () => null, upsert: async () => {}, subscribe: () => () => {}, roundsFor: async () => [] },
  backend: { kind: 'supabase', load: () => never(), upsert: async () => {}, subscribe: () => () => {}, roundsFor: () => never() },
}))

describe('loadMyRounds', () => {
  beforeEach(() => vi.useFakeTimers())

  it('finishes even when the server never answers', async () => {
    const { loadMyRounds } = await import('./history')
    store['golf:recent'] = JSON.stringify([{ code: 'ABC123', name: 'x', date: '2026-12-01' }])
    const p = loadMyRounds({ id: 'me', name: 'Luke', handicapIndex: 6, gender: 'm' })
    await vi.advanceTimersByTimeAsync(20000)
    await expect(p).resolves.toEqual([])
  })
})
