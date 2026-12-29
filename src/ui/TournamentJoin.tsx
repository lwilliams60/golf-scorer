import { useState } from 'react'
import { go } from '../nav'
import { indexText } from '../engine/handicap'
import { playerLimit, teamFull, type TPlayer } from '../engine/tournament'
import type { Round } from '../engine/types'
import { backend } from '../store/backend'
import { setMyPlayerInTournament, type Profile } from '../store/profile'
import { assemble } from '../store/round'
import { assembleTournament, newTPlayer, savePlayer, type Tournament } from '../store/tournament'

/** Joining with a tournament's code: find your name if the organiser added you, or add yourself. */
export function TournamentJoin({ t: found, profile }: { t: Tournament; profile: Profile }) {
  const [t, setT] = useState(found)
  const [team, setTeam] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  /** The team they chose filled up first. */
  const [taken, setTaken] = useState(false)
  const mine = t.players.find((p) => p.profileId === profile.id)
  const open = t.players.filter((p) => !p.profileId)
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const likely = open.find((p) => same(p.name, profile.name))
  const others = open.filter((p) => p !== likely)

  async function enter(p: TPlayer) {
    setBusy(true)
    if (p !== mine) {
      // Rounds already made know this player by name only. Link them, so they show in this player's own rounds.
      const rounds: Record<string, Round | null> = {}
      for (const r of t.rounds.filter((x) => x.groups.some((g) => g.players.includes(p.id)))) {
        const e = await backend.load(r.code).catch(() => null)
        rounds[r.code] = e && assemble(r.code, e)
      }
      await savePlayer(t, { ...p, profileId: profile.id }, rounds)
    }
    setMyPlayerInTournament(t.code, p.id)
    go(`tournament/${t.code}`)
  }

  async function add() {
    setBusy(true)
    // Others may have joined since this was opened, so look again before taking a place.
    const e = await backend.load(t.code).catch(() => null)
    const now = (e && assembleTournament(t.code, e)) ?? t
    const teamGone = team !== null && teamFull(now.setup, now.players, team)
    if (now.players.length >= playerLimit(now.setup) || teamGone) {
      setT(now)
      if (teamGone) setTeam(null)
      setTaken(teamGone)
      setBusy(false)
      return
    }
    await enter(newTPlayer(profile.name, profile.handicapIndex, profile.gender, team, Date.now()))
  }
  const membersOf = (k: number) => t.players.filter((p) => p.team === k).map((p) => p.name)

  return (
    <>
      <h2>{t.setup.name}</h2>
      <p className="muted">
        {t.setup.limit ? `${t.players.length} of ${t.setup.limit} players` : `${t.players.length} ${t.players.length === 1 ? 'player' : 'players'}`}
        {t.setup.teams.length > 0 && ` · ${t.setup.teams.length <= 4 ? t.setup.teams.join(', ') : `${t.setup.teams.length} teams`}`}
      </p>
      {mine ? (
        <button className="primary block" onClick={() => enter(mine)}>
          You're in as {mine.name}. Open tournament ›
        </button>
      ) : likely ? (
        <button className="primary block" disabled={busy} onClick={() => enter(likely)}>
          I'm {likely.name}. Join ›
        </button>
      ) : t.players.length >= playerLimit(t.setup) ? (
        <p className="warn">This tournament is full, with {t.players.length} players.{others.length > 0 ? ' If you see your name below, tap it.' : ' Ask the organiser to make room.'}</p>
      ) : (
        <>
          {t.setup.teams.length > 0 && (
            <label className="field">
              Your team
              <select value={team ?? ''} onChange={(e) => setTeam(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">The organiser will choose</option>
                {t.setup.teams.map((label, k) => (
                  <option key={k} value={k} disabled={teamFull(t.setup, t.players, k)}>
                    {label}
                    {t.setup.size && membersOf(k).length ? ` · ${membersOf(k).join(', ')}` : ''}
                    {teamFull(t.setup, t.players, k) ? ' (full)' : ''}
                  </option>
                ))}
              </select>
              {taken && <span className="warn small">That team has just filled up. Choose another.</span>}
            </label>
          )}
          <button className="primary block" disabled={busy} onClick={add}>
            {busy ? 'Joining…' : `Join as ${profile.name} · hcp ${indexText(profile.handicapIndex)}`}
          </button>
        </>
      )}
      {!mine && others.length > 0 && (
        <>
          <h3 className="join-sub">Or, if the organiser already added you, tap your name</h3>
          <ul className="list">
            {others.map((p) => (
              <li key={p.id} onClick={() => !busy && enter(p)}>
                <strong>{p.name}</strong>
                <span className="muted">
                  Handicap {indexText(p.handicapIndex)}
                  {p.team !== null && t.setup.teams[p.team] ? ` · ${t.setup.teams[p.team]}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
