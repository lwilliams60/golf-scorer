import { useEffect, useState } from 'react'
import type { EventPlayer, EventSetup, Session } from '../engine/event'
import type { Round } from '../engine/types'
import { backend, localBackend, type Entries } from './backend'
import { assemble, useEntries } from './round'

/** Keys for a team event, stored under its own code like a round. */
export const eventKey = {
  setup: 'event',
  player: (pid: string) => `ep|${pid}`,
  session: (sid: string) => `session|${sid}`,
}

export interface TeamEvent {
  code: string
  setup: EventSetup
  players: EventPlayer[]
  sessions: Session[]
}

export function assembleEvent(code: string, e: Entries): TeamEvent | null {
  const setup = e[eventKey.setup] as EventSetup | undefined
  if (!setup) return null
  const players: EventPlayer[] = []
  const sessions: Session[] = []
  for (const [k, v] of Object.entries(e)) {
    if (k.startsWith('ep|') && v) players.push(v as EventPlayer)
    else if (k.startsWith('session|') && v) sessions.push(v as Session)
  }
  players.sort((a, b) => (a.joined ?? 0) - (b.joined ?? 0))
  sessions.sort((a, b) => a.created - b.created)
  return { code, setup, players, sessions }
}

export function useEvent(code: string) {
  const { entries, status, set } = useEntries(code)
  return { event: entries ? assembleEvent(code, entries) : null, status, set }
}

/** Live copies of several rounds at once, for the event points board. */
export function useRounds(codes: string[]): Record<string, Round | null> {
  const [rounds, setRounds] = useState<Record<string, Round | null>>({})
  const joined = codes.join(',')
  useEffect(() => {
    let alive = true
    const store: Record<string, Entries> = {}
    const publish = (code: string) => {
      if (alive) setRounds((rs) => ({ ...rs, [code]: assemble(code, store[code]) }))
    }
    const load = async (code: string) => {
      const cached = await localBackend.load(code)
      if (cached) {
        store[code] = { ...cached, ...store[code] }
        publish(code)
      }
      try {
        const remote = await backend.load(code)
        if (remote) {
          store[code] = { ...store[code], ...remote }
          publish(code)
        }
      } catch {
        /* offline: keep what this phone has */
      }
    }
    const list = joined ? joined.split(',') : []
    list.forEach(load)
    const unsubs = list.map((code) =>
      backend.subscribe(code, (k, v) => {
        store[code] = { ...store[code], [k]: v }
        publish(code)
      }),
    )
    // Safety net for missed live updates while a phone sleeps.
    const tick = setInterval(() => list.forEach(load), 30000)
    return () => {
      alive = false
      unsubs.forEach((u) => u())
      clearInterval(tick)
    }
  }, [joined])
  return rounds
}
