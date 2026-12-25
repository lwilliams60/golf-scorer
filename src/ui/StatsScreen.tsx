import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { go } from '../nav'
import type { Profile } from '../store/profile'
import { loadMyRounds, SNAPSHOT, type MyRound } from '../store/history'
import { benchmarkGaps, focusAreas, summarise, type Summary } from '../engine/stats'
import { approachTip, puttingTip, shortGameTip, statsView, teeTip, type StatsView, type Tip } from '../engine/statsView'
import { benchmarkFor, hcpLabel, playsLike, playsLikeLabel } from '../data/benchmarks'
import { shortDate } from './Insights'
import { ShareWithCoach } from './CoachShare'
import { PracticeLink } from './PracticeScreen'
import { TabBar } from './TabBar'
import { DistanceBars, DOT, FairwayGraphic, GreenGraphic, PuttingGraphic, Ring, TipBox } from './StatsCharts'

type Tab = 'overview' | 'tee' | 'approach' | 'short' | 'putting'
const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['tee', 'Off the tee'],
  ['approach', 'Approach'],
  ['short', 'Short game'],
  ['putting', 'Putting'],
]
const RANGES = [6, 10, 20, 0] as const

const pct = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)}%`)
const signed = (x: number | null, d = 1) => (x == null ? '–' : `${x > 0.04 ? '+' : x < -0.04 ? '−' : ''}${Math.abs(x).toFixed(d)}`)

type Tone = 'good' | 'bad' | ''
function tone(mine: number | null, theirs: number, lowerIsBetter = false): Tone {
  if (mine == null) return ''
  if (Math.abs(mine - theirs) < (lowerIsBetter ? 0.5 : 0.03)) return ''
  return (lowerIsBetter ? mine < theirs : mine > theirs) ? 'good' : 'bad'
}

function LevelPill({ stat, mine, t }: { stat: 'gir' | 'scrambling' | 'sandSaves' | 'putts'; mine: number | null; t: Tone }) {
  if (mine == null) return null
  return <span className={`lpill ${t}`}>{t ? `${t === 'good' ? '▲' : '▼'} Like ${playsLikeLabel(playsLike(stat, mine))}` : 'On your level'}</span>
}

function Mini({ label, value, sub, tone: t = '' }: { label: string; value: string; sub: string; tone?: Tone }) {
  return (
    <div className={`mini ${t}`}>
      <span className="l">{label}</span>
      <span className="v">{value}</span>
      <span className="l">{sub}</span>
    </div>
  )
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="legend">
      {items.map(([c, l]) => (
        <span key={l}>
          <i style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="muted small" style={{ margin: '8px 0 0' }}>
      {children}
    </p>
  )
}

export function StatsScreen({ profile }: { profile: Profile }) {
  const [mine, setMine] = useState<MyRound[] | null>(null)
  const [range, setRange] = useState<(typeof RANGES)[number]>(SNAPSHOT)
  const [tab, setTab] = useState<Tab>('overview')
  useEffect(() => {
    loadMyRounds(profile)
      .then(setMine)
      .catch(() => setMine([]))
  }, [profile])
  const list = useMemo(() => (range ? (mine ?? []).slice(0, range) : (mine ?? [])), [mine, range])
  const facts = useMemo(() => list.map((m) => m.facts), [list])
  const s = useMemo(() => summarise(facts), [facts])
  const v = useMemo(() => statsView(facts), [facts])
  const index = profile.handicapIndex
  const pick = (t: Tab) => {
    setTab(t)
    window.scrollTo({ top: 0 })
  }

  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
  const putts = facts.reduce((n, f) => n + f.holes.reduce((k, h) => k + (h.putts ?? 0), 0), 0)
  const heads: Record<Tab, [title: string, sub: string]> = {
    overview: ['Your stats', `Against a typical ${hcpLabel(index)}`],
    tee: ['Off the tee', `${count(v.tee.total, 'drive')} on par 4s and 5s`],
    approach: ['Approach', count(v.approach.total, 'approach shot')],
    short: ['Short game', `${count(v.scramble.chances, 'missed green')}`],
    putting: ['Putting', count(putts, 'putt')],
  }
  const [title, sub] = heads[tab]

  return (
    <div className="screen">
      <header className="shead">
        <div>
          <h1>{title}</h1>
          <p>{mine && mine.length > 0 ? sub : 'Every round you play adds to these'}</p>
        </div>
        {mine && mine.length > 0 && (
          <select aria-label="Rounds to include" value={range} onChange={(e) => setRange(Number(e.target.value) as (typeof RANGES)[number])}>
            {RANGES.map((r) => (
              <option key={r} value={r}>
                {r ? `Last ${r}` : 'All rounds'}
              </option>
            ))}
          </select>
        )}
      </header>
      {mine && mine.length > 0 && (
        <div className="stabs-wrap">
          <nav className="stabs" aria-label="Stats sections">
            {TABS.map(([id, label]) => (
              <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => pick(id)}>
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}
      <main className="pad stack withtabs">
        {!mine && <p className="muted">Loading…</p>}
        {mine && mine.length === 0 && (
          <section className="card">
            <h2 className="ct">Nothing here yet</h2>
            <p className="muted" style={{ margin: 0 }}>
              Play a round and your stats will appear here.
            </p>
          </section>
        )}
        {mine && mine.length > 0 && (
          <>
            {tab === 'overview' && <Overview s={s} v={v} index={index} list={list} profile={profile} mine={mine} />}
            {tab === 'tee' && <TeeTab s={s} v={v} index={index} />}
            {tab === 'approach' && <ApproachTab s={s} v={v} index={index} />}
            {tab === 'short' && <ShortTab s={s} v={v} index={index} />}
            {tab === 'putting' && <PuttingTab s={s} index={index} />}
          </>
        )}
      </main>
      <TabBar on="stats" />
    </div>
  )
}

function Overview({ s, v, index, list, profile, mine }: { s: Summary; v: StatsView; index: number; list: MyRound[]; profile: Profile; mine: MyRound[] }) {
  const b = benchmarkFor(index)
  const gaps = benchmarkGaps(s, index)
  const heroTone = tone(s.toParAvg, b.toPar, true)
  const rows: [string, number | null][] = [
    ['Off the tee', gaps.tee == null ? null : -gaps.tee],
    ['Approach', gaps.approach == null ? null : -gaps.approach],
    ['Short game', gaps.around == null ? null : -gaps.around],
    ['Putting', gaps.putting == null ? null : -gaps.putting],
  ]
  // The latest full rounds, oldest first, as columns next to the average.
  const cols = list
    .filter((m) => m.facts.holesPlayed === 18)
    .slice(0, 5)
    .reverse()
  const low = Math.min(...cols.map((m) => m.facts.gross))
  const spread = Math.max(6, Math.max(...cols.map((m) => m.facts.gross)) - low)
  const off = s.toParAvg == null ? 0 : s.toParAvg - b.toPar
  const max = Math.max(1.5, ...rows.map(([, x]) => Math.abs(x ?? 0)))
  const top = focusAreas(s, index)[0]
  const tip: Tip | null = top
    ? { title: `${top.title}.`, body: top.body }
    : rows.some(([, x]) => x != null)
      ? { title: 'No weak spots against your handicap.', body: `You're level with or ahead of a typical ${hcpLabel(index)} everywhere.` }
      : null
  const f = v.finish
  const per = (n: number) => (f.holes ? (n / f.holes) * 18 : 0)
  const seg: [string, string, number][] = [
    ['Birdies', 'fin-birdie', per(f.birdies)],
    ['Pars', 'fin-par', per(f.pars)],
    ['Bogeys', 'fin-bogey', per(f.bogeys)],
    ['Doubles+', 'fin-double', per(f.doubles)],
  ]
  return (
    <>
      <section className="card avgcard">
        <div>
          <span className="l">Scoring average</span>
          <span className="big">{s.scoringAvg == null ? '–' : s.scoringAvg.toFixed(1)}</span>
          <span className={`s ${heroTone || 'muted'}`}>
            {s.toParAvg == null ? 'No full rounds yet' : heroTone ? `${Math.abs(off).toFixed(1)} ${off < 0 ? 'better' : 'more'} than typical` : 'On your level'}
          </span>
        </div>
        {cols.length > 0 && (
          <div className="rcols">
            {cols.map((m) => (
              <button key={m.round.code} aria-label={`${m.facts.gross} at ${m.round.course.name}, ${shortDate(m.round.date)}`} onClick={() => go(`round/${m.round.code}`)}>
                {m.facts.gross}
                <i style={{ height: 40 + ((m.facts.gross - low) / spread) * 44 }} />
                <small>{shortDate(m.round.date)}</small>
              </button>
            ))}
          </div>
        )}
      </section>
      {s.toParAvg != null && (
        <div className="minis">
          <Mini label="To par" value={signed(s.toParAvg)} sub={`typical ${signed(b.toPar)}`} />
          <Mini label="Scoring like" value={playsLikeLabel(playsLike('toPar', s.toParAvg)).replace(/^an? | hcp$| golfer$/g, '')} sub="handicap" />
          <Mini label="Best round" value={v.best ? String(v.best.gross) : '–'} sub={v.best ? shortDate(v.best.date) : ''} />
        </div>
      )}

      <section className="card">
        <h2 className="ct">Where you gain and lose shots</h2>
        <p className="cs">Shots a round against a typical {hcpLabel(index)}</p>
        <div className="gl">
          {rows.map(([label, x]) => {
            const w = x == null ? 0 : (Math.abs(x) / max) * 50
            return (
              <div className="gl-row" key={label}>
                <span>{label}</span>
                <div className="gl-track">
                  {x != null && <i className={x >= 0 ? 'up' : 'dn'} style={x >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }} />}
                </div>
                <span className={`gl-v ${x == null ? '' : x >= 0 ? 'good' : 'bad'}`}>{x == null ? '–' : signed(x)}</span>
              </div>
            )
          })}
        </div>
      </section>
      <TipBox tip={tip} />

      <section className="card">
        <h2 className="ct">How your holes finish</h2>
        <p className="cs">Average per round</p>
        {f.holes ? (
          <>
            <div className="finish">
              {seg.map(([l, cls, n]) =>
                n >= 0.05 ? (
                  <div key={l} className={cls} style={{ flex: n }}>
                    {n >= 0.8 ? n.toFixed(1) : ''}
                  </div>
                ) : null,
              )}
            </div>
            <div className="finish-key">
              {seg.map(([l, cls, n]) => (
                <span key={l}>
                  <i className={cls} />
                  {l} {n.toFixed(1)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <Empty>No scores yet.</Empty>
        )}
      </section>
      <div className="minis">
        {v.byPar.map((p) => (
          <Mini key={p.par} label={`Par ${p.par}s`} value={p.avg == null ? '–' : p.avg.toFixed(1)} sub={p.avg == null ? 'none yet' : `${signed(p.avg - p.par, 2)} a hole`} />
        ))}
      </div>

      <section className="card">
        <h2 className="ct">Rounds</h2>
        <table className="standings">
          <tbody>
            {list.map((m) => (
              <tr key={m.round.code} onClick={() => go(`round/${m.round.code}`)}>
                <td>
                  {m.round.course.name}
                  <div className="muted small">{shortDate(m.round.date)}</div>
                </td>
                <td className="val">
                  {m.facts.gross}
                  {m.facts.holesPlayed < 18 ? ` (${m.facts.holesPlayed})` : ''} · {m.points} pts
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <ShareWithCoach profile={profile} mine={mine} />
    </>
  )
}

const vsTypical = (gap: number | null) => ({ value: signed(gap == null ? null : -gap), sub: 'shots a round', tone: (gap == null ? '' : gap <= 0 ? 'good' : 'bad') as Tone })

function TeeTab({ s, v, index }: { s: Summary; v: StatsView; index: number }) {
  const b = benchmarkFor(index)
  const t = tone(s.fairways, b.fairways)
  const diff = s.fairways == null ? 0 : Math.round(Math.abs(s.fairways - b.fairways) * 100)
  const legend: [string, string][] = [
    [DOT.good, 'Fairway'],
    [DOT.miss, 'Missed'],
  ]
  if (v.tee.bunker) legend.push([DOT.bunker, 'Bunker'])
  if (v.tee.penalty) legend.push([DOT.penalty, 'Penalty'])
  return (
    <>
      <section className="card">
        <h2 className="ct" style={{ marginBottom: 12 }}>
          Where your drives finish
        </h2>
        {v.tee.total ? (
          <>
            <FairwayGraphic v={v} />
            <Legend items={legend} />
          </>
        ) : (
          <Empty>Tap where each tee shot finished during a round and your drives will show up here.</Empty>
        )}
      </section>
      <div className="minis">
        <Mini
          label="Fairways"
          value={pct(s.fairways)}
          sub={s.fairways == null ? `typical ${pct(b.fairways)}` : t ? `${diff}% ${t === 'good' ? 'over' : 'under'} typical` : 'on your level'}
          tone={t}
        />
        <Mini label="Vs typical" {...vsTypical(benchmarkGaps(s, index).tee)} />
        <Mini label="Penalties" value={s.teePenaltiesPerRound == null ? '–' : s.teePenaltiesPerRound.toFixed(1)} sub="a round" />
      </div>
      <TipBox tip={teeTip(v, s, index)} />
      <PracticeLink area="long" s={s} />
    </>
  )
}

function ApproachTab({ s, v, index }: { s: Summary; v: StatsView; index: number }) {
  const b = benchmarkFor(index)
  return (
    <>
      <section className="card">
        <div className="sechead" style={{ marginBottom: 12 }}>
          <h2 className="ct">{s.gir == null ? 'Where your approaches finish' : `${pct(s.gir)} find the green`}</h2>
          <LevelPill stat="gir" mine={s.gir} t={tone(s.gir, b.gir)} />
        </div>
        {v.approach.total ? (
          <>
            <GreenGraphic v={v} />
            <Legend
              items={[
                [DOT.good, 'On the green'],
                [DOT.miss, 'Missed'],
                [DOT.bunker, 'Bunker'],
              ]}
            />
          </>
        ) : (
          <Empty>Tap where each approach finished during a round and they'll show up here.</Empty>
        )}
      </section>
      <section className="card">
        <div className="sechead" style={{ marginBottom: 12 }}>
          <h2 className="ct">Greens hit by distance</h2>
          <span className="muted small">yards</span>
        </div>
        <DistanceBars s={s} typical={b.gir} />
      </section>
      <div className="minis">
        <Mini label="Greens hit" value={s.gir == null ? '–' : (s.gir * 18).toFixed(1)} sub="a round" />
        <Mini label="Vs typical" {...vsTypical(benchmarkGaps(s, index).approach)} />
        <Mini label={`Typical ${hcpLabel(index)}`} value={pct(b.gir)} sub="greens" />
      </div>
      <TipBox tip={approachTip(v, s, index)} />
      <PracticeLink area="approach" s={s} />
    </>
  )
}

function ShortTab({ s, v, index }: { s: Summary; v: StatsView; index: number }) {
  const b = benchmarkFor(index)
  const scT = tone(s.scrambling, b.scrambling)
  const sdT = tone(s.sandSaves, b.sandSaves)
  return (
    <>
      <section className="card">
        <h2 className="ct">Getting up and down</h2>
        <p className="cs">After missing the green. The dark tick marks a typical {hcpLabel(index)}.</p>
        <div className="rings">
          <div>
            <Ring value={s.scrambling} typical={b.scrambling} good={scT === '' ? null : scT === 'good'} />
            <strong>Scrambling</strong>
            <span className="muted small">
              {v.scramble.saved} of {v.scramble.chances} · typical {pct(b.scrambling)}
            </span>
            {v.scramble.chances >= 3 && <LevelPill stat="scrambling" mine={s.scrambling} t={scT} />}
          </div>
          <div>
            <Ring value={s.sandSaves} typical={b.sandSaves} good={sdT === '' ? null : sdT === 'good'} />
            <strong>Sand saves</strong>
            <span className="muted small">
              {v.sand.saved} of {v.sand.chances} · typical {pct(b.sandSaves)}
            </span>
            {v.sand.chances >= 3 ? <LevelPill stat="sandSaves" mine={s.sandSaves} t={sdT} /> : <span className="muted small">Needs 3 bunker shots</span>}
          </div>
        </div>
      </section>
      <div className="minis two">
        <Mini label="Vs typical" {...vsTypical(benchmarkGaps(s, index).around)} />
        <Mini label="Missed greens" value={s.gir == null ? '–' : ((1 - s.gir) * 18).toFixed(1)} sub="a round" />
      </div>
      <TipBox tip={shortGameTip(v, index)} />
    </>
  )
}

function PuttingTab({ s, index }: { s: Summary; index: number }) {
  const b = benchmarkFor(index)
  const t = tone(s.puttsPerRound, b.putts, true)
  return (
    <>
      <section className="card">
        <div className="chead">
          <div>
            <p className="cs" style={{ marginBottom: 4 }}>
              Putts a round
            </p>
            <span className="bignum">{s.puttsPerRound == null ? '–' : s.puttsPerRound.toFixed(1)}</span>
          </div>
          <div className="chead-r">
            <LevelPill stat="putts" mine={s.puttsPerRound} t={t} />
            <span className="muted small">
              typical {hcpLabel(index)}: {b.putts.toFixed(1)}
            </span>
          </div>
        </div>
        <h3 className="csub">Average putts from each distance</h3>
        {s.puttsByBand.some((x) => x.holes) ? <PuttingGraphic s={s} /> : <Empty>Tap roughly how far your first putt was and you'll see this fill in.</Empty>}
      </section>
      <div className="minis">
        <Mini
          label="Three-putts"
          value={s.threePuttsPerRound == null ? '–' : s.threePuttsPerRound.toFixed(1)}
          sub="a round"
          tone={(s.threePuttsPerRound ?? 0) >= 1.5 ? 'bad' : ''}
        />
        <Mini label="Vs typical" {...vsTypical(benchmarkGaps(s, index).putting)} />
        <Mini label="Greens hit" value={s.puttsPerGir == null ? '–' : s.puttsPerGir.toFixed(1)} sub="putts each" />
      </div>
      <TipBox tip={puttingTip(s, index)} />
    </>
  )
}
