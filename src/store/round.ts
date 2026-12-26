import { useCallback, useEffect, useRef, useState } from 'react'
import type { Clip, ClipReactions, ContestType, Course, GameConfig, HoleStats, Player, Prizes, Reaction, Round, WolfChoice } from '../engine/types'
import { backend, keepCopy, localBackend, Refused, type Entries } from './backend'
import { expandGames, placeGroups, type GameTemplate } from '../engine/groups'

export interface Setup {
  name: string
  date: string
  course: Course
  games: GameConfig[]
  groups: { id: string; players: string[]; start?: number }[]
  createdBy: string
  /** How each game was set up. When present, games are laid out again as players join or move. */
  templates?: GameTemplate[]
  /** Code of the tournament this round is part of. */
  tournament?: string
  prizes?: Prizes
}

export type StoredPlayer = Player & {
  profileId?: string
  /** Group the organiser moved this player to. */
  group?: string
  /** When the player added themselves to the round. */
  joined?: number
}

export const key = {
  setup: 'setup',
  player: (pid: string) => `p|${pid}`,
  score: (pid: string, i: number) => `s|${pid}|${i}`,
  team: (team: string, i: number) => `t|${team}|${i}`,
  stat: (pid: string, i: number) => `st|${pid}|${i}`,
  wolf: (gid: string, i: number) => `w|${gid}|${i}`,
  scorer: (gid: string) => `scorer|${gid}`,
  /** Players for a match play or Nassau game, picked by the organiser after people have joined. */
  pair: (type: string) => `pair|${type}`,
  /** How far, for a nearest the pin or longest drive prize. */
  distance: (type: ContestType, pid: string, i: number) => `far|${type}|${pid}|${i}`,
  clip: (id: string) => `clip|${id}`,
  reaction: (clipId: string, pid: string) => `react|${clipId}|${pid}`,
}

export function assemble(code: string, e: Entries): Round | null {
  const setup = e[key.setup] as Setup | undefined
  if (!setup) return null
  const players: StoredPlayer[] = []
  const scores: Round['scores'] = {}
  const teamScores: Round['teamScores'] = {}
  const stats: Round['stats'] = {}
  const wolf: Round['wolf'] = {}
  const scorers: Record<string, string | null> = {}
  const pairs: Record<string, [string, string]> = {}
  const distances: NonNullable<Round['distances']> = {}
  const clips: Clip[] = []
  const reactions: Record<string, ClipReactions> = {}
  const n = setup.course.holes.length
  const arr = <T,>(m: Record<string, T[]>, id: string, fill: T) => (m[id] ??= Array.from({ length: n }, () => fill))
  for (const [k, v] of Object.entries(e)) {
    const [kind, a, b] = k.split('|')
    const i = Number(b)
    // Someone taken out of a tournament round is kept as null.
    if (kind === 'p') {
      if (v) players.push(v as StoredPlayer)
    }
    else if (kind === 's') arr(scores, a, null as number | null)[i] = v as number | null
    else if (kind === 't') arr(teamScores, a, null as number | null)[i] = v as number | null
    else if (kind === 'st') arr(stats, a, {} as HoleStats)[i] = v as HoleStats
    else if (kind === 'w') arr(wolf, a, null as WolfChoice | null)[i] = v as WolfChoice | null
    else if (kind === 'scorer') scorers[a] = v as string | null
    else if (kind === 'pair') pairs[a] = v as [string, string]
    else if (kind === 'far') arr((distances[a as ContestType] ??= {}), b, null as number | null)[Number(k.split('|')[3])] = v as number | null
    // A removed clip is kept as null so every phone hears about it.
    else if (kind === 'clip' && v) clips.push(v as Clip)
    else if (kind === 'react' && v) {
      const r = (reactions[a] ??= { love: [], funny: [] })
      for (const kindOf of ['love', 'funny'] as Reaction[]) if ((v as Partial<Record<Reaction, boolean>>)[kindOf]) r[kindOf].push(b)
    }
  }
  const groups = placeGroups(setup.groups, players)
  const order = groups.flatMap((g) => g.players)
  clips.sort((x, y) => y.at - x.at)
  players.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id))
  const templates = setup.templates?.map((t) => (pairs[t.type] ? { ...t, pair: pairs[t.type] } : t))
  const games = templates ? expandGames(templates, groups) : setup.games
  const pairsToPick = (templates ?? [])
    .filter((t): t is typeof t & { type: 'match' | 'nassau' } => t.type === 'match' || t.type === 'nassau')
    .map((t) => ({ type: t.type, pair: t.pair }))
  return {
    id: code,
    code,
    name: setup.name,
    date: setup.date,
    course: setup.course,
    players,
    groups: groups.map((g) => ({ ...g, scorer: scorers[g.id] ?? null })),
    games,
    scores,
    teamScores,
    stats,
    wolf,
    createdBy: setup.createdBy,
    clips: clips.filter((c) => c.hole < n && players.some((p) => p.id === c.player)),
    reactions,
    pairsToPick,
    updatedAt: Date.now(),
    ...(setup.tournament ? { tournament: setup.tournament } : {}),
    ...(setup.prizes ? { prizes: setup.prizes, distances } : {}),
  }
}

// ---------- Offline write queue ----------
interface QueuedWrite {
  code: string
  k: string
  v: unknown
}
const QUEUE_KEY = 'golf:queue'

/** Used only while the phone's storage is full, so a score is still sent. */
let spare: QueuedWrite[] | null = null

function readQueue(): QueuedWrite[] {
  if (spare) return spare
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]')
  } catch {
    return []
  }
}
function writeQueue(q: QueuedWrite[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q))
    spare = null
  } catch {
    spare = q
  }
}

let flushing = false
export async function flushQueue(): Promise<number> {
  if (flushing) return readQueue().length
  flushing = true
  try {
    let q = readQueue()
    // A round the server turns down must not hold up the scores for other rounds.
    const refused = new Set<string>()
    for (;;) {
      const w = q.find((x) => !refused.has(x.code))
      if (!w) break
      try {
        await backend.upsert(w.code, w.k, w.v)
      } catch (e) {
        if (!(e instanceof Refused)) break
        refused.add(w.code)
        continue
      }
      // Only drop the write we just sent. If the player tapped again while it was in flight,
      // the newer value is still queued and goes next.
      q = readQueue()
      const i = q.findIndex((x) => x.code === w.code && x.k === w.k && JSON.stringify(x.v) === JSON.stringify(w.v))
      if (i >= 0) q.splice(i, 1)
      writeQueue(q)
    }
    return q.length
  } finally {
    flushing = false
  }
}

export async function write(code: string, k: string, v: unknown) {
  // Always keep a local copy so the round works with no signal.
  if (backend.kind !== 'local') await localBackend.upsert(code, k, v)
  enqueue(code, { [k]: v })
  await flushQueue()
}

function enqueue(code: string, entries: Entries) {
  const q = readQueue().filter((w) => !(w.code === code && w.k in entries))
  for (const [k, v] of Object.entries(entries)) q.push({ code, k, v })
  writeQueue(q)
}

/** Write something from outside the round screen (a clip that has finished sending) and show it there straight away. */
export async function writeAndShow(code: string, k: string, v: unknown) {
  const sent = write(code, k, v)
  window.dispatchEvent(new CustomEvent<QueuedWrite>(ENTRY_EVENT, { detail: { code, k, v } }))
  await sent
}
const ENTRY_EVENT = 'golf:entry'

/** Save several things at once on this phone and send them in the background, so a weak signal never holds up the screen. */
export async function writeMany(code: string, entries: Entries) {
  if (backend.kind !== 'local') keepCopy(code, entries)
  enqueue(code, entries)
  for (const [k, v] of Object.entries(entries)) window.dispatchEvent(new CustomEvent<QueuedWrite>(ENTRY_EVENT, { detail: { code, k, v } }))
  const sent = flushQueue()
  if (backend.kind === 'local') await sent
}

export function pendingCount() {
  return readQueue().length
}

// ---------- Following a round live ----------
export type Status = 'loading' | 'ready' | 'missing' | 'offline'

/** How often the server is asked for anything the live updates missed, in 5 second ticks. */
const REFRESH_TICKS = 4
/** Every so many of those, everything is read again and not just what's new. */
const FULL_EVERY = 12
/** Phones stamp their own changes and their clocks differ, so look back further than the last check. */
const OVERLAP_MS = 5 * 60_000

/**
 * Keeps the entries under a code up to date from this phone, the server and live updates.
 * `head` is the entry that has to be there before there's anything to show.
 */
export function follow(code: string, head: string, show: (e: Entries) => void, setStatus: (s: Status) => void, setPending: (n: number) => void = () => {}) {
  let alive = true
  let entries: Entries = {}
  // Counts changes and remembers which one last touched each entry, to spot what changed while the server was answering.
  let changes = 0
  const last = new Map<string, number>()
  let checked: Date | null = null
  const touch = (k: string, v: unknown) => {
    entries = { ...entries, [k]: v }
    last.set(k, ++changes)
    if (alive) show(entries)
  }
  /** Read from the server and keep anything newer from this phone or a live update. False when it isn't there. */
  const fetchAll = async (onlyNew = false) => {
    const began = changes
    const at = new Date()
    const since = onlyNew && checked ? new Date(checked.getTime() - OVERLAP_MS) : undefined
    const remote = await backend.load(code, since)
    if (!alive) return true
    if (!remote) {
      if (since) checked = at
      return Boolean(since)
    }
    const newer = Object.fromEntries([...last].filter(([, n]) => n > began).map(([k]) => [k, entries[k]]))
    const mine = Object.fromEntries(readQueue().filter((w) => w.code === code).map((w) => [w.k, w.v]))
    entries = { ...entries, ...remote, ...newer, ...mine }
    checked = at
    show(entries)
    setStatus('ready')
    if (backend.kind !== 'local') keepCopy(code, entries)
    return true
  }
  const apply = (k: string, v: unknown) => {
    // A live update can echo an older value while this phone still has a newer one waiting to send.
    if (readQueue().some((w) => w.code === code && w.k === k)) return
    touch(k, v)
    if (backend.kind !== 'local') keepCopy(code, { [k]: v })
  }
  ;(async () => {
    const cached = await localBackend.load(code)
    if (cached && alive) {
      entries = cached
      show(cached)
      // Part of a round, such as just my own name, isn't enough to show yet.
      if (cached[head]) setStatus('ready')
    }
    try {
      if (!(await fetchAll()) && !cached?.[head]) setStatus('missing')
    } catch {
      if (alive) setStatus('offline')
    }
  })()
  let unsub = backend.subscribe(code, apply)
  const unsubLocal = backend.kind === 'local' ? () => {} : localBackend.subscribe(code, apply)
  const shown = (ev: Event) => {
    const w = (ev as CustomEvent<QueuedWrite>).detail
    if (w.code === code) touch(w.k, w.v)
  }
  window.addEventListener(ENTRY_EVENT, shown)
  // Safety net for when a phone sleeps or loses signal and misses live updates:
  // read again from the server and reconnect the live feed.
  const refresh = async (onlyNew = false) => {
    if (backend.kind === 'local') return
    try {
      await fetchAll(onlyNew)
    } catch {
      /* offline; try again next time */
    }
  }
  let ticks = 0
  const tick = setInterval(async () => {
    setPending(await flushQueue())
    if (++ticks % REFRESH_TICKS === 0) refresh((ticks / REFRESH_TICKS) % FULL_EVERY !== 0)
  }, 5000)
  const wake = async () => {
    if (document.visibilityState !== 'visible') return
    setPending(await flushQueue())
    unsub()
    unsub = backend.subscribe(code, apply)
    refresh()
  }
  const online = async () => {
    setPending(await flushQueue())
    refresh()
  }
  window.addEventListener('online', online)
  document.addEventListener('visibilitychange', wake)
  return {
    touch,
    stop() {
      alive = false
      unsub()
      unsubLocal()
      clearInterval(tick)
      window.removeEventListener(ENTRY_EVENT, shown)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}

// ---------- React hooks ----------
/** Everything stored under a code, kept up to date. */
export function useEntries(code: string, head: string) {
  const [entries, setEntries] = useState<Entries | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [pending, setPending] = useState(pendingCount())
  const live = useRef<ReturnType<typeof follow> | null>(null)
  useEffect(() => {
    const f = follow(code, head, setEntries, setStatus, setPending)
    live.current = f
    return () => f.stop()
  }, [code, head])
  const set = useCallback(
    async (k: string, v: unknown) => {
      live.current?.touch(k, v)
      await write(code, k, v)
      setPending(pendingCount())
    },
    [code],
  )
  return { entries, status, set, pending }
}

export function useRound(code: string) {
  const { entries, ...rest } = useEntries(code, key.setup)
  return { round: entries ? assemble(code, entries) : null, ...rest }
}

export function newCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  const rnd = crypto.getRandomValues(new Uint32Array(6))
  for (const x of rnd) s += alphabet[x % alphabet.length]
  return s
}

export function newId(): string {
  return crypto.randomUUID().slice(0, 8)
}
