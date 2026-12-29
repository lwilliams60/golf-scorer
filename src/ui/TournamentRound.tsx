import { useEffect, useState } from 'react'
import { addToLibrary, allCourses, loadLibrary } from '../data/courses'
import {
  drawGroups, drawMatches, drawPairs, FORMATS, GROUP, groupSizes, matchPlaces, pairsIn, placedGroups, placedMatches, reorder, shotgun, sideSize, toPlaces,
  type Format, type Places, type TRound,
} from '../engine/tournament'
import type { Course, Prizes, Round } from '../engine/types'
import { CONTESTS, usualHoles } from '../engine/contests'
import { hasStarted, mostUsedTee, removeRound, saveRound, type Tournament } from '../store/tournament'
import { today } from '../today'
import { CourseEditor } from './CourseEditor'
import { CoursePicker, CourseReview } from './CoursePicker'
import { PrizePicker } from './Prizes'
import { GroupBoard } from './GroupBoard'

/** Adds a round to a tournament or changes one: format, course, then who plays who and where they start. */
export function TournamentRound({ t, before, lastCourse, onDone }: { t: Tournament; before?: { tr: TRound; round: Round | null }; lastCourse?: Course; onDone: () => void }) {
  const cup = t.setup.kind === 'cup'
  const started = hasStarted(before?.round)
  const [courses, setCourses] = useState<Course[]>(allCourses)
  const [course, setCourse] = useState<Course | undefined>(before?.round?.course ?? lastCourse)
  const [editing, setEditing] = useState<Course | 'new' | null>(null)
  const [reviewing, setReviewing] = useState<Course | null>(null)
  useEffect(() => {
    loadLibrary().then(setCourses)
  }, [])
  const [tee, setTee] = useState(before?.round ? mostUsedTee(before.round) : (course?.tees[0]?.name ?? ''))
  const [date, setDate] = useState(before?.tr.date ?? t.rounds.at(-1)?.date ?? today())
  const [format, setFormat] = useState<Format>(before?.tr.format ?? 'fourball')
  const [allowance, setAllowance] = useState(String(Math.round((before?.tr.allowance ?? 1) * 100)))
  const sides = [0, 1].map((s) => t.players.filter((p) => p.team === s).map((p) => p.id))
  const blank = (): Places => Array<null>(GROUP * Math.max(1, cup ? Math.ceil(Math.min(sides[0].length, sides[1].length) / 2) : groupSizes(t.players.length).length)).fill(null)
  const [places, setPlaces] = useState<Places>(() => (!before ? blank() : before.tr.matches ? matchPlaces(before.tr.matches) : toPlaces(before.tr.groups.map((g) => g.players))))
  const [spread, setSpread] = useState(before?.tr.groups.some((g) => g.start > 0) ?? false)
  /** Start holes the organiser chose, over the ones worked out. */
  const [picked, setPicked] = useState<Record<number, number>>(() => (spread ? Object.fromEntries(before!.tr.groups.map((g, k) => [k, g.start])) : {}))
  const [prizes, setPrizes] = useState<Prizes>(before?.tr.prizes ?? {})
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)

  function chooseCourse(c: Course) {
    setCourses((cs) => [c, ...cs.filter((x) => x.id !== c.id)])
    setCourse(c)
    setTee(c.tees[0]?.name ?? '')
    // The holes belong to the course, so start again from its usual ones.
    setPrizes((was) => Object.fromEntries(CONTESTS.filter(({ id }) => was[id]).map(({ id }) => [id, usualHoles(c, id)])))
  }
  function chooseFormat(f: Format) {
    // The same people stay in the same groups. Pairs sit in a different order from singles.
    if (sideSize(f) !== sideSize(format)) setPlaces(reorder(places))
    setFormat(f)
  }

  if (editing)
    return (
      <CourseEditor
        course={editing === 'new' ? undefined : editing}
        onCancel={() => setEditing(null)}
        onSave={(c) => {
          addToLibrary(c)
          chooseCourse(c)
          setEditing(null)
          setReviewing(null)
        }}
      />
    )
  if (reviewing)
    return (
      <CourseReview
        course={reviewing}
        onCancel={() => setReviewing(null)}
        onFix={() => setEditing(reviewing)}
        onUse={() => {
          addToLibrary(reviewing)
          chooseCourse(reviewing)
          setReviewing(null)
        }}
      />
    )

  const holes = course?.holes.map((h) => h.n) ?? Array.from({ length: 18 }, (_, i) => i + 1)
  const count = places.length / GROUP
  const worked = shotgun(count, holes.length)
  const starts = Array.from({ length: count }, (_, g) => (spread ? Math.min(picked[g] ?? worked[g], holes.length - 1) : 0))
  const earlier = t.rounds.filter((r) => r.id !== before?.tr.id).flatMap((r) => r.groups.map((g) => g.players))
  const { matches, short } = cup ? placedMatches(places, format) : { matches: undefined, short: 0 }
  const groups = placedGroups(places, starts)
  const allowanceOk = cup || (/^\d{1,3}$/.test(allowance.trim()) && Number(allowance) <= 100)
  const chosen: Prizes = Object.fromEntries(Object.entries(prizes).filter(([, h]) => h))
  const prizesOk = Object.values(chosen).every((h) => h.length)
  const ready = Boolean(prizesOk && course && date && groups.length && !short && allowanceOk && (!cup || matches!.length))
  const draw = (p: Places) => {
    setPlaces(p)
    // Everyone's place has changed, so go back to holes spread evenly.
    setPicked({})
  }
  // In a teams event, a team of two is a pair and is never split.
  const pairs = t.setup.kind === 'teams' ? pairsIn(t.players, t.setup.teams.length) : []
  const bigTeams = t.setup.kind === 'teams' && t.setup.teams.some((_, k) => t.players.filter((p) => p.team === k).length > 2)
  const randomise = () => {
    if (cup) return draw(matchPlaces(drawMatches(sides[0], sides[1], format, earlier)))
    const others = t.players.map((p) => p.id).filter((id) => !pairs.flat().includes(id))
    draw(toPlaces(pairs.length ? drawPairs(pairs, others, earlier) : drawGroups(others, earlier)))
  }
  const byTeam = () => draw(toPlaces(t.setup.teams.flatMap((_, k) => drawGroups(t.players.filter((p) => p.team === k).map((p) => p.id), earlier)).filter((g) => g.length)))
  const canDraw = cup ? Math.min(sides[0].length, sides[1].length) >= sideSize(format) : t.players.length > 0
  const spare = cup ? Math.abs(sides[0].length - sides[1].length) : 0

  async function save() {
    if (!course || !ready) return
    setBusy(true)
    await saveRound(t, { date, course, tee, groups, ...(Object.keys(chosen).length ? { prizes: chosen } : {}), ...(cup ? { format, matches } : { allowance: Number(allowance) / 100 }) }, before)
    onDone()
  }

  return (
    <div className="screen">
      <header className="top">
        <button className="link" onClick={onDone}>
          ‹ Back
        </button>
        <h1>{before ? 'Edit round' : `Round ${t.rounds.length + 1}`}</h1>
      </header>
      <main className="pad">
        {started && <p className="warn small">Scores have started, so the {cup ? 'format and course are' : 'course is'} fixed. You can still move players. Their scores go with them.</p>}
        {cup && (
          <>
            <h2>Format</h2>
            <div className="chips">
              {FORMATS.map((f) => (
                <button key={f.id} className={`chip ${format === f.id ? 'on' : ''}`} aria-pressed={format === f.id} disabled={started} onClick={() => chooseFormat(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            <p className="muted small">{FORMATS.find((f) => f.id === format)!.help}</p>
          </>
        )}
        <h2>Course</h2>
        {started ? (
          <p>{course?.name}</p>
        ) : (
          <CoursePicker courses={courses} selected={course} onPick={chooseCourse} onCheck={setReviewing} onAddByHand={() => setEditing('new')} />
        )}
        <div className="row2">
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            Tees for everyone
            <select value={tee} disabled={!course || started} onChange={(e) => setTee(e.target.value)}>
              {!course && <option value="">Choose a course</option>}
              {course?.tees.map((x) => (
                <option key={x.name}>{x.name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted small">Each player can change their own tees on the scorecard.</p>
        {!cup && (
          <label className="field">
            Handicap allowance %
            <input inputMode="numeric" value={allowance} disabled={started} onChange={(e) => setAllowance(e.target.value)} />
            <span className="small">{allowanceOk ? '100 gives everyone their full handicap. 95 is usual with 30 or more players.' : 'A whole number from 0 to 100.'}</span>
          </label>
        )}

        <div className="sechead groupsh">
          <h2>{cup ? 'Matches' : 'Groups'}</h2>
          {places.some(Boolean) && !started && (
            <button className="link small" onClick={() => draw(blank())}>
              Clear
            </button>
          )}
        </div>
        {/* Once people are out on the course, only changes made by hand. */}
        {!started && (
          <button className="primary block draw" disabled={!canDraw} onClick={randomise}>
            {cup ? 'Randomise matches' : 'Randomise groups'}
          </button>
        )}
        {bigTeams && !started && (
          <button className="secondary block" style={{ marginTop: 8 }} onClick={byTeam}>
            Keep each team together
          </button>
        )}
        <p className="muted small">
          {!canDraw && cup
            ? `Put at least ${sideSize(format)} ${sideSize(format) === 1 ? 'player' : 'players'} in each team first.`
            : `${started ? 'Tap' : 'Or tap'} a ${pairs.length ? 'name' : 'player'} to place them, and tap two places to swap.${pairs.length ? ' Pairs always stay together.' : ''}${earlier.length && !started ? ' Randomise mixes people up from earlier rounds.' : ''}`}
          {canDraw && spare > 0 && ` ${t.setup.teams[sides[0].length > sides[1].length ? 0 : 1]} ${spare === 1 ? 'has one more player' : `has ${spare} more players`}, so ${spare === 1 ? 'one sits' : `${spare} sit`} out.`}
        </p>
        <div className="seg" role="group" aria-label="Where groups start">
          {[false, true].map((v) => (
            <button key={`${v}`} className={spread === v ? 'on' : ''} aria-pressed={spread === v} onClick={() => setSpread(v)}>
              {v ? 'Different holes' : `All start on hole ${holes[0]}`}
            </button>
          ))}
        </div>
        <GroupBoard
          players={t.players}
          teams={t.setup.teams}
          format={cup ? format : undefined}
          pairs={pairs}
          places={places}
          onChange={setPlaces}
          starts={spread ? starts : null}
          onStart={(g, hole) => setPicked({ ...picked, [g]: hole })}
          holes={holes}
        />
        <button className="secondary block" onClick={() => setPlaces([...places, null, null, null, null])}>
          + Add a group
        </button>
        {cup && matches!.length > 0 && (
          <p className="muted small">
            {matches!.length} {matches!.length === 1 ? 'match, 1 point' : `matches, ${matches!.length} points`} to play for.{format === 'singles' && matches!.length > 1 ? ' Two matches go out in each group.' : ''}
          </p>
        )}
        {short > 0 && <p className="warn small">{short === 1 ? 'One match is' : `${short} matches are`} missing a player. Fill the empty places, or take the others out.</p>}
        <h2>
          Prizes <span className="muted small">optional</span>
        </h2>
        <PrizePicker course={course} value={prizes} onChange={setPrizes} />
        {!course && <p className="muted small">Choose a course to save the round.</p>}
        <button className="primary block" disabled={!ready || busy} onClick={save}>
          {busy ? 'Saving…' : before ? 'Save changes' : 'Add round'}
        </button>
        {before && !started && (
          <button
            className="link bad"
            style={{ marginTop: 10 }}
            onClick={async () => {
              if (!removing) return setRemoving(true)
              await removeRound(t, before.tr)
              onDone()
            }}
          >
            {removing ? 'Tap again to delete this round' : 'Delete round'}
          </button>
        )}
      </main>
    </div>
  )
}
