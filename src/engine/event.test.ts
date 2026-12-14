import { describe, expect, it } from 'vitest'
import courseJson from '../data/newbury-and-crookham.json'
import { autoPairings, eventBoard, fmtPoints, sessionGames, sessionLines, type EventPlayer, type Session, type SessionFormat } from './event'
import type { Course, Round } from './types'

const course: Course = { id: 'nc', ...courseJson } as Course
const PARS = course.holes.map((h) => h.par_m)
const ep = (id: string, team: 0 | 1): EventPlayer => ({ id, name: id, handicapIndex: 2.9, gender: 'm', team }) // CH 0 off Silver
const players = [ep('a1', 0), ep('a2', 0), ep('a3', 0), ep('b1', 1), ep('b2', 1), ep('b3', 1), ep('b4', 1)]

function sessionRound(format: SessionFormat, scores: Round['scores'], teamScores: Round['teamScores'] = {}) {
  const matches = autoPairings(players, format)
  const { games, groups } = sessionGames(format, matches)
  const round: Round = {
    id: 'r',
    code: 'R00001',
    name: 'S1',
    date: '2026-12-14',
    course,
    players: players.map((p) => ({ id: p.id, name: p.name, handicapIndex: p.handicapIndex, gender: p.gender, tee: 'Silver' })),
    groups: groups.map((g) => ({ ...g, scorer: null })),
    games,
    scores,
    teamScores,
    stats: {},
    wolf: {},
    createdBy: 'a1',
    updatedAt: 0,
  }
  const session: Session = { id: 's1', name: 'Session 1', format, roundCode: 'R00001', matches, courseName: course.name, date: round.date, created: 0 }
  return { round, session }
}

describe('team events', () => {
  it('pairs players in team order and sits out the spares', () => {
    expect(autoPairings(players, 'singles')).toEqual([
      { a: ['a1'], b: ['b1'] },
      { a: ['a2'], b: ['b2'] },
      { a: ['a3'], b: ['b3'] },
    ])
    expect(autoPairings(players, 'fourball')).toEqual([{ a: ['a1', 'a2'], b: ['b1', 'b2'] }])
  })
  it('scores a point per match won and half for a halved match', () => {
    const par = PARS.slice()
    const birdie = PARS.map((p) => p - 1)
    // a1 beats b1, a2 and b2 halve, b3 is 1 up on a3 after one hole.
    const { round, session } = sessionRound('singles', { a1: birdie, b1: par, a2: par, b2: par, a3: [5], b3: [4] })
    const lines = sessionLines(session, round)
    expect(lines.map((l) => l.points)).toEqual([[1, 0], [0.5, 0.5], [0, 0]])
    const board = eventBoard(lines)
    expect(board.points).toEqual([1.5, 0.5])
    expect(board.projected).toEqual([1.5, 1.5])
    expect(board.toWin).toBe(2)
    expect(fmtPoints(1.5)).toBe('1½')
    expect(fmtPoints(0.5)).toBe('½')
  })
  it('scores foursomes, greensomes, four-ball and scramble sessions as matches', () => {
    for (const f of ['foursomes', 'greensomes', 'scramble'] as const) {
      const { round, session } = sessionRound(f, {}, { 'a1+a2': PARS.map((p) => p - 1), 'b1+b2': PARS.slice() })
      expect(sessionLines(session, round)[0]).toMatchObject({ points: [1, 0], finished: true })
    }
    const { round, session } = sessionRound('fourball', { a1: PARS.slice(), a2: PARS.slice(), b1: PARS.map((p) => p + 1), b2: PARS.slice() })
    expect(sessionLines(session, round)[0]).toMatchObject({ points: [0.5, 0.5], finished: true, text: 'Match halved' })
  })
  it('shows a session that has not started', () => {
    const { session } = sessionRound('singles', {})
    expect(sessionLines(session, null)[0]).toMatchObject({ points: [0, 0], text: 'Not started' })
  })
})
