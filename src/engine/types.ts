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
/** Yards to the pin for the approach shot into the green. 'u100' is only in older holes, from before it was split. */
export type ApproachBand = 'u100' | 'u50' | '50-75' | '75-100' | '100-125' | '125-150' | '150-175' | '175-200' | '200+'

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

/** What each player puts in for the best front 9, back 9 and whole round. 0 = no pot. */
export interface Pots {
  front: number
  back: number
  overall: number
}

export interface GameConfig {
  id: string
  type: GameType
  /** Player ids taking part (individual games), in tee order for Wolf. */
  players: string[]
  /** Teams of player ids (betterBall, scramble, foursomes, greensomes). */
  teams?: string[][]
  /** Handicap allowance, 0..1. */
  allowance: number
  /** Allowance applied to the unrounded course handicap. Missing on rounds made before the app did this. */
  exact?: boolean
  /** Money per point / skin / bet / stroke. 0 = no money. */
  stake: number
  /** What each player puts in a pot for the best score, instead of money per stroke, point or skin. The stake is then 0. */
  pots?: Pots
  gross?: boolean
  /** Snake: amount added per three-putt. */
  snakeGrowth?: number
  /** Better ball: 'stableford' or 'match'. */
  betterBallMode?: 'stableford' | 'match'
  /** Texas scramble: two teams against each other, hole by hole, instead of lowest total. */
  scrambleMode?: 'match'
  /** Six point split. */
  sixPointSplit?: '420' | '321'
}

export type ClipLabel = 'great' | 'funny' | 'lucky' | 'shank'

/** A photo or short video of a player on a hole. The files themselves live in clip storage, not in the round. */
export interface Clip {
  id: string
  /** Player in the clip. */
  player: string
  /** Hole index, from 0. */
  hole: number
  kind: 'video' | 'photo'
  ext: string
  /** Player who added it. */
  by: string
  /** Profile id of whoever added it, so their clips can go when they delete their account. */
  owner: string
  at: number
  secs?: number
  label?: ClipLabel
  caption?: string
}

export type Reaction = 'love' | 'funny'
/** Player ids who gave each reaction to a clip. */
export type ClipReactions = Record<Reaction, string[]>

export type ContestType = 'nearestPin' | 'longestDrive'
/** Holes each prize is on, from 0. */
export type Prizes = Partial<Record<ContestType, number[]>>

export interface Round {
  id: string
  code: string
  name: string
  date: string
  course: Course
  players: Player[]
  /** `start` is the hole the group tees off on, from 0. */
  groups: { id: string; players: string[]; scorer: string | null; start?: number }[]
  games: GameConfig[]
  scores: Scores
  /** Scores of teams playing one ball (scramble, foursomes, greensomes), keyed by team key (player ids joined by '+'). */
  teamScores: Scores
  stats: Stats
  wolf: Record<string, (WolfChoice | null)[]>
  createdBy: string
  updatedAt: number
  /** Code of the tournament this round is part of. */
  tournament?: string
  prizes?: Prizes
  /** Distances for the prizes, by player and hole. Feet for nearest the pin, yards for longest drive. */
  distances?: Partial<Record<ContestType, Scores>>
  /** Newest first. */
  clips?: Clip[]
  reactions?: Record<string, ClipReactions>
  /** Head-to-head games still waiting for the organiser to pick the two players. */
  pairsToPick?: { type: 'match' | 'nassau'; pair?: [string, string] }[]
}
