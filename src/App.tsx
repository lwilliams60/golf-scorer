import { useEffect, useState } from 'react'
import { go } from './nav'
import { loadProfile, type Profile } from './store/profile'
import { ProfileScreen } from './ui/ProfileScreen'
import { HomeScreen } from './ui/HomeScreen'
import { CreateRound } from './ui/CreateRound'
import { JoinRound } from './ui/JoinRound'
import { NewScreen } from './ui/NewScreen'
import { NewTournament } from './ui/TournamentForm'
import { TournamentScreen } from './ui/TournamentScreen'
import { RoundScreen } from './ui/RoundScreen'
import { StatsScreen } from './ui/StatsScreen'
import { PracticeScreen } from './ui/PracticeScreen'
import { RoundsScreen } from './ui/RoundsScreen'
import { CoachScreen } from './ui/CoachShare'
import { SignInScreen } from './ui/SignInScreen'
import { WelcomeScreen } from './ui/WelcomeScreen'
import { nameFromSession, profileFromSession, signInOn, saveProfileToAccount, useSession } from './store/auth'
import { saveProfile } from './store/profile'
import { startSending } from './store/clips'
import { claimPhone } from './store/phone'

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    const h = () => {
      setHash(window.location.hash.slice(1))
      // A new screen always opens at the top.
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  return hash
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(loadProfile)
  const hash = useHash()
  const [route, arg] = hash.split('/')
  const session = useSession()
  const [started, setStarted] = useState(false)

  // Clips added with no signal go when it returns, whichever screen is open.
  const ready = Boolean(profile && (session || !signInOn))
  useEffect(() => (ready ? startSending() : undefined), [ready])

  // Signed in on a new phone: pick up name and handicap from the account.
  useEffect(() => {
    if (!session) return
    // Someone else used this phone last: their name, handicap and rounds mustn't carry over to this account.
    const switched = claimPhone(session.user.id)
    const local = switched ? loadProfile() : profile
    const p = profileFromSession(session)
    // First sign-in on a phone that already has a profile: keep its id so earlier rounds stay linked.
    if (!p && local) saveProfileToAccount(local).catch(() => {})
    if (p && (!local || local.id !== p.id || local.name !== p.name || local.handicapIndex !== p.handicapIndex)) {
      saveProfile(p)
      setProfile(p)
    } else if (switched) setProfile(local)
  }, [session, profile])

  if (route === 'coach' && arg) return <CoachScreen token={arg} />
  if (signInOn) {
    if (session === undefined) return <div className="screen" />
    if (session === null && started) return <SignInScreen onBack={() => setStarted(false)} />
  }
  if (!started && (signInOn ? !session : !profile))
    return (
      <WelcomeScreen
        onStart={() => setStarted(true)}
        onJoin={() => {
          // Keep the code when the player came from an invite link.
          if (route !== 'join') go('join')
          setStarted(true)
        }}
      />
    )
  if (!profile || route === 'profile')
    return (
      <ProfileScreen
        profile={profile}
        suggestedName={nameFromSession(session)}
        onSave={(p) => {
          setProfile(p)
          // A new player who came to join a round carries on to it once their name is in.
          if (profile || route !== 'join') go('')
        }}
      />
    )
  if (route === 'new') return <NewScreen />
  if (route === 'newtournament') return <NewTournament profile={profile} />
  if (route === 'tournament' && arg) return <TournamentScreen key={arg} code={arg} profile={profile} />
  if (route === 'create') return <CreateRound profile={profile} />
  if (route === 'join') return <JoinRound profile={profile} initialCode={arg} />
  if (route === 'round' && arg) return <RoundScreen code={arg} profile={profile} />
  if (route === 'stats') return <StatsScreen profile={profile} />
  if (route === 'practice') return <PracticeScreen profile={profile} />
  if (route === 'rounds') return <RoundsScreen profile={profile} />
  return <HomeScreen profile={profile} />
}
