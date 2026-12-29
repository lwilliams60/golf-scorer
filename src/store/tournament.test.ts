import { beforeEach, describe, expect, it, vi } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import type { TPlayer } from '../engine/tournament'
import type { Course } from '../engine/types'

const store: Record<string, string> = {}
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => void (store[k] = v),
  removeItem: (k: string) => delete store[k],
})
vi.stubGlobal('window', { dispatchEvent: () => true })
const { localBackend } = await import('./backend')
const { assemble, write } = await import('./round')
const { assembleTournament, createTournament, currentRound, deleteTournament, removeRound, savePlayer, saveRound } = await import('./tournament')

const course: Course = { id: 'nc', ...courseJson } as Course
const mk = (id: string, team: number): TPlayer => ({ id, name: id, handicapIndex: 10, gender: 'm', team, joined: 0 })
const get = async (code: string) => assembleTournament(code, (await localBackend.load(code))!)!
const roundOf = async (code: string) => assemble(code, (await localBackend.load(code))!)

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
})

async function cup() {
  const players = [mk('a1', 0), mk('a2', 0), mk('b1', 1), mk('b2', 1)]
  const code = await createTournament({ name: 'Cup', kind: 'cup', teams: ['A', 'B'], createdBy: 'a1' }, players)
  const plan = { date: '2027-05-07', course, tee: 'Black', format: 'singles' as const, matches: [{ a: ['a1'], b: ['b1'] }], groups: [{ players: ['a1', 'b1'], start: 9 }] }
  const tr = await saveRound(await get(code), plan)
  return { code, plan, tr }
}

describe('tournament rounds', () => {
  it('makes an ordinary round that knows its tournament and starting hole', async () => {
    const { code, tr } = await cup()
    const round = (await roundOf(tr.code))!
    expect(round).toMatchObject({ name: 'Cup', tournament: code, createdBy: 'a1' })
    expect(round.groups).toEqual([{ id: 'g1', players: ['a1', 'b1'], start: 9, scorer: null }])
    expect(round.games.map((g) => [g.type, g.players])).toEqual([['match', ['a1', 'b1']]])
    expect((await get(code)).rounds).toEqual([tr])
  })
  it('swaps players without losing scores, and drops whoever is out', async () => {
    const { code, plan, tr } = await cup()
    await write(tr.code, 's|a1|9', 4)
    const changed = { ...plan, matches: [{ a: ['a1'], b: ['b2'] }], groups: [{ players: ['a1', 'b2'], start: 0 }] }
    await saveRound(await get(code), changed, { tr, round: await roundOf(tr.code) })
    const round = (await roundOf(tr.code))!
    expect(round.players.map((p) => p.id)).toEqual(['a1', 'b2'])
    expect(round.scores.a1[9]).toBe(4)
    expect((await get(code)).rounds).toHaveLength(1)
  })
  it("carries a player's changes into rounds, but not a new handicap once they have scores", async () => {
    const { code, tr } = await cup()
    await write(tr.code, 's|a1|9', 4)
    const t = await get(code)
    const rounds = { [tr.code]: await roundOf(tr.code) }
    await savePlayer(t, { ...mk('a1', 0), name: 'Ann', handicapIndex: 20, profileId: 'me' }, rounds)
    await savePlayer(t, { ...mk('b1', 1), handicapIndex: 20 }, rounds)
    const [ann, b1] = (await roundOf(tr.code))!.players
    expect(ann).toMatchObject({ name: 'Ann', handicapIndex: 10, profileId: 'me' })
    expect(b1.handicapIndex).toBe(20)
  })
  it('deletes a round from both places', async () => {
    const { code, tr } = await cup()
    await removeRound(await get(code), tr)
    expect((await get(code)).rounds).toEqual([])
    expect(await roundOf(tr.code)).toBeNull()
  })
  it('deletes a tournament, keeping only the rounds with scores', async () => {
    const { code, plan, tr } = await cup()
    const played = await saveRound(await get(code), plan)
    await write(played.code, 's|a1|9', 4)
    await deleteTournament(await get(code), {})
    expect(assembleTournament(code, (await localBackend.load(code))!)).toBeNull()
    expect(await roundOf(tr.code)).toBeNull()
    const kept = (await roundOf(played.code))!
    expect(kept.scores.a1[9]).toBe(4)
    expect(kept.tournament).toBeUndefined()
  })
  it('deletes nothing when the server cannot be reached', async () => {
    const { code, tr } = await cup()
    const t = await get(code)
    vi.spyOn(localBackend, 'load').mockRejectedValueOnce(new Error('no signal'))
    await expect(deleteTournament(t, {})).rejects.toThrow()
    expect((await get(code)).rounds).toEqual([tr])
    expect(await roundOf(tr.code)).not.toBeNull()
  })
  it('shows the next round that is not finished', async () => {
    const r = (id: string, date: string) => ({ id, code: id, date, courseName: '', groups: [], created: 0 })
    const [am, pm, sun] = [r('am', '2027-05-08'), r('pm', '2027-05-08'), r('sun', '2027-05-09')]
    const at = (done: string[], day: string) => currentRound([am, pm, sun], (x) => done.includes(x.id), day)?.id
    expect([at([], '2027-05-08'), at(['am'], '2027-05-08'), at(['am'], '2027-05-09'), at(['am', 'pm', 'sun'], '2027-05-20')]).toEqual(['am', 'pm', 'sun', 'sun'])
  })
})
