import { useEffect, useMemo, useState } from 'react'
import { roundGames, type TGroup, type TournamentSetup, type TPlayer, type TRound } from '../engine/tournament'
import { teeFor } from '../engine/handicap'
import type { Course, Gender, Prizes, Round } from '../engine/types'
import { today } from '../today'
import { backend, type Entries } from './backend'
import { forgetTournament } from './profile'
import { assemble, follow, key, newCode, newId, useEntries, writeMany, type Setup, type StoredPlayer } from './round'

/**
 * A tournament is stored like a round, as entries under its own code: this one, `p|<id>` for everyone in it
 * and `round|<id>` for each round. Scores live in the rounds, which are ordinary rounds with codes of their own.
 */
export const TOURNAMENT_HEAD = 'event'
export const tkey = {
  setup: TOURNAMENT_HEAD,
  player: (id: string) => `p|${id}`,
  round: (id: string) => `round|${id}`,
}

export interface Tournament {
  code: string
  setup: TournamentSetup
  /** In the order they were added. */
  players: TPlayer[]
  /** By date. */
  rounds: TRound[]
}

export function assembleTournament(code: string, e: Entries): Tournament | null {
  const setup = e[tkey.setup] as TournamentSetup | undefined
  if (!setup) return null
  const all = <T,>(kind: string) => Object.entries(e).flatMap(([k, v]) => (k.startsWith(`${kind}|`) && v ? [v as T] : []))
  return {
    code,
    setup,
    players: all<TPlayer>('p').sort((a, b) => a.joined - b.joined || a.id.localeCompare(b.id)),
    rounds: all<TRound>('round').sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created),
  }
}

export function useTournament(code: string) {
  const { entries, ...rest } = useEntries(code, tkey.setup)
  const tournament = useMemo(() => (entries ? assembleTournament(code, entries) : null), [code, entries])
  return { tournament, deleted: entries?.[tkey.setup] === null, ...rest }
}

/** Follows every round of a tournament live. */
export function useRounds(codes: string[]): Record<string, Round | null> {
  const [rounds, setRounds] = useState<Record<string, Round | null>>({})
  const list = codes.join(' ')
  useEffect(() => {
    const all = list ? list.split(' ') : []
    const live = all.map((code) => follow(code, key.setup, (e) => setRounds((r) => ({ ...r, [code]: assemble(code, e) })), () => {}))
    return () => live.forEach((f) => f.stop())
  }, [list])
  return rounds
}

export const hasStarted = (round: Round | null | undefined) =>
  Boolean(round && [...Object.values(round.scores), ...Object.values(round.teamScores)].some((line) => line.some((v) => v != null)))

export async function createTournament(setup: TournamentSetup, players: TPlayer[]): Promise<string> {
  const code = newCode()
  await writeMany(code, { [tkey.setup]: setup, ...Object.fromEntries(players.map((p) => [tkey.player(p.id), p])) })
  return code
}

export interface RoundPlan {
  date: string
  course: Course
  tee: string
  format?: TRound['format']
  matches?: TRound['matches']
  allowance?: number
  groups: TGroup[]
  prizes?: Prizes
}

/** Adds a round to a tournament, or changes one. Scores already in stay with the players who made them. */
export async function saveRound(t: Tournament, plan: RoundPlan, before?: { tr: TRound; round: Round | null }) {
  const { course, tee, ...rest } = plan
  const tr: TRound = {
    ...rest,
    id: before?.tr.id ?? newId(),
    code: before?.tr.code ?? newCode(),
    courseName: course.name,
    created: before?.tr.created ?? Date.now(),
  }
  const playing = tr.groups.flatMap((g) => g.players)
  const setup: Setup = {
    name: t.setup.name,
    date: tr.date,
    course,
    games: roundGames(t.setup.kind, t.setup.scoring, tr),
    groups: tr.groups.map((g, k) => ({ id: `g${k + 1}`, players: g.players, start: g.start })),
    createdBy: t.setup.createdBy,
    tournament: t.code,
    ...(tr.prizes ? { prizes: tr.prizes } : {}),
  }
  const entries: Entries = { [key.setup]: setup }
  const was = before?.round
  for (const id of playing) {
    const p = t.players.find((x) => x.id === id)!
    const old = was?.players.find((x) => x.id === id) as StoredPlayer | undefined
    // Keep the tees a player chose for themselves, unless the course or everyone's tees have changed.
    const keep = old && was!.course.id === course.id && old.tee !== mostUsedTee(was!)
    entries[key.player(id)] = { ...roundPlayer(p, keep ? old.tee : tee, old), ...(old && begun(was!, id) ? { handicapIndex: old.handicapIndex } : {}) }
  }
  for (const p of was?.players ?? []) if (!playing.includes(p.id)) entries[key.player(p.id)] = null
  await Promise.all([writeMany(tr.code, entries), writeMany(t.code, { [tkey.round(tr.id)]: tr })])
  return tr
}

const begun = (round: Round, pid: string) =>
  Object.entries({ ...round.scores, ...round.teamScores }).some(([id, line]) => id.split('+').includes(pid) && line.some((v) => v != null))

const roundPlayer = (p: TPlayer, tee: string, old?: StoredPlayer): StoredPlayer => ({
  ...old,
  id: p.id,
  name: p.name,
  handicapIndex: p.handicapIndex,
  gender: old?.gender ?? p.gender,
  tee,
  ...(p.profileId ? { profileId: p.profileId } : {}),
})

/** The tees most of a round's players are on. */
export function mostUsedTee(round: Round): string {
  const names = round.players.map((p) => teeFor(round.course, p).name)
  return [...new Set(names)].sort((a, b) => names.filter((n) => n === b).length - names.filter((n) => n === a).length)[0] ?? round.course.tees[0]?.name ?? ''
}

export async function removeRound(t: Tournament, tr: TRound) {
  await Promise.all([writeMany(t.code, { [tkey.round(tr.id)]: null }), writeMany(tr.code, { [key.setup]: null })])
}

/**
 * Deletes a tournament for everyone in it. Rounds nobody has scored go with it. A round with scores becomes an ordinary
 * round, so it stays in the players' own rounds and stats. Reads the server first, and fails without a signal, so scores
 * this phone hasn't seen yet are never lost.
 */
export async function deleteTournament(t: Tournament, rounds: Record<string, Round | null>) {
  const plan = await Promise.all(
    t.rounds.map(async ({ code }) => {
      const e = await backend.load(code)
      const setup = e?.[key.setup] as Setup | undefined
      if (!setup) return null
      const scored = hasStarted(assemble(code, e!)) || hasStarted(rounds[code])
      const alone = { ...setup }
      delete alone.tournament
      return { code, setup: scored ? alone : null }
    }),
  )
  await Promise.all([...plan.flatMap((r) => (r ? [writeMany(r.code, { [key.setup]: r.setup })] : [])), writeMany(t.code, { [tkey.setup]: null })])
  forgetTournament(t.code)
}

/**
 * Saves a player's details, and carries them into the rounds they're in.
 * A new handicap only counts in rounds that player hasn't started.
 */
export async function savePlayer(t: Tournament, p: TPlayer, rounds: Record<string, Round | null>) {
  const jobs = [writeMany(t.code, { [tkey.player(p.id)]: p })]
  for (const tr of t.rounds) {
    const round = rounds[tr.code]
    const old = round?.players.find((x) => x.id === p.id) as StoredPlayer | undefined
    if (!round || !old) continue
    const next = { ...roundPlayer(p, old.tee, old), ...(begun(round, p.id) ? { handicapIndex: old.handicapIndex } : {}) }
    if (JSON.stringify(next) !== JSON.stringify(old)) jobs.push(writeMany(tr.code, { [key.player(p.id)]: next }))
  }
  await Promise.all(jobs)
}

export const newTPlayer = (name: string, handicapIndex: number, gender: Gender, team: number | null, joined: number): TPlayer => ({ id: newId(), name, handicapIndex, gender, team, joined })

/** "Fri 7 May" */
export const dayText = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')

/** The round to show first: the next one today or later that isn't finished, else the last one. */
export function currentRound(rounds: TRound[], finished: (r: TRound) => boolean, now = today()): TRound | undefined {
  return rounds.find((r) => r.date >= now && !finished(r)) ?? rounds.at(-1)
}

/** The day or days a tournament covers. */
export function datesText(t: Tournament): string {
  const days = [...new Set(t.rounds.map((r) => r.date))]
  if (!days.length) return ''
  return days.length === 1 ? dayText(days[0]) : `${dayText(days[0])} to ${dayText(days[days.length - 1])}`
}
