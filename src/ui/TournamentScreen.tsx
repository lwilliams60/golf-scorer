import { useEffect, useMemo, useState } from 'react'
import { go } from '../nav'
import { missingScores } from '../engine/finish'
import { cupBoard, displaced, formatLabel, leaderboard, matchLines, playerLimit, points, type CupBoard, type TRound } from '../engine/tournament'
import type { Clip, Round } from '../engine/types'
import { hiddenKey } from '../store/history'
import { forgetTournament, myPlayerIn, setMyPlayerIn, type Profile } from '../store/profile'
import { key, writeMany, type StoredPlayer } from '../store/round'
import { currentRound, datesText, deleteTournament, dayText, hasStarted, tkey, useRounds, useTournament, type Tournament } from '../store/tournament'
import { ClipViewer } from './ClipViewer'
import { MatchRows } from './MatchRows'
import { PrizeRows } from './Prizes'
import { PlayerCard } from './PlayerCard'
import { TournamentForm } from './TournamentForm'
import { InviteButton, InviteCard } from './TournamentInvite'
import { TournamentPlayers } from './TournamentPlayers'
import { TournamentRound } from './TournamentRound'

type View = { at: 'scores' } | { at: 'players' } | { at: 'details' } | { at: 'round'; id?: string } | { at: 'card'; code: string; pid: string }

/** One page for the whole tournament: the live score, every round, and the players. */
export function TournamentScreen({ code, profile }: { code: string; profile: Profile }) {
  const { tournament: t, deleted, status, pending } = useTournament(code)
  const rounds = useRounds(t?.rounds.map((r) => r.code) ?? [])
  const [view, setViewState] = useState<View>({ at: 'scores' })
  const [clips, setClips] = useState<{ ids: string[]; first: string } | null>(null)
  const me = myPlayerIn(code)
  useEffect(() => {
    if (deleted) forgetTournament(code)
  }, [deleted, code])
  const setView = (v: View) => {
    setViewState(v)
    window.scrollTo({ top: 0 })
  }

  if (!t || !me || !t.players.some((p) => p.id === me)) {
    const waiting = !t && status === 'loading'
    return (
      <div className="screen">
        <Head title={t?.setup.name ?? (waiting ? 'Loading…' : deleted ? 'Tournament deleted' : status === 'offline' ? 'No signal' : 'Tournament not found')} />
        <main className="pad">
          {t ? (
            <button className="primary block" onClick={() => go(`join/${code}`)}>
              Join this tournament
            </button>
          ) : (
            !waiting && <p>{deleted ? 'The organiser has deleted this tournament. Any round you have scores in is still in your rounds.' : status === 'offline' ? "This tournament isn't saved on this phone yet. It will open by itself when your signal returns." : 'Check the code and try again.'}</p>
          )}
        </main>
      </div>
    )
  }

  const organiser = me === t.setup.createdBy
  if (view.at === 'details')
    return (
      <TournamentForm
        setup={t.setup}
        inIt={t.players.length}
        locked={t.rounds.length > 0}
        title="Tournament details"
        action="Save changes"
        onBack={() => setView({ at: 'players' })}
        onSave={async (s) => {
          const next = { ...t.setup, ...s }
          const out = t.rounds.length ? [] : displaced(next, t.players)
          await writeMany(code, { [tkey.setup]: next, ...Object.fromEntries(out.map((p) => [tkey.player(p.id), { ...p, team: null }])) })
          setView({ at: 'players' })
        }}
      />
    )
  if (view.at === 'round') {
    const tr = t.rounds.find((r) => r.id === view.id)
    const last = t.rounds.at(-1)
    return <TournamentRound t={t} before={tr && { tr, round: rounds[tr.code] ?? null }} lastCourse={(last && rounds[last.code]?.course) ?? undefined} onDone={() => setView({ at: 'scores' })} />
  }
  const card = view.at === 'card' ? rounds[view.code] : null

  /** The scorecard is an ordinary round. Make sure this phone knows who it is there. */
  async function openCard(tr: TRound) {
    setMyPlayerIn(tr.code, me!)
    const p = rounds[tr.code]?.players.find((x) => x.id === me) as StoredPlayer | undefined
    if (p && p.profileId !== profile.id) await writeMany(tr.code, { [key.player(me!)]: { ...p, profileId: profile.id } })
    go(`round/${tr.code}`)
  }

  const tabs: [View['at'], string][] = [
    ['scores', 'Scores'],
    ['players', t.setup.kind === 'singles' ? 'Players' : 'Teams'],
  ]
  return (
    <div className="screen">
      <Head title={t.setup.name} sub={[KIND_TEXT[t.setup.kind], datesText(t)].filter(Boolean).join(' · ')} pending={pending} />
      <div className="rlinks">
        <InviteButton t={t} />
      </div>
      <div className="rtabs">
        <nav className="tabs">
          {tabs.map(([at, label]) => (
            <button key={at} className={view.at === at || (at === 'scores' && view.at === 'card') ? 'on' : ''} onClick={() => setView({ at } as View)}>
              {label}
            </button>
          ))}
        </nav>
      </div>
      {view.at === 'card' && card && (
        <PlayerCard round={card} pid={view.pid} onBack={() => setView({ at: 'scores' })} onOpen={(list: Clip[], id) => setClips({ ids: list.map((c) => c.id), first: id })} />
      )}
      {view.at === 'card' && card && clips && (
        <ClipViewer
          round={card}
          clips={(card.clips ?? []).filter((c) => clips.ids.includes(c.id))}
          first={clips.first}
          me={me}
          set={(k, v) => writeMany(card.code, { [k]: v })}
          onClose={() => setClips(null)}
        />
      )}
      {view.at === 'scores' && (
        <main className="pad">
          <Scores t={t} rounds={rounds} me={me} organiser={organiser} onOpen={openCard} onPlayer={(c, pid) => setView({ at: 'card', code: c, pid })} onEdit={(id) => setView({ at: 'round', id })} onPlayers={() => setView({ at: 'players' })} />
        </main>
      )}
      {view.at === 'players' && (
        <main className="pad">
          <TournamentPlayers t={t} me={me} rounds={rounds} organiser={organiser} onEditDetails={() => setView({ at: 'details' })} />
        </main>
      )}
      {(view.at === 'scores' || view.at === 'players') && <Remove t={t} rounds={rounds} organiser={organiser} profile={profile} />}
    </div>
  )
}

/** Taking a tournament off your own list, and for the organiser, deleting it for everyone. */
function Remove({ t, rounds, organiser, profile }: { t: Tournament; rounds: Record<string, Round | null>; organiser: boolean; profile: Profile }) {
  const [leaving, setLeaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const others = t.players.length - 1
  const scored = t.rounds.some((r) => hasStarted(rounds[r.code]))
  return (
    <div className="pad removes">
      <button
        className="link"
        onClick={async () => {
          if (!leaving) return setLeaving(true)
          forgetTournament(t.code)
          await writeMany(t.code, { [hiddenKey(profile.id)]: true })
          go('')
        }}
      >
        {leaving ? `Tap again to take it off your list. Code ${t.code} brings it back.` : 'Take off my list'}
      </button>
      {organiser && (
        <button className="link bad" onClick={() => setAsking(true)}>
          Delete tournament
        </button>
      )}
      {asking && (
        <div className="sheetback" onClick={() => !busy && setAsking(false)}>
          <div className="editsheet" role="dialog" aria-label="Delete tournament" onClick={(e) => e.stopPropagation()}>
            <h2>Delete {t.setup.name}?</h2>
            <p>
              {others > 0 ? `It goes for you and the ${others === 1 ? 'other player' : `${others} other players`}, and can't be brought back.` : "It can't be brought back."}
              {scored && ' Rounds with scores stay in each player\'s own rounds and stats.'}
            </p>
            {failed && <p className="warn small">Couldn't reach the server, so nothing was deleted. Try again when you have a signal.</p>}
            <button
              className="primary block danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setFailed(false)
                try {
                  await deleteTournament(t, rounds)
                  go('')
                } catch {
                  setFailed(true)
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Deleting…' : 'Delete tournament'}
            </button>
            <button className="secondary block" style={{ marginTop: 10 }} disabled={busy} onClick={() => setAsking(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const KIND_TEXT = { cup: 'Ryder Cup style', teams: 'Teams', singles: 'Singles' }

function Head({ title, sub, pending = 0 }: { title: string; sub?: string; pending?: number }) {
  return (
    <header className="rhead">
      <button className="iconbtn" aria-label="Back to home" onClick={() => go('')}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {pending > 0 && (
        <span className="sync waiting" title="Waiting for signal">
          {pending}↑
        </span>
      )}
    </header>
  )
}

function Scores({
  t,
  rounds,
  me,
  organiser,
  onOpen,
  onPlayer,
  onEdit,
  onPlayers,
}: {
  t: Tournament
  rounds: Record<string, Round | null>
  me: string
  organiser: boolean
  onOpen: (tr: TRound) => void
  onPlayer: (code: string, pid: string) => void
  onEdit: (id?: string) => void
  onPlayers: () => void
}) {
  const cup = t.setup.kind === 'cup'
  const lines = useMemo(() => new Map(t.rounds.map((r) => [r.id, matchLines(r, rounds[r.code])])), [t.rounds, rounds])
  const board = cupBoard([...lines.values()].flat())
  const finished = (tr: TRound) => {
    const round = rounds[tr.code]
    if (!round || !hasStarted(round)) return false
    return cup ? lines.get(tr.id)!.every((l) => l.finished) : missingScores(round, round.players.map((p) => p.id)).length === 0
  }
  const now = currentRound(t.rounds, finished)
  const at = now ? t.rounds.indexOf(now) : 0
  // The round being played, then what's still to come, then what's been played, latest first.
  const order = [...t.rounds.slice(at), ...t.rounds.slice(0, at).reverse()]
  const name = (id: string) => t.players.find((p) => p.id === id)?.name ?? '?'
  const noTeams = t.setup.teams.length > 0 && t.players.some((p) => p.team === null)
  const room = t.players.length < playerLimit(t.setup)

  return (
    <>
      {cup && t.rounds.length > 0 && <Hero t={t} board={board} />}
      {!cup && t.rounds.length > 0 && <Table t={t} rounds={rounds} me={me} onPlayer={onPlayer} />}
      {t.rounds.length === 0 && organiser && room && <InviteCard t={t} />}
      {t.rounds.length === 0 && (
        <section className="card">
          <h2 className="ct">{organiser ? 'Get it ready' : 'Nearly ready'}</h2>
          {organiser ? (
            <ol className="steps">
              <li className={t.players.length > 1 ? 'done' : ''}>Share the link so players add themselves, or add them yourself.</li>
              {t.setup.teams.length > 0 && <li className={t.players.length > 1 && !noTeams ? 'done' : ''}>Choose the teams, or randomise them.</li>}
              <li>Add the first round.</li>
            </ol>
          ) : (
            <p className="muted">The organiser hasn't added a round yet. It will show here when they do.</p>
          )}
          {organiser && (t.players.length < 2 || noTeams) && (
            <button className="secondary block" onClick={onPlayers}>
              {t.players.length < 2 ? 'Add players myself' : 'Choose teams'}
            </button>
          )}
        </section>
      )}
      {order.map((tr) => {
        const round = rounds[tr.code]
        const group = tr.groups.findIndex((g) => g.players.includes(me))
        const mine = tr.groups[group]
        const shotgun = tr.groups.some((g) => g.start > 0)
        const hole = (start: number) => round?.course.holes[start]?.n ?? start + 1
        const ls = lines.get(tr.id)!
        const b = cupBoard(ls)
        const live = hasStarted(round)
        const over = finished(tr)
        return (
          <section className="result tround" key={tr.id}>
            <div className="reshead">
              <h3>
                {dayText(tr.date)}
                {tr.format ? ` · ${formatLabel(tr.format)}` : ` · Round ${t.rounds.indexOf(tr) + 1}`}
              </h3>
              <span className="muted small">{over ? (cup ? `${points(b.points[0])} – ${points(b.points[1])}` : 'Finished') : live ? 'Live' : 'Not started'}</span>
            </div>
            <p className="muted small">
              {tr.courseName}
              {mine && ` · You're in group ${group + 1}${shotgun ? `, starting on hole ${hole(mine.start)}` : ''}`}
            </p>
            {cup && <MatchRows lines={ls} name={name} me={me} />}
            {mine && round && (
              <button className={`${tr === now ? 'primary' : 'secondary'} block`} onClick={() => onOpen(tr)}>
                Open my scorecard
              </button>
            )}
            {round && <PrizeRows round={round} />}
            <details>
              <summary>Groups{shotgun ? ' and starting holes' : ''}</summary>
              <ol className="glist">
                {tr.groups.map((g, k) => (
                  <li key={k}>
                    <strong>
                      Group {k + 1}
                      {shotgun ? ` · hole ${hole(g.start)}` : ''}
                    </strong>
                    <span className="muted">{g.players.map(name).join(', ')}</span>
                  </li>
                ))}
              </ol>
            </details>
            {organiser && round && (
              <button className="link" onClick={() => onEdit(tr.id)}>
                Edit round ›
              </button>
            )}
          </section>
        )
      })}
      {organiser && (t.rounds.length > 0 || (t.players.length > 1 && !noTeams)) && (
        <button className={`${t.rounds.length ? 'secondary' : 'primary'} block`} onClick={() => onEdit()}>
          {t.rounds.length ? '+ Add another round' : 'Add the first round'}
        </button>
      )}
    </>
  )
}

function Hero({ t, board }: { t: Tournament; board: CupBoard }) {
  const left = board.matches - board.finished
  const [a, b] = board.points
  const won = a >= board.toWin ? 0 : b >= board.toWin ? 1 : null
  return (
    <section className="cuphero" aria-label="Score">
      {[0, 1].map((s) => (
        <div key={s}>
          <span>
            <i className={`tdot t${s}`} />
            {t.setup.teams[s]}
          </span>
          <strong>{points(board.points[s])}</strong>
        </div>
      ))}
      <p>
        {left === 0
          ? won === null
            ? 'Finished level'
            : `${t.setup.teams[won]} win`
          : won !== null
            ? `${t.setup.teams[won]} can't be caught · ${left} still playing`
            : `${points(board.toWin)} to win · As it stands ${points(board.projected[0])} – ${points(board.projected[1])}`}
      </p>
    </section>
  )
}

/** Teams or players in order, over every round or just one. */
function Table({ t, rounds, me, onPlayer }: { t: Tournament; rounds: Record<string, Round | null>; me: string; onPlayer: (code: string, pid: string) => void }) {
  const [only, setOnly] = useState<string | null>(null)
  const chosen = t.rounds.filter((r) => only === null || r.id === only)
  const rows = useMemo(() => leaderboard(t.setup, t.players, chosen.map((tr) => ({ tr, round: rounds[tr.code] ?? null }))), [t, rounds, only]) // eslint-disable-line react-hooks/exhaustive-deps
  const several = chosen.length > 1
  const teams = t.setup.kind === 'teams'
  const myTeam = t.players.find((p) => p.id === me)?.team
  const unit = t.setup.scoring === 'stroke' ? 'Net score to par' : 'Stableford points'
  /** The latest round someone has a score in. */
  const cardFor = (pid: string) => [...chosen].reverse().find((r) => rounds[r.code]?.scores[pid]?.some((v) => v != null))
  return (
    <section className="result">
      <h3>Leaderboard</h3>
      <p className="muted small">
        {unit}
        {teams && `, best ${t.setup.counting ?? 2} in the team on each hole`}
      </p>
      {t.rounds.length > 1 && (
        <div className="chips roundpick">
          <button className={`chip ${only === null ? 'on' : ''}`} onClick={() => setOnly(null)}>
            Overall
          </button>
          {t.rounds.map((r, k) => (
            <button key={r.id} className={`chip ${only === r.id ? 'on' : ''}`} onClick={() => setOnly(r.id)}>
              Round {k + 1}
            </button>
          ))}
        </div>
      )}
      <table className="standings">
        <tbody>
          {rows.map((r) => {
            const at = teams ? undefined : cardFor(r.id)
            const holes = chosen.length ? (rounds[chosen.at(-1)!.code]?.course.holes.length ?? 18) : 18
            const detail = [several && r.rounds.map((s) => s ?? '–').join(' · '), !teams && r.thru > 0 && r.thru < holes && `thru ${r.thru}`].filter(Boolean).join(' · ')
            const text = (
              <>
                <span className={r.id === me || (teams && `${myTeam}` === r.id) ? 'mine' : ''}>{r.label}</span>
                {detail && <span className="muted small">{detail}</span>}
              </>
            )
            return (
              <tr key={r.id}>
                <td className="pos">{r.place}</td>
                <td>
                  {at ? (
                    <button className="rowlink" aria-label={`Open ${r.label}'s scorecard`} onClick={() => onPlayer(at.code, r.id)}>
                      {text}
                    </button>
                  ) : (
                    <span className="rowlink">{text}</span>
                  )}
                </td>
                <td className="val">{r.display}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
