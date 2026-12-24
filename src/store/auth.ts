import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb } from './backend'
import { loadProfile, saveProfile, type Profile } from './profile'
import { removeMyClips } from './clips'

export type SignInMethod = 'email' | 'google' | 'apple' | 'phone'

/** Which ways to sign in are switched on, from VITE_SIGNIN (e.g. "email,google,apple"). Empty means no accounts. */
export function signInMethods(setting: string | undefined, phoneFlag?: string): SignInMethod[] {
  const all: SignInMethod[] = ['email', 'google', 'apple', 'phone']
  const asked = (setting ?? '').toLowerCase().split(/[\s,]+/)
  // Older setting: VITE_PHONE_SIGNIN=1 turned on text-message sign-in.
  if (phoneFlag === '1') asked.push('phone')
  return all.filter((m) => asked.includes(m))
}

export const methods: SignInMethod[] = sb ? signInMethods(import.meta.env.VITE_SIGNIN, import.meta.env.VITE_PHONE_SIGNIN) : []
/** Accounts are switched on: everyone signs in before using the app. */
export const signInOn = methods.length > 0

/** Turns a UK mobile typed any common way (07…, 7…, +44 7…, 0044…) into +447…; other countries need a leading +. */
export function toE164(raw: string): string | null {
  let d = raw.replace(/[\s()-]/g, '')
  if (d.startsWith('00')) d = '+' + d.slice(2)
  if (d.startsWith('+')) return /^\+\d{8,15}$/.test(d) ? d : null
  if (d.startsWith('0')) d = d.slice(1)
  return /^7\d{9}$/.test(d) ? '+44' + d : null
}

export async function sendCode(phone: string) {
  const { error } = await sb!.auth.signInWithOtp({ phone })
  if (error) throw error
}

export async function verifyCode(phone: string, token: string) {
  const { data, error } = await sb!.auth.verifyOtp({ phone, token, type: 'sms' })
  if (error) throw error
  return data.session
}

/** Emails a one-time code. A code (not a link) keeps people inside the app when it's installed on the home screen. */
export async function sendEmailCode(email: string) {
  const { error } = await sb!.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
  if (error) throw error
}

export async function verifyEmailCode(email: string, token: string) {
  const { data, error } = await sb!.auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw error
  return data.session
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

/** Opens Google or Apple, which send the player back to the app signed in. */
export async function signInWith(provider: 'google' | 'apple') {
  const { error } = await sb!.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } })
  if (error) throw error
}

/** Deletes the account, its coach links and the clips this player added. Scorecards shared with other players stay on their rounds. */
export async function deleteAccount() {
  const me = loadProfile()
  if (me) await removeMyClips(me.id)
  const { error } = await sb!.rpc('delete_my_account')
  if (error) throw error
  await sb!.auth.signOut()
  localStorage.clear()
}

/** Name from Google or Apple, to fill in the profile. */
export function nameFromSession(s: Session | null | undefined): string {
  const m = (s?.user.user_metadata ?? {}) as { full_name?: string; name?: string }
  return (m.full_name ?? m.name ?? '').trim()
}

export async function signOut() {
  await sb?.auth.signOut()
}

/** Profile details kept on the account, so a new phone picks them up after signing in. */
export function profileFromSession(s: Session): Profile | null {
  // Saved as golfName because Google and Apple overwrite "name" each time you sign in. Older text-message accounts used "name".
  const m = s.user.user_metadata as Partial<Profile> & { profileId?: string; golfName?: string }
  const name = m?.golfName ?? m?.name
  if (!name || m.handicapIndex == null) return null
  return { id: m.profileId ?? s.user.id, name, handicapIndex: m.handicapIndex, gender: m.gender ?? 'm' }
}

export async function saveProfileToAccount(p: Profile) {
  saveProfile(p)
  if (!signInOn) return
  await sb!.auth.updateUser({ data: { profileId: p.id, golfName: p.name, handicapIndex: p.handicapIndex, gender: p.gender } })
}

/** undefined while checking, null when signed out. */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(signInOn ? undefined : null)
  useEffect(() => {
    if (!signInOn) return
    sb!.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb!.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

