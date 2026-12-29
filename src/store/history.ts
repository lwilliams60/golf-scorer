import { backend, keepCopy, localBackend } from './backend'
import { assemble, write, type StoredPlayer } from './round'
import { TOURNAMENT_HEAD } from './tournament'
import { forgetTournament, myPlayerIn, myTournaments, recentRounds, removeRecent, setMyPlayerInTournament, type Profile } from './profile'
import { playingHandicap } from '../engine/handicap'
import { stablefordPoints } from '../engine/games'
import { moneyTotals, roundResults } from '../engine/settle'
import { roundFacts, type RoundFacts } from '../engine/stats'
import { GAME_LABELS } from '../engine/games'
import { missingScores, teamsOnly } from '../engine/finish'
import type { Round } from '../engine/types'

/** How many recent rounds the home snapshot and the stats page use by default. */
export const SNAPSHOT = 6

export interface MyRound {
  round: Round
  pid: string
  facts: RoundFacts
  points: number
  money: number
  games: string
  /** Rounds where teams play one ball have a team score instead of the player's own. */
  team?: { gross: number; holes: number }
}

export const hiddenKey = (profileId: string) => `hidden|${profileId}`

/** True while some holes of the round still have no score for this player. */
export const isUnfinished = (m: MyRound) => (m.team ? missingScores(m.round, [m.pid]).length > 0 : m.facts.holesPlayed < m.round.course.holes.length)
/** Has scores of the player's own, so it counts towards their stats. */
export const hasStats = (m: MyRound) => m.facts.holesPlayed > 0

/**
 * Delete a round from this player's rounds and stats. Other players in the round keep their copy,
 * so it is marked hidden for this player only, which also syncs to their other phones.
 */
export async function deleteMyRound(code: string, profileId: string) {
  removeRecent(code)
  await write(code, hiddenKey(profileId), true)
}

/** Longest the home and stats screens wait on the server before showing what this phone has. */
const SERVER_WAIT_MS = 8000

/** Resolve with the fallback if the promise is slow or fails, so a stalled connection never leaves a screen loading. */
function within<T>(p: Promise<T>, fallback: T, ms = SERVER_WAIT_MS): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      () => {
        clearTimeout(t)
        resolve(fallback)
      },
    )
  })
}

/** Rounds asked for at the same time. One by one is slow once there's a season of them. */
const AT_ONCE = 6

/** Rounds with scores of this player's own, for stats. Newest first. */
export const loadMyRounds = async (profile: Profile) => (await loadAllRounds(profile)).filter(hasStats)

/** Every round this player has been in, started or not, newest first, from this phone and the server. */
export async function loadAllRounds(profile: Profile): Promise<MyRound[]> {
  let codes = recentRounds().map((r) => r.code)
  codes = [...new Set([...codes, ...(await within(backend.roundsFor(profile.id), [] as string[]))])]
  const out: MyRound[] = []
  const next = codes.values()
  const worker = async () => {
    for (const code of next) {
      try {
        const m = await loadOne(code, profile)
        if (m) out.push(m)
      } catch (err) {
        // One damaged or half-written round must not stop the rest from showing.
        console.warn(`Skipped round ${code}`, err)
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
  return out.sort((a, b) => (b.round.date ?? '').localeCompare(a.round.date ?? '') || codes.indexOf(a.round.code) - codes.indexOf(b.round.code))
}

async function loadOne(code: string, profile: Profile): Promise<MyRound | null> {
  let e = await localBackend.load(code)
  if (backend.kind !== 'local') e = (await within(backend.load(code), null)) ?? e
  if (e?.[hiddenKey(profile.id)]) return null
  if (e?.[TOURNAMENT_HEAD]) {
    // A tournament joined on another phone: list it here too.
    const mine = Object.entries(e).find(([k, v]) => k.startsWith('p|') && (v as StoredPlayer | null)?.profileId === profile.id)
    if (mine && !myTournaments().includes(code)) setMyPlayerInTournament(code, mine[0].slice(2))
    return null
  }
  if (e?.[TOURNAMENT_HEAD] === null) {
    // The organiser deleted it, so take it off this phone's list as well.
    keepCopy(code, { [TOURNAMENT_HEAD]: null })
    forgetTournament(code)
    return null
  }
  const round = e ? assemble(code, e) : null
  if (!round) return null
  const pid = (round.players as StoredPlayer[]).find((p) => p.profileId === profile.id)?.id ?? myPlayerIn(code)
  if (!pid || !round.players.some((p) => p.id === pid)) return null
  const facts = roundFacts(round, pid)
  const teamId = teamsOnly(round)?.find((t) => t.includes(pid))?.join('+')
  const line = teamId ? (round.teamScores[teamId] ?? []).filter((v) => v != null) : []
  const team = teamId ? { gross: line.reduce<number>((s, v) => s + v!, 0), holes: line.length } : undefined
  const p = round.players.find((x) => x.id === pid)!
  const game = round.games.find((g) => g.type === 'stableford')
  const ph = playingHandicap(round.course, p, game?.allowance ?? 1, game?.exact)
  const points = round.course.holes.reduce((s, _, i) => s + (stablefordPoints(round, pid, i, ph) ?? 0), 0)
  let money = 0
  try {
    money = moneyTotals(roundResults(round))[pid] ?? 0
  } catch {
    /* incomplete game setup */
  }
  const games = [...new Set(round.games.map((g) => GAME_LABELS[g.type]))].join(', ')
  return { round, pid, facts, points, money, games, ...(team ? { team } : {}) }
}
