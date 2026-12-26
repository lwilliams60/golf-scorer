import { useEffect, useState } from 'react'
import { go } from '../nav'
import { backend, keepCopy } from '../store/backend'
import { indexText } from '../engine/handicap'
import { assemble, key, newId, writeMany, type StoredPlayer } from '../store/round'
import { setMyPlayerIn, type Profile } from '../store/profile'
import type { Round } from '../engine/types'
import { assembleTournament, type Tournament } from '../store/tournament'
import { TournamentJoin } from './TournamentJoin'

export function JoinRound({ profile, initialCode }: { profile: Profile; initialCode?: string }) {
  const [code, setCode] = useState((initialCode ?? '').toUpperCase())
  const [round, setRound] = useState<Round | null>(null)
  const [tournament, setTournament] = useState<Tournament | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Opened from an invite link: look the round up straight away.
  useEffect(() => {
    if ((initialCode ?? '').trim().length === 6) find()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function find() {
    setBusy(true)
    setError('')
    try {
      let at = code.trim().toUpperCase()
      let e = await backend.load(at)
      let r = e ? assemble(at, e) : null
      if (r?.tournament) {
        // The code of one round in a tournament: join the tournament itself.
        at = r.tournament
        e = await backend.load(at)
        r = null
      }
      const t = e ? assembleTournament(at, e) : null
      if (e && t && backend.kind !== 'local') keepCopy(at, e)
      setTournament(t)
      if (!r && !t) setError('Nothing found with that code.')
      // Already on this phone when they join, even if the signal drops.
      if (e && r && backend.kind !== 'local') keepCopy(r.code, e)
      setRound(r)
    } catch {
      setError("Couldn't reach the server. Check your signal and try again.")
    }
    setBusy(false)
  }

  const mine = round?.players.find((p) => (p as StoredPlayer).profileId === profile.id)
  // Names the organiser typed in that nobody has claimed yet.
  const open = (round?.players ?? []).filter((p) => !(p as StoredPlayer).profileId) as StoredPlayer[]
  const likely = open.find((p) => p.name.trim().toLowerCase() === profile.name.trim().toLowerCase())

  async function joinAsMe() {
    if (mine) {
      setMyPlayerIn(round!.code, mine.id)
      go(`round/${round!.code}`)
      return
    }
    setBusy(true)
    const p: StoredPlayer = {
      id: newId(),
      name: profile.name,
      handicapIndex: profile.handicapIndex,
      gender: profile.gender,
      tee: round!.course.tees[0]?.name ?? '',
      profileId: profile.id,
      joined: Date.now(),
    }
    await writeMany(round!.code, { [key.player(p.id)]: p })
    setMyPlayerIn(round!.code, p.id)
    go(`round/${round!.code}`)
  }

  async function pick(p: StoredPlayer) {
    const updated: StoredPlayer = { ...p, profileId: profile.id, handicapIndex: p.handicapIndex ?? profile.handicapIndex }
    await writeMany(round!.code, { [key.player(p.id)]: updated })
    setMyPlayerIn(round!.code, p.id)
    go(`round/${round!.code}`)
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={() => go('')}>
          ‹ Back
        </button>
        <h1>{tournament ? 'Join a tournament' : 'Join with a code'}</h1>
      </header>
      <main className="pad">
        {tournament && <TournamentJoin t={tournament} profile={profile} />}
        {!round && !tournament && (
          <>
            <label className="field">
              Code for a round or tournament
              <input
                className="code"
                value={code}
                maxLength={6}
                autoCapitalize="characters"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ABC123"
              />
            </label>
            <button className="primary block" disabled={code.trim().length !== 6 || busy} onClick={find}>
              {busy ? 'Looking…' : 'Find it'}
            </button>
            {error && <p className="warn">{error}</p>}
          </>
        )}
        {round && (
          <>
            <h2>{round.name}</h2>
            <p className="muted">
              {round.course.name} · {round.players.length} {round.players.length === 1 ? 'player' : 'players'} in {round.groups.length}{' '}
              {round.groups.length === 1 ? 'group' : 'groups'}
            </p>
            {mine ? (
              <button className="primary block" onClick={joinAsMe}>
                You're in as {mine.name}. Open round ›
              </button>
            ) : likely ? (
              <button className="primary block" onClick={() => pick(likely)}>
                I'm {likely.name}. Join ›
              </button>
            ) : (
              <>
                <button className="primary block" disabled={busy} onClick={joinAsMe}>
                  {busy ? 'Joining…' : `Join as ${profile.name} · hcp ${indexText(profile.handicapIndex)}`}
                </button>
                <p className="muted small">You'll be put in the next group with a space. The organiser can move you.</p>
              </>
            )}
            {!mine && open.filter((p) => p !== likely).length > 0 && (
              <>
                <h3 className="join-sub">Or, if the organiser already added you, tap your name</h3>
                <ul className="list">
                  {open
                    .filter((p) => p !== likely)
                    .map((p) => (
                      <li key={p.id} onClick={() => pick(p)}>
                        <strong>{p.name}</strong>
                        <span className="muted">
                          Handicap {indexText(p.handicapIndex)} · {p.tee} tees
                        </span>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}
