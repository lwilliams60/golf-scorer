export type Gender = 'm' | 'w'

export interface Hole {
  n: number
  par_m: number
  si_m: number
  par_w: number
  si_w: number
}

export interface TeeRating {
  par: number
  cr: number
  slope: number
}

export interface Tee {
  name: string
  yards: number[]
  total: number
  ratings: { men?: TeeRating; women?: TeeRating }
}

export interface Course {
  id: string
  name: string
  location?: string
  holes: Hole[]
  tees: Tee[]
}

export interface Player {
  id: string
  name: string
  handicapIndex: number
  gender: Gender
  tee: string
  /** Manual override of course handicap, if the group wants it. */
  courseHandicapOverride?: number
}

export type FairwayResult = 'hit' | 'left' | 'right' | 'na'
export type TeeResult = 'left' | 'fairway' | 'right' | 'bunker' | 'penalty'
export type ApproachResult = 'green' | 'short' | 'long' | 'left' | 'right' | 'bunker'
export type PuttBand = 'u3' | '3-10' | '10-20' | '20-40' | '40+'
/** Yards to the pin for the approach shot into the green. */
export type ApproachBand = 'u100' | '100-125' | '125-150' | '150-175' | '175-200' | '200+'

export interface HoleStats {
  /** v2 quick entry */
  tee?: TeeResult
  approach?: ApproachResult
  approachDist?: ApproachBand
  firstPutt?: PuttBand
  putts?: number
  /** v1 fields, still read for older rounds */
  fairway?: FairwayResult
  gir?: boolean
  penalties?: number
  bunker?: boolean
}

/** Gross strokes per player per hole. null = not entered, 0 = picked up (no score). */
export type Scores = Record<string, (number | null)[]>
export type Stats = Record<string, HoleStats[]>

export interface WolfChoice {
  /** Partner chosen by the wolf, or null for Lone Wolf. */
  partner: string | null
}

export type GameType =
  | 'stroke'
  | 'stableford'
  | 'match'
  | 'betterBall'
  | 'skins'
  | 'nassau'
  | 'scramble'
  | 'sixPoint'
  | 'wolf'
  | 'snake'
  | 'foursomes'
  | 'greensomes'
  | 'nearestPin'
  | 'longestDrive'

/** Foursomes and greensomes: Stableford, stroke play or a match between the two pairs in a group. */
export type PairMode = 'stableford' | 'stroke' | 'match'

export type ContestType = 'nearestPin' | 'longestDrive'

export interface GameConfig {
  id: string
  type: GameType
  /** Player ids taking part (individual games), in tee order for Wolf. */
  players: string[]
  /** Teams of player ids (betterBall, scramble). */
  teams?: string[][]
  /** Handicap allowance, 0..1. */
  allowance: number
  /** Money per point / skin / bet / stroke. 0 = no money. */
  stake: number
  gross?: boolean
  /** Snake: amount added per three-putt. */
  snakeGrowth?: number
  /** Better ball: 'stableford' or 'match'. */
  betterBallMode?: 'stableford' | 'match'
  /** Foursomes and greensomes: how the pairs are scored. */
  pairMode?: PairMode
  /** Texas scramble: 'match' plays two teams against each other, hole by hole. Default is stroke play. */
  scrambleMode?: 'stroke' | 'match'
  /** Nearest the pin and longest drive: the holes the prize is on (0-based). */
  contestHoles?: number[]
  /** Six point split. */
  sixPointSplit?: '420' | '321'
}

export interface Round {
  id: string
  code: string
  name: string
  date: string
  course: Course
  players: Player[]
  groups: { id: string; players: string[]; scorer: string | null }[]
  games: GameConfig[]
  scores: Scores
  /** One-ball team scores (scramble, foursomes, greensomes) keyed by team key (player ids joined by '+'). */
  teamScores: Scores
  stats: Stats
  wolf: Record<string, (WolfChoice | null)[]>
  createdBy: string
  updatedAt: number
  /** Side contests: distance per player per hole, by contest type. Feet for nearest the pin, yards for longest drive. */
  contests?: Partial<Record<ContestType, Scores>>
  /** Set when this round is a session of a team event. */
  event?: { code: string; session: string }
  /** Head-to-head games still waiting for the organiser to pick the two players. */
  pairsToPick?: { type: 'match' | 'nassau'; pair?: [string, string] }[]
}
