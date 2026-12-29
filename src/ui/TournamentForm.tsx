import { useState } from 'react'
import { go } from '../nav'
import { MAX_PLAYERS, type TournamentKind, type TournamentSetup } from '../engine/tournament'
import { setMyPlayerInTournament, type Profile } from '../store/profile'
import { createTournament, newTPlayer } from '../store/tournament'

const KINDS: { id: TournamentKind; label: string; help: string }[] = [
  { id: 'cup', label: 'Ryder Cup style', help: 'Two teams. Pairs and singles matches, each worth a point.' },
  { id: 'teams', label: 'Teams', help: 'Any number of teams of 2, 3 or 4, pairs included. The best Stableford scores in each team count on every hole.' },
  { id: 'singles', label: 'Singles', help: 'Everyone for themselves, on one leaderboard.' },
]
const MAX_TEAMS = 16

const SIZES = [2, 3, 4]

/**
 * Name, type and teams. Used to start a tournament and to change one later, when the type is fixed.
 * `inIt` is how many players it has already, and `locked` means rounds have been made with its teams.
 */
export function TournamentForm({ setup, inIt = 0, locked = false, onSave, onBack, title, action }: { setup?: TournamentSetup; inIt?: number; locked?: boolean; onSave: (s: Omit<TournamentSetup, 'createdBy'>) => void; onBack: () => void; title: string; action: string }) {
  const [name, setName] = useState(setup?.name ?? '')
  const [kind, setKind] = useState<TournamentKind | null>(setup?.kind ?? null)
  const [cup, setCup] = useState(setup?.kind === 'cup' ? setup.teams : ['Home', 'Away'])
  const [teams, setTeams] = useState(() => Array.from({ length: MAX_TEAMS }, (_, i) => (setup?.kind === 'teams' && setup.teams[i]) || `Team ${i + 1}`))
  /** Tournaments made before the number of players was asked for keep the teams they have, and can add more. */
  const [oldTeams, setOldTeams] = useState(setup?.kind === 'teams' && !setup.size ? setup.teams.length : null)
  const [playing, setPlaying] = useState(String(setup?.limit ?? ''))
  const [size, setSize] = useState<number | null>(setup?.size ?? null)
  const [chosenCount, setCounting] = useState<number | null>(setup?.counting ?? null)
  const [scoring, setScoring] = useState<'stableford' | 'stroke'>(setup?.scoring ?? 'stableford')
  const [busy, setBusy] = useState(false)
  const n = /^\d{1,2}$/.test(playing.trim()) ? Number(playing) : 0
  // At least two teams, room for everyone already in, and every team that's already in a round.
  const least = Math.max(size ? size + 1 : 3, inIt, locked && size ? (setup!.teams.length - 1) * size + 1 : 0)
  const sized = oldTeams === null && size !== null && n >= least && n <= MAX_PLAYERS
  const teamCount = oldTeams ?? (sized ? Math.ceil(n / size) : 0)
  // The better ball in a pair, and the best two in a bigger team, unless they choose.
  const counting = Math.min(chosenCount ?? (size === 2 ? 1 : 2), size ?? 4)
  const names = kind === 'cup' ? cup : teams.slice(0, teamCount)
  const rename = (i: number, name: string) => (kind === 'cup' ? setCup : setTeams)((all) => all.map((x, k) => (k === i ? name : x)))
  const clean = names.map((n) => n.trim())
  const namesOk = kind === 'singles' || (clean.length > 0 && clean.every(Boolean) && new Set(clean.map((n) => n.toLowerCase())).size === clean.length)

  function save() {
    if (!kind || !namesOk) return
    setBusy(true)
    onSave({
      name: name.trim() || (kind === 'cup' ? `${clean[0]} v ${clean[1]}` : 'Our tournament'),
      kind,
      teams: kind === 'singles' ? [] : clean,
      ...(kind === 'teams' ? { counting, ...(sized ? { limit: n, size: size! } : {}) } : {}),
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
        {kind === 'cup' && (
          <>
            <h2>Teams</h2>
            <TeamNames names={names} dots onChange={rename} />
          </>
        )}
        {kind === 'teams' && (
          <>
            <h2>Teams</h2>
            {oldTeams === null && (
              <>
                <label className="field">
                  How many players?
                  <input inputMode="numeric" maxLength={2} placeholder="12" value={playing} onChange={(e) => setPlaying(e.target.value)} />
                </label>
                <div className="field" role="group" aria-label="Players in each team">
                  Players in each team
                  <div className="seg">
                    {SIZES.map((x) => (
                      <button key={x} className={size === x ? 'on' : ''} aria-pressed={size === x} disabled={locked} onClick={() => setSize(x)}>
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
                {locked && <p className="muted small">The size is fixed, because the teams are already in a round.</p>}
                {playing.trim() && size && !sized && (
                  <p className="warn small">{n > MAX_PLAYERS ? `${MAX_PLAYERS} players is the most.` : n && n < inIt ? `${inIt} players are already in.` : `Enter a number from ${least} to ${MAX_PLAYERS}.`}</p>
                )}
                {sized && (
                  <p className="teamsum" role="status">
                    <strong>
                      {teamCount} teams of {size}
                    </strong>
                    {n % size! > 0 && ` · ${teamCount * size! - n === 1 ? 'one team is a player' : `${teamCount * size! - n} places are`} short`}
                  </p>
                )}
              </>
            )}
            {teamCount > 0 && (
              <>
                <details className="nameteams" open={oldTeams !== null || undefined}>
                  <summary>Name the teams</summary>
                  <TeamNames names={names} onChange={rename} />
                </details>
                {oldTeams !== null && oldTeams < MAX_TEAMS && (
                  <button className="secondary" onClick={() => setOldTeams(oldTeams + 1)}>
                    + Add team
                  </button>
                )}
                <label className="field">
                  Scores that count on each hole
                  <select value={counting} onChange={(e) => setCounting(Number(e.target.value))}>
                    {[1, 2, 3, 4].filter((c) => c <= (size ?? 4)).map((c) => (
                      <option key={c} value={c}>
                        {c === size ? `All ${c} in the team` : `Best ${c} in the team`}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </>
        )}
        {teamCount + (kind === 'cup' ? 1 : 0) > 0 && !namesOk && <p className="warn small">Give each team its own name.</p>}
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
        {!setup && <p className="muted small">Next, share the link so players can add themselves.</p>}
      </main>
    </div>
  )
}

function TeamNames({ names, dots, onChange }: { names: string[]; dots?: boolean; onChange: (i: number, name: string) => void }) {
  return (
    <div className="teamnames">
      {names.map((n, i) => (
        <div key={i} className="teamname">
          {dots && <i className={`tdot t${i}`} />}
          <input aria-label={`Team ${i + 1} name`} value={n} maxLength={20} onChange={(e) => onChange(i, e.target.value)} />
        </div>
      ))}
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
