import type { SimSession, SimShot } from '../engine/sim'

const KEY = 'golf:sim'

export function loadSessions(): SimSession[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as SimSession[]
  } catch {
    return []
  }
}

function save(list: SimSession[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* storage full or blocked */
  }
}

export function addSession(s: SimSession) {
  save([s, ...loadSessions()])
}

export function removeSession(id: string) {
  save(loadSessions().filter((s) => s.id !== id))
}

export function allShots(list: SimSession[]): SimShot[] {
  return list.flatMap((s) => s.shots)
}
