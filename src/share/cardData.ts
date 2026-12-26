import { holePar } from '../engine/handicap'
import { holeFacts } from '../engine/stats'
import { roundResults } from '../engine/settle'
import type { Round } from '../engine/types'

/** One hole on the share card: the score against par, or null when not played / picked up. */
export interface CardHole {
  n: number
  par: number
  score: number | null
}

export interface CardHighlight {
  label: string
  value: string
  detail?: string
}

export interface CardStanding {
  pos: number
  name: string
  display: string
  me: boolean
}

/** Everything the share cards need, worked out once from a finished round. */
export interface ShareCardData {
  playerName: string
  roundName: string
  course: string
  date: string
  holesPlayed: number
  holesTotal: number
  gross: number
  toPar: number
  holes: CardHole[]
  /** Counts by result against par. */
  eagles: number
  birdies: number
  pars: number
  bogeys: number
  doubles: number
  fairways: { hit: number; of: number } | null
  greens: { hit: number; of: number } | null
  putts: number | null
  highlights: CardHighlight[]
  /** The headline game for the leaderboard card, if the round had one. */
  game: { title: string; standings: CardStanding[]; myPos: number | null; players: number } | null
}

export function toParText(n: number) {
  return n === 0 ? 'Level' : n > 0 ? `+${n}` : `−${Math.abs(n)}`
}

const ord = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${s}`
}

const RESULT_NAME: Record<number, string> = { [-3]: 'Albatross', [-2]: 'Eagle', [-1]: 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double' }

/** Most games are better shared than stroke play, so pick the first points or match game, else the first game. */
function headlineGame(r: Round, pid: string) {
  // In a tournament round with many matches, only the player's own counts.
  const results = roundResults(r).filter((res) => res.standings.length > 1 && (!r.tournament || res.game.players.includes(pid)))
  if (!results.length) return null
  const order = ['stableford', 'stroke', 'betterBall', 'match', 'sixPoint', 'skins', 'wolf', 'nassau', 'scramble', 'foursomes', 'greensomes', 'snake']
  return [...results].sort((a, b) => order.indexOf(a.game.type) - order.indexOf(b.game.type))[0]
}

export function buildShareCard(r: Round, pid: string): ShareCardData {
  const p = r.players.find((x) => x.id === pid) ?? r.players[0]
  const facts = r.course.holes.map((h, i) => holeFacts(holePar(h, p), r.scores[p.id]?.[i], r.stats[p.id]?.[i] ?? {}))
  const holes: CardHole[] = r.course.holes.map((h, i) => ({ n: h.n, par: facts[i].par, score: facts[i].score }))
  const played = holes.filter((h) => h.score != null)
  const diff = (h: CardHole) => h.score! - h.par
  const count = (f: (d: number) => boolean) => played.filter((h) => f(diff(h))).length

  const teeHoles = facts.filter((f) => f.score != null && f.tee)
  const girHoles = facts.filter((f) => f.score != null && f.gir != null)
  const puttHoles = facts.filter((f) => f.score != null && f.putts != null)

  // Highlights, in the spirit of a year-in-review: the best hole, the longest good run, and the better nine.
  const highlights: CardHighlight[] = []
  if (played.length) {
    const best = [...played].sort((a, b) => diff(a) - diff(b) || b.par - a.par)[0]
    const d = diff(best)
    highlights.push({
      label: 'Best hole',
      value: `${ord(best.n)} hole`,
      detail: best.score === 1 ? `Hole in one on a par ${best.par}` : `${RESULT_NAME[Math.max(-3, Math.min(2, d))]} ${best.score} on a par ${best.par}`,
    })
  }
  let run = 0
  let bestRun = 0
  let runEnd = 0
  holes.forEach((h, i) => {
    if (h.score != null && h.score <= h.par) {
      run++
      if (run > bestRun) {
        bestRun = run
        runEnd = i
      }
    } else run = 0
  })
  if (bestRun >= 2)
    highlights.push({
      label: 'Hot streak',
      value: `${bestRun} holes`,
      detail: `Par or better, holes ${holes[runEnd - bestRun + 1].n} to ${holes[runEnd].n}`,
    })
  if (holes.length === 18) {
    const nine = (a: number, b: number) => holes.slice(a, b)
    const front = nine(0, 9)
    const back = nine(9, 18)
    if (front.every((h) => h.score != null) && back.every((h) => h.score != null)) {
      const sum = (hs: CardHole[]) => hs.reduce((s, h) => s + h.score!, 0)
      const f = sum(front)
      const b = sum(back)
      highlights.push({
        label: 'Front and back',
        value: `${f} · ${b}`,
        detail: f === b ? 'Steady both ways round' : b < f ? `Finished strong, ${f - b} better coming home` : `Fast start, ${b - f} better going out`,
      })
    }
  }
  if (puttHoles.length >= 9) {
    const total = puttHoles.reduce((s, f) => s + f.putts!, 0)
    const ones = puttHoles.filter((f) => f.putts === 1).length
    highlights.push({
      label: 'On the greens',
      value: `${(total / puttHoles.length).toFixed(1)} putts a hole`,
      detail: ones ? `${ones} one-putt${ones === 1 ? '' : 's'}` : undefined,
    })
  }

  const res = headlineGame(r, p.id)
  const name = (id: string) => r.players.find((x) => x.id === id)?.name ?? id
  let game: ShareCardData['game'] = null
  if (res) {
    const standings: CardStanding[] = []
    let pos = 0
    res.standings.forEach((s, i) => {
      if (i === 0 || s.value !== res.standings[i - 1].value) pos = i + 1
      standings.push({ pos, name: s.label || name(s.id), display: s.display, me: s.id === p.id || s.id.split('+').includes(p.id) })
    })
    const mine = standings.find((s) => s.me)
    game = { title: res.title, standings, myPos: mine?.pos ?? null, players: standings.length }
  }

  return {
    playerName: p.name,
    roundName: r.name,
    course: r.course.name,
    date: r.date,
    holesPlayed: played.length,
    holesTotal: holes.length,
    gross: played.reduce((s, h) => s + h.score!, 0),
    toPar: played.reduce((s, h) => s + diff(h), 0),
    holes,
    eagles: count((d) => d <= -2),
    birdies: count((d) => d === -1),
    pars: count((d) => d === 0),
    bogeys: count((d) => d === 1),
    doubles: count((d) => d >= 2),
    fairways: teeHoles.length ? { hit: teeHoles.filter((f) => f.tee === 'fairway').length, of: teeHoles.length } : null,
    greens: girHoles.length ? { hit: girHoles.filter((f) => f.gir).length, of: girHoles.length } : null,
    putts: puttHoles.length ? puttHoles.reduce((s, f) => s + f.putts!, 0) : null,
    highlights: highlights.slice(0, 3),
    game,
  }
}
