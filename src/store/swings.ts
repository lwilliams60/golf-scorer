import type { Angle } from '../engine/swing'
import type { Hand, SwingReply, SwingRequest } from '../engine/swingPrompt'
import { readSwingReply } from '../engine/swingPrompt'
import { sb } from './backend'

/** A finished review, kept on this phone. The video and stills aren't kept. */
export interface SavedSwing {
  id: string
  date: string
  angle: Angle
  club: string | null
  /** A good strike against a poor one. */
  compared?: boolean
  reply: SwingReply
}

const KEY = 'golf:swings'
const HAND = 'golf:hand'

export function loadSwings(): SavedSwing[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedSwing[]
    // Reviews saved before the coach followed movement don't have these.
    return list.map((s) => ({ ...s, reply: { ...s.reply, motion: s.reply.motion ?? null, differences: s.reply.differences ?? [] } }))
  } catch {
    return []
  }
}
function save(list: SavedSwing[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)))
  } catch {
    /* storage full or blocked */
  }
}
export const addSwing = (s: SavedSwing) => save([s, ...loadSwings()])
export const removeSwing = (id: string) => save(loadSwings().filter((s) => s.id !== id))

export const loadHand = (): Hand => (localStorage.getItem(HAND) === 'left' ? 'left' : 'right')
export const saveHand = (h: Hand) => localStorage.setItem(HAND, h)

const PROBLEMS: Record<string, string> = {
  not_configured: "The AI coach isn't switched on yet.",
  sign_in: 'Sign in again to use the swing coach.',
  busy: 'The coach is busy. Try again in a minute.',
  too_large: 'Those pictures are too big to send. Try a shorter or smaller video.',
  declined: "The coach couldn't review this one. Try a different video.",
  bad_reply: "The coach's answer didn't come through properly. Try again.",
}

export async function askSwingCoach(body: SwingRequest): Promise<SwingReply> {
  const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined
  let r: Response
  try {
    r = await fetch('/api/swing', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error("Couldn't reach the coach. Check your signal and try again.")
  }
  const j = await r.json().catch(() => null)
  const reply = r.ok ? readSwingReply(j) : null
  if (!reply) throw new Error(PROBLEMS[r.ok ? 'bad_reply' : r.status === 413 ? 'too_large' : (j?.error ?? '')] ?? "Couldn't reach the coach. Check your signal and try again.")
  return reply
}
