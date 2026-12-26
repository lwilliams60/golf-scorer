/** Keeps one player's details apart from another's when they share a phone. */
const OWNER = 'golf:owner'
const KEPT = 'golf:kept:'
const OWN = ['golf:profile', 'golf:recent', 'golf:shares', 'golf:sim', 'golf:swings', 'golf:hand', 'golf:coach', 'golf:dots', 'golf:tournaments']
const isOwn = (k: string) => OWN.includes(k) || k.startsWith('golf:me:')

function move(keys: string[], to: (k: string) => string) {
  for (const k of keys) {
    const v = localStorage.getItem(k)
    localStorage.removeItem(k)
    if (v != null) localStorage.setItem(to(k), v)
  }
}

/**
 * Call when someone is signed in. If the last account used here was a different one, that player's profile, round list
 * and practice data are put aside for when they return, and this player's are brought back. Returns true if that happened.
 */
export function claimPhone(userId: string): boolean {
  const owner = localStorage.getItem(OWNER)
  if (owner === userId) return false
  const all = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
  if (owner) {
    move(all.filter(isOwn), (k) => `${KEPT}${owner}:${k}`)
    const mine = `${KEPT}${userId}:`
    move(all.filter((k) => k.startsWith(mine)), (k) => k.slice(mine.length))
  }
  localStorage.setItem(OWNER, userId)
  return owner != null
}
