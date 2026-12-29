import { describe, expect, it } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import { canOpen, holeNeeds } from './finish'
import { scoreGame } from './games'
import {
  cupBoard, displaced, drawGroups, drawMatches, drawPairs, drawTeams, groupSizes, leaderboard, matchPlaces, matchLines, metBefore, pairOff, pairsIn, placedGroups, placedMatches, placeSide, points, reorder, roundGames, shotgun,
  teamFull, type Format, type Match, type TournamentSetup, type TPlayer, type TRound,
} from './tournament'
import type { Course, Round } from './types'

const course: Course = { id: 'nc', ...courseJson } as Course
const PARS = course.holes.map((h) => h.par_m)
// A 2.9 index plays off 0 from the Silver tees.
const mk = (id: string, team: number | null, index = 2.9): TPlayer => ({ id, name: id, handicapIndex: index, gender: 'm', team, joined: 0 })
const card = (over: Record<number, number> = {}) => PARS.map((p, i) => p + (over[i + 1] ?? 0))

/** The same steady random numbers every time. */
const seeded = (seed = 1) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

function play(setup: Pick<TournamentSetup, 'kind' | 'scoring'>, players: TPlayer[], tr: Partial<TRound>, scores: Round['scores'], teamScores: Round['teamScores'] = {}) {
  const full: TRound = { id: 'x', code: 'ABCDEF', date: '2027-05-07', courseName: '', groups: [{ players: players.map((p) => p.id), start: 0 }], created: 0, ...tr }
  const round: Round = {
    id: 'ABCDEF', code: 'ABCDEF', name: '', date: full.date, course,
    players: players.map((p) => ({ id: p.id, name: p.name, handicapIndex: p.handicapIndex, gender: p.gender, tee: 'Silver' })),
    groups: full.groups.map((g, k) => ({ id: `g${k + 1}`, players: g.players, start: g.start, scorer: null })),
    games: roundGames(setup.kind, setup.scoring, full),
    scores, teamScores, stats: {}, wolf: {}, createdBy: players[0].id, updatedAt: 0,
  }
  return { tr: full, round }
}

describe('cup', () => {
  const ps = [mk('a1', 0), mk('a2', 0), mk('a3', 0), mk('b1', 1), mk('b2', 1), mk('b3', 1)]
  const cup = { kind: 'cup' as const }
  it('gives a point for a win and half for a halved match', () => {
    const matches = pairOff(['a1', 'a2', 'a3'], ['b1', 'b2', 'b3'], 'singles')
    const { tr, round } = play(cup, ps, { format: 'singles', matches }, { a1: PARS.map((p) => p - 1), b1: PARS, a2: PARS, b2: PARS, a3: [5], b3: [4] })
    const lines = matchLines(tr, round)
    expect(lines.map((l) => l.badge)).toEqual(['10 & 8', 'Halved', '1 UP · 1'])
    const board = cupBoard(lines)
    expect(board).toMatchObject({ points: [1.5, 0.5], projected: [1.5, 1.5], matches: 3, finished: 2, toWin: 2 })
    expect([points(1.5), points(0.5), points(0), points(3)]).toEqual(['1½', '½', '0', '3'])
  })
  it('scores every pairs format', () => {
    const matches: Match[] = [{ a: ['a1', 'a2'], b: ['b1', 'b2'] }]
    for (const format of ['foursomes', 'greensomes', 'scramble'] as Format[]) {
      const { tr, round } = play(cup, ps, { format, matches }, {}, { 'a1+a2': card({ 1: -1 }), 'b1+b2': card() })
      expect(matchLines(tr, round)[0]).toMatchObject({ badge: '1 UP', points: [1, 0] })
    }
    const { tr, round } = play(cup, ps, { format: 'fourball', matches }, { a1: card(), a2: card({ 5: 3 }), b1: card({ 2: 1 }), b2: card({ 2: 1 }) })
    expect(matchLines(tr, round)[0]).toMatchObject({ badge: '1 UP', points: [1, 0] })
  })
  it('gives pairs their WHS shots', () => {
    // Course handicaps 10 and 20 against 0 and 0.
    const mixed = [mk('a1', 0, 12.9), mk('a2', 0, 22.9), mk('b1', 1), mk('b2', 1)]
    const matches: Match[] = [{ a: ['a1', 'a2'], b: ['b1', 'b2'] }]
    const shots = (format: Format) => {
      const { round } = play(cup, mixed, { format, matches }, {}, { 'a1+a2': card(), 'b1+b2': card() })
      return /get (\d+)/.exec(scoreGame(round, round.games[0]).note!)?.[1]
    }
    expect([shots('foursomes'), shots('greensomes'), shots('scramble')]).toEqual(['15', '14', '7'])
  })
  it('scores a plus handicap in every kind of game', () => {
    // An index of 0.9 is a course handicap of +2 here, so 12.9 gets 12 shots from it.
    const [plus, ten] = [mk('a1', 0, 0.9), mk('b1', 1, 12.9)]
    const par = { a1: card(), b1: card() }
    const total = (scoring: 'stableford' | 'stroke') => {
      const s: TournamentSetup = { name: '', kind: 'singles', teams: [], scoring, createdBy: 'a1' }
      return leaderboard(s, [plus, ten], [play(s, [plus, ten], {}, par)]).map((r) => [r.id, r.display])
    }
    expect(total('stableford')).toEqual([['b1', '46'], ['a1', '34']])
    expect(total('stroke')).toEqual([['b1', '−10'], ['a1', '+2']])
    // Shots go back on the easiest holes, stroke index 17 and 18.
    const { round } = play({ kind: 'singles', scoring: 'stableford' }, [plus], {}, { a1: card() })
    const lost = course.holes.filter((_, i) => {
      const alone = { ...round, scores: { a1: PARS.map((p, k) => (k === i ? p : null)) } }
      return scoreGame(alone, alone.games[0]).standings[0].value === 1
    })
    expect(lost.map((h) => h.si_m).sort()).toEqual([17, 18])
    const single = play(cup, [plus, ten], { format: 'singles', matches: [{ a: ['a1'], b: ['b1'] }] }, par).round
    expect(scoreGame(single, single.games[0]).note).toContain('b1 gets 12')
    // Half of +2 and +1 is +1½, which rounds up to +1. The other pair are off 0.
    const pairs = [mk('a1', 0, 0.9), mk('a2', 0, 1.9), mk('b1', 1), mk('b2', 1)]
    const two = play(cup, pairs, { format: 'foursomes', matches: [{ a: ['a1', 'a2'], b: ['b1', 'b2'] }] }, {}).round
    expect(scoreGame(two, two.games[0]).note).toContain('b1 & b2 get 1')
  })
  it('counts a match from the hole the group teed off on', () => {
    const matches: Match[] = [{ a: ['a1'], b: ['b1'] }]
    const from10 = (xs: number[]) => PARS.map((p, i) => (i >= 9 && i < 9 + xs.length ? p + xs[i - 9] : null))
    const { tr, round } = play(cup, ps, { format: 'singles', matches, groups: [{ players: ['a1', 'b1'], start: 9 }] }, { a1: from10([0, 0, 0]), b1: from10([1, 0, 1]) })
    expect(matchLines(tr, round)[0].badge).toBe('2 UP · 3')
    round.groups[0].start = 0
    expect(matchLines(tr, round)[0].badge).toBe('v')
  })
  it('puts two singles matches in each group of four', () => {
    const singles = matchPlaces(pairOff(['a', 'b', 'c'], ['x', 'y', 'z'], 'singles'))
    expect(placedGroups(singles, [0, 9])).toEqual([{ players: ['a', 'x', 'b', 'y'], start: 0 }, { players: ['c', 'z'], start: 9 }])
    expect(placedMatches(singles, 'singles')).toEqual({ matches: [{ a: ['a'], b: ['x'] }, { a: ['b'], b: ['y'] }, { a: ['c'], b: ['z'] }], short: 0 })
    // The same people as pairs. The second group is one short on each side.
    expect(placedMatches(reorder(singles), 'fourball')).toEqual({ matches: [{ a: ['a', 'b'], b: ['x', 'y'] }], short: 1 })
    for (const f of ['singles', 'fourball'] as Format[]) {
      const places = f === 'singles' ? singles : reorder(singles)
      expect(places.every((p, i) => p === null || 'abc'.includes(p) === (placeSide(i, f) === 0))).toBe(true)
    }
  })
  it('asks for both scores in foursomes when one player keeps them', () => {
    const { round } = play(cup, ps.filter((p) => p.id !== 'a3' && p.id !== 'b3'), { format: 'foursomes', matches: [{ a: ['a1', 'a2'], b: ['b1', 'b2'] }] }, {})
    expect(holeNeeds(round, 'a1', 0).map((x) => x.id)).toEqual(['a1+a2'])
    round.groups[0].scorer = 'a1'
    expect(holeNeeds(round, 'a1', 0).map((x) => x.id)).toEqual(['a1+a2', 'b1+b2'])
    expect(holeNeeds(round, 'b1', 0).map((x) => x.id)).toEqual(['b1+b2'])
  })
})

describe('teams and singles', () => {
  const setup = (over: Partial<TournamentSetup>): TournamentSetup => ({ name: '', kind: 'singles', teams: [], scoring: 'stableford', createdBy: 'a', ...over })
  const ps = [mk('a', 0), mk('b', 0), mk('c', 1), mk('d', 1)]
  it('adds singles points over the rounds and shows ties', () => {
    const s = setup({})
    const one = play(s, ps, {}, { a: card(), b: card({ 1: 1 }), c: card({ 1: 1 }), d: card({ 1: -1 }) })
    const two = play(s, ps, {}, { a: card({ 1: -1 }), b: card(), c: card() })
    const rows = leaderboard(s, ps, [one, two])
    expect(rows.map((r) => [r.place, r.id, r.display])).toEqual([['1', 'a', '73'], ['T2', 'b', '71'], ['T2', 'c', '71'], ['4', 'd', '37']])
    expect(rows[3].rounds).toEqual(['37', null])
  })
  it('ranks strokes against par, with anyone who picked up last', () => {
    const s = setup({ scoring: 'stroke' })
    const nr = card()
    nr[3] = 0
    const rows = leaderboard(s, ps, [play(s, ps, {}, { a: card({ 1: 2 }), b: card({ 1: -1 }).map((v, i) => (i < 5 ? v : null)), c: nr })])
    expect(rows.map((r) => [r.place, r.id, r.display])).toEqual([['1', 'b', '−1'], ['2', 'a', '+2'], ['', 'c', 'NR'], ['', 'd', '–']])
  })
  it("counts a team's best scores on every hole", () => {
    const scores = { a: card({ 1: -1 }), b: card({ 1: 1 }), c: card(), d: card() }
    const best = (counting: number) => {
      const s = setup({ kind: 'teams', teams: ['Reds', 'Greens'], counting })
      return leaderboard(s, ps, [play(s, ps, {}, scores)]).map((r) => [r.place, r.label, r.total])
    }
    expect(best(1)).toEqual([['1', 'Reds', 37], ['2', 'Greens', 36]])
    expect(best(2)).toEqual([['T1', 'Greens', 72], ['T1', 'Reds', 72]])
  })
})

describe('draws', () => {
  const ids = (n: number, p = 'p') => Array.from({ length: n }, (_, i) => `${p}${i}`)
  it('makes fair teams, everyone in one, as even as they go', () => {
    const players = ids(31).map((id, i) => ({ id, handicapIndex: (i * 7) % 29 }))
    for (const teams of [2, 4, 8]) {
      const t = drawTeams(players, teams, seeded())
      expect(Object.keys(t)).toHaveLength(31)
      const avg = Array.from({ length: teams }, (_, k) => players.filter((p) => t[p.id] === k)).map((m) => m.reduce((s, p) => s + p.handicapIndex, 0) / m.length)
      expect(Math.max(...avg) - Math.min(...avg)).toBeLessThan(teams === 8 ? 5 : 1.5)
    }
  })
  it('never overfills a team, however many have joined', () => {
    for (const size of [2, 3, 4])
      for (const limit of [size + 1, 10, 13, 32])
        for (let n = 1; n <= limit; n++) {
          const teams = Math.ceil(limit / size)
          const t = drawTeams(ids(n).map((id, i) => ({ id, handicapIndex: i })), teams, seeded(n))
          for (let k = 0; k < teams; k++) expect(Object.values(t).filter((x) => x === k).length).toBeLessThanOrEqual(size)
        }
  })
  it('knows a full team, and who has no place when the teams change', () => {
    const ps = [mk('a', 0), mk('b', 0), mk('c', 0), mk('d', 1), mk('e', 2), mk('f', null)]
    expect([0, 1].map((k) => teamFull({ size: 2 }, ps, k))).toEqual([true, false])
    expect(teamFull({}, ps, 0)).toBe(false)
    expect(displaced({ size: 2, teams: ['A', 'B'] }, ps).map((p) => p.id)).toEqual(['c', 'e'])
    expect(displaced({ teams: ['A', 'B', 'C'] }, ps)).toEqual([])
  })
  it('puts everyone in a group of two to four', () => {
    expect([4, 5, 7, 9, 32].map(groupSizes)).toEqual([[4], [2, 3], [3, 4], [3, 3, 3], Array(8).fill(4)])
    expect(drawGroups(ids(30), [], seeded()).flat().sort()).toEqual(ids(30).sort())
  })
  it('mixes people up from round to round', () => {
    const first = drawGroups(ids(16), [], seeded(3))
    const second = drawGroups(ids(16), first, seeded(4))
    const met = metBefore(first)
    const repeats = [...metBefore(second).keys()].filter((k) => met.has(k)).length
    expect(repeats).toBeLessThanOrEqual(2)
  })
  it('keeps pairs together and mixes up who they play with', () => {
    for (const [pairs, singles, sizes] of [[5, 0, [4, 4, 2]], [16, 0, Array(8).fill(4)], [4, 1, [4, 2, 3]], [3, 1, [4, 3]], [1, 3, [2, 3]], [1, 0, [2]]] as [number, number, number[]][]) {
      const players = [...ids(pairs * 2).map((id, i) => ({ id, team: Math.floor(i / 2) })), ...ids(singles, 's').map((id, i) => ({ id, team: i ? null : pairs }))]
      const two = pairsIn(players, pairs + 1)
      expect(two).toHaveLength(pairs)
      for (let seed = 1; seed < 20; seed++) {
        const groups = drawPairs(two, ids(singles, 's'), [], seeded(seed))
        expect(groups.map((g) => g.length)).toEqual(sizes)
        expect(groups.flat().sort()).toEqual(players.map((p) => p.id).sort())
        // Partners sit side by side, which is how they are moved by hand.
        for (const [a, b] of two) expect(groups.some((g) => g.indexOf(a) % 2 === 0 && g.indexOf(b) === g.indexOf(a) + 1)).toBe(true)
      }
    }
  })
  it('gives pairs new company in the next round', () => {
    const two = pairsIn(ids(10).map((id, i) => ({ id, team: Math.floor(i / 2) })), 5)
    const first = drawPairs(two, [], [], seeded(3))
    const second = drawPairs(two, [], first, seeded(4))
    expect(second[2]).not.toEqual(first[2])
    const met = metBefore(first)
    // Only the five pairs themselves meet again.
    expect([...metBefore(second).keys()].filter((k) => met.has(k))).toHaveLength(5)
  })
  it('draws matches with each side kept apart', () => {
    const m = drawMatches(ids(16, 'a'), ids(16, 'b'), 'fourball', [], seeded())
    expect(m).toHaveLength(8)
    expect(m.every((x) => x.a.every((p) => p.startsWith('a')) && x.b.every((p) => p.startsWith('b')))).toBe(true)
    expect(new Set(m.flatMap((x) => [...x.a, ...x.b])).size).toBe(32)
  })
  it('spreads groups round the course', () => {
    expect(shotgun(2, 18)).toEqual([0, 9])
    expect(new Set(shotgun(8, 18)).size).toBe(8)
  })
  it('lets a group play on past the 18th to the 1st, in order', () => {
    const s = { kind: 'singles' as const }
    const { round } = play(s, [mk('a', null)], { groups: [{ players: ['a'], start: 16 }] }, { a: PARS.map((p, i) => (i >= 16 ? p : null)) })
    const stats = { tee: 'fairway', approachDist: '100-125', approach: 'green', firstPutt: '6-10', putts: 2 } as never
    round.stats.a = PARS.map((_, i) => (i >= 16 ? stats : {}))
    expect(canOpen(round, 'a', 17, 0)).toBe(true)
    expect(canOpen(round, 'a', 17, 1)).toBe(false)
  })
})
