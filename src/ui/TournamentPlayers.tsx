import { useState } from 'react'
import { indexText, parseIndex } from '../engine/handicap'
import { drawTeams, playerLimit, teamFull, type TPlayer } from '../engine/tournament'
import { HandicapInput } from './HandicapInput'
import type { Gender, Round } from '../engine/types'
import { writeMany } from '../store/round'
import { InviteCard } from './TournamentInvite'
import { newTPlayer, savePlayer, tkey, type Tournament } from '../store/tournament'

/** Everyone in the tournament, by team. The organiser adds players and puts them in teams, by hand or at random. */
export function TournamentPlayers({ t, me, rounds, organiser, onEditDetails }: { t: Tournament; me: string | null; rounds: Record<string, Round | null>; organiser: boolean; onEditDetails: () => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const teams = t.setup.teams
  const inRound = new Set(t.rounds.flatMap((r) => r.groups.flatMap((g) => g.players)))
  const sections: { key: number | null; label: string; players: TPlayer[] }[] = teams.length
    ? [...teams.map((label, k) => ({ key: k as number | null, label, players: t.players.filter((p) => p.team === k) })), { key: null, label: 'Not in a team yet', players: t.players.filter((p) => p.team == null || p.team >= teams.length) }]
    : [{ key: null, label: 'Players', players: t.players }]
  const average = (ps: TPlayer[]) => indexText(Math.round((ps.reduce((s, p) => s + p.handicapIndex, 0) / ps.length) * 10) / 10)
  const cup = t.setup.kind === 'cup'
  // Once match-ups are made, moving people between teams would leave them playing for the wrong side.
  const locked = teams.length > 0 && inRound.size > 0

  const save = (p: TPlayer) => savePlayer(t, p, rounds)
  const drawAll = async () => {
    const drawn = drawTeams(t.players, teams.length)
    await writeMany(t.code, Object.fromEntries(t.players.map((p) => [tkey.player(p.id), { ...p, team: drawn[p.id] }])))
  }

  const limit = playerLimit(t.setup)

  return (
    <>
      {organiser && t.players.length < limit && t.rounds.length > 0 && <InviteCard t={t} />}
      {organiser && (
        <p className="incount" role="status">
          <strong>
            {t.players.length} of {limit}
          </strong>{' '}
          players in{t.players.length >= limit && (t.setup.limit ? '. To add more, change the number of players below.' : ', which is the most.')}
        </p>
      )}
      {organiser && t.players.length < limit && <AddPlayer onAdd={(name, index, gender) => save(newTPlayer(name, index, gender, null, Date.now()))} />}
      {organiser && teams.length > 0 && !locked && (
        <div className="drawbar">
          <button className="secondary" disabled={t.players.length < teams.length} onClick={drawAll}>
            Randomise teams
          </button>
          <p className="muted small">Shares out the handicaps so the teams are even. Tap a player to move them yourself.</p>
        </div>
      )}
      <div className={cup ? 'sides' : ''}>
        {sections.map((s) =>
          s.key === null && teams.length > 0 && !s.players.length ? null : (
            <section key={`${s.key}`} className={`grp ${s.key === null ? 'wide' : ''}`}>
              <h3>
                {cup && s.key !== null && <i className={`tdot t${s.key}`} />}
                {s.label} <span className="muted small">{s.players.length}</span>
              </h3>
              {teams.length > 0 && s.key !== null && s.players.length > 0 && <p className="muted small avg">Average handicap {average(s.players)}</p>}
              <ul className="tplayers">
                {s.players.map((p) => (
                  <li key={p.id}>
                    <button disabled={!organiser} aria-expanded={organiser ? editing === p.id : undefined} onClick={() => setEditing(editing === p.id ? null : p.id)}>
                      <span className={p.id === me ? 'mine' : ''}>{p.name}</span>
                      <span className="muted">{indexText(p.handicapIndex)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {!s.players.length && <p className="muted small">Nobody yet.</p>}
            </section>
          ),
        )}
      </div>
      {editing && organiser && t.players.some((p) => p.id === editing) && (
        <EditPlayer
          key={editing}
          p={t.players.find((p) => p.id === editing)!}
          teams={teams}
          full={teams.map((_, k) => teamFull(t.setup, t.players.filter((x) => x.id !== editing), k))}
          fixed={locked && inRound.has(editing)}
          canRemove={!inRound.has(editing) && editing !== t.setup.createdBy}
          onSave={async (p) => {
            setEditing(null)
            await save(p)
          }}
          onRemove={async () => {
            setEditing(null)
            await writeMany(t.code, { [tkey.player(editing)]: null })
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {organiser && (
        <button className="link" onClick={onEditDetails}>
          Change the name{t.setup.size ? ', players or teams' : teams.length ? ' or teams' : ''} ›
        </button>
      )}
    </>
  )
}

const GENDERS: [Gender, string][] = [
  ['m', "Men's"],
  ['w', "Women's"],
]
const GenderSelect = ({ value, onChange }: { value: Gender; onChange: (g: Gender) => void }) => (
  <label>
    <span>Tees</span>
    <select value={value} onChange={(e) => onChange(e.target.value as Gender)}>
      {GENDERS.map(([g, label]) => (
        <option key={g} value={g}>
          {label}
        </option>
      ))}
    </select>
  </label>
)

function AddPlayer({ onAdd }: { onAdd: (name: string, index: number, gender: Gender) => void }) {
  const [name, setName] = useState('')
  const [index, setIndex] = useState('')
  const [gender, setGender] = useState<Gender>('m')
  const parsed = parseIndex(index)
  const ok = name.trim() && parsed != null
  return (
    <form
      className="pcard"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ok) return
        onAdd(name.trim(), parsed, gender)
        setName('')
        setIndex('')
        // Straight on to the next name.
        e.currentTarget.querySelector('input')?.focus()
      }}
    >
      <input aria-label="Player's name" placeholder="Player's name" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="pcard-row addrow">
        <label>
          <span>Handicap</span>
          <HandicapInput value={index} onChange={setIndex} />
        </label>
        <GenderSelect value={gender} onChange={setGender} />
        <button className="primary" disabled={!ok}>
          Add
        </button>
      </div>
      {index.replace('+', '').trim() && parsed == null ? (
        <p className="warn small">A handicap is from +10 to 54.</p>
      ) : (
        <p className="muted small">{index.startsWith('+') ? 'Plus handicap: gives shots back to the course.' : 'Better than scratch? Tap the + first.'}</p>
      )}
    </form>
  )
}

function EditPlayer({
  p,
  teams,
  full,
  fixed,
  canRemove,
  onSave,
  onRemove,
  onClose,
}: {
  p: TPlayer
  teams: string[]
  /** Teams with no room left. */
  full: boolean[]
  fixed: boolean
  canRemove: boolean
  onSave: (p: TPlayer) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(p.name)
  const [index, setIndex] = useState(indexText(p.handicapIndex))
  const [gender, setGender] = useState(p.gender)
  const [team, setTeam] = useState(p.team)
  const parsed = parseIndex(index)
  return (
    <div className="sheetback" onClick={onClose}>
      <div className="editsheet" role="dialog" aria-label={`Edit ${p.name}`} onClick={(e) => e.stopPropagation()}>
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="pcard-row even">
          <label>
            <span>Handicap</span>
            <HandicapInput value={index} onChange={setIndex} />
          </label>
          <GenderSelect value={gender} onChange={setGender} />
        </div>
        {teams.length > 0 && (
          <label className="field">
            Team
            <select value={team ?? ''} disabled={fixed} onChange={(e) => setTeam(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Not in a team yet</option>
              {teams.map((label, k) => (
                <option key={k} value={k} disabled={full[k]}>
                  {label}
                  {full[k] ? ' (full)' : ''}
                </option>
              ))}
            </select>
            {fixed && <span className="small">Fixed, because {p.name} is already in a round.</span>}
          </label>
        )}
        <button className="primary block" disabled={!name.trim() || parsed == null} onClick={() => onSave({ ...p, name: name.trim(), handicapIndex: parsed!, gender, team })}>
          Save
        </button>
        <div className="sheetlinks">
          <button className="link" onClick={onClose}>
            Cancel
          </button>
          {canRemove && (
            <button className="link bad" onClick={onRemove}>
              Remove player
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
