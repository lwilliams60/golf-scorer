import { useState } from 'react'
import { go } from '../nav'
import type { TournamentKind, TournamentSetup } from '../engine/tournament'
import { setMyPlayerInTournament, type Profile } from '../store/profile'
import { createTournament, newTPlayer } from '../store/tournament'

const KINDS: { id: TournamentKind; label: string; help: string }[] = [
  { id: 'cup', label: 'Ryder Cup style', help: 'Two teams. Pairs and singles matches, each worth a point.' },
  { id: 'teams', label: 'Teams', help: 'Any number of teams, with two in each for a pairs event. The best Stableford scores in each team count on every hole.' },
  { id: 'singles', label: 'Singles', help: 'Everyone for themselves, on one leaderboard.' },
]
const MAX_TEAMS = 16

/** Name, type and teams. Used to start a tournament and to change one later, when the type is fixed. */
export function TournamentForm({ setup, onSave, onBack, title, action }: { setup?: TournamentSetup; onSave: (s: Omit<TournamentSetup, 'createdBy'>) => void; onBack: () => void; title: string; action: string }) {
  const [name, setName] = useState(setup?.name ?? '')
  const [kind, setKind] = useState<TournamentKind | null>(setup?.kind ?? null)
  const [cup, setCup] = useState(setup?.kind === 'cup' ? setup.teams : ['Home', 'Away'])
  const [teams, setTeams] = useState(setup?.kind === 'teams' ? setup.teams : ['Team 1', 'Team 2', 'Team 3', 'Team 4'])
  const [counting, setCounting] = useState(setup?.counting ?? 2)
  const [scoring, setScoring] = useState<'stableford' | 'stroke'>(setup?.scoring ?? 'stableford')
  const [busy, setBusy] = useState(false)
  const [names, setNames] = kind === 'cup' ? [cup, setCup] : [teams, setTeams]
  const clean = names.map((n) => n.trim())
  const namesOk = kind === 'singles' || (clean.every(Boolean) && new Set(clean.map((n) => n.toLowerCase())).size === clean.length)

  function save() {
    if (!kind || !namesOk) return
    setBusy(true)
    onSave({
      name: name.trim() || (kind === 'cup' ? `${clean[0]} v ${clean[1]}` : 'Our tournament'),
      kind,
      teams: kind === 'singles' ? [] : clean,
      ...(kind === 'teams' ? { counting } : {}),
      ...(kind === 'singles' ? { scoring } : {}),
    })
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={onBack}>
          ‹ Back
        </button>
        <h1>{title}</h1>
      </header>
      <main className="pad">
        <label className="field">
          Tournament name
          <input value={name} maxLength={40} placeholder="Algarve Cup 2027" onChange={(e) => setName(e.target.value)} />
        </label>
        {!setup && (
          <>
            <h2>Type</h2>
            <div className="picks" role="radiogroup" aria-label="Type of tournament">
              {KINDS.map((k) => (
                <button key={k.id} role="radio" aria-checked={kind === k.id} className={`pick ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>
                  <strong>{k.label}</strong>
                  <span>{k.help}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {(kind === 'cup' || kind === 'teams') && (
          <>
            <h2>Teams</h2>
            <div className="teamnames">
              {names.map((n, i) => (
                <div key={i} className="teamname">
                  {kind === 'cup' && <i className={`tdot t${i}`} />}
                  <input aria-label={`Team ${i + 1} name`} value={n} maxLength={20} onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))} />
                  {/* Players are linked to a team by its place in the list, so only the last can go. */}
                  {kind === 'teams' && !setup && names.length > 2 && i === names.length - 1 && (
                    <button className="x" aria-label={`Remove ${n || `team ${i + 1}`}`} onClick={() => setTeams(teams.slice(0, -1))}>
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!namesOk && <p className="warn small">Give each team its own name.</p>}
            {kind === 'teams' && (
              <>
                {names.length < MAX_TEAMS && (
                  <button className="secondary" onClick={() => setTeams([...teams, `Team ${teams.length + 1}`])}>
                    + Add team
                  </button>
                )}
                <label className="field">
                  Scores that count on each hole
                  <select value={counting} onChange={(e) => setCounting(Number(e.target.value))}>
                    {[1, 2, 3, 4].map((c) => (
                      <option key={c} value={c}>
                        Best {c} in the team
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </>
        )}
        {kind === 'singles' && !setup && (
          <>
            <h2>Scoring</h2>
            <div className="seg">
              {(['stableford', 'stroke'] as const).map((s) => (
                <button key={s} className={scoring === s ? 'on' : ''} aria-pressed={scoring === s} onClick={() => setScoring(s)}>
                  {s === 'stableford' ? 'Stableford' : 'Stroke play'}
                </button>
              ))}
            </div>
            <p className="muted small">{scoring === 'stableford' ? 'Most points wins.' : 'Lowest net score wins. A hole without a score rules that player out.'}</p>
          </>
        )}
        <button className="primary block" disabled={!kind || !namesOk || busy} onClick={save}>
          {busy ? 'Saving…' : action}
        </button>
        {!setup && <p className="muted small">Next, add the players and the first round.</p>}
      </main>
    </div>
  )
}

export function NewTournament({ profile }: { profile: Profile }) {
  return (
    <TournamentForm
      title="New tournament"
      action="Create tournament"
      onBack={() => go('new')}
      onSave={async (s) => {
        const me = { ...newTPlayer(profile.name, profile.handicapIndex, profile.gender, null, Date.now()), profileId: profile.id }
        const code = await createTournament({ ...s, createdBy: me.id }, [me])
        setMyPlayerInTournament(code, me.id)
        go(`tournament/${code}`)
      }}
    />
  )
}
