import type { GameType } from '../engine/types'

/** best: one pot. nines: front 9, back 9 and overall. each: a set amount per point, skin or match. grows: per three-putt. */
export type Bet = 'best' | 'nines' | 'each' | 'grows'

/** Games that can be picked for a single round. Foursomes and greensomes are only played in a tournament. */
export type RoundGame = Exclude<GameType, 'foursomes' | 'greensomes'>

export interface BetOption {
  value: Bet
  label: string
  /** What the amount is for. With `nines` it's the overall amount. */
  amount: string
  /** Who pays who. */
  hint: string
}

const nines = (hint: string): BetOption => ({ value: 'nines', label: 'Front 9, back 9 and overall', amount: 'overall', hint })
const TIE = 'A tie splits it.'

/**
 * The ways golfers usually bet on each game, the usual one first.
 * Checked against Golf Monthly, National Club Golfer, Golf Digest, MyGolfSpy and Golf Compendium, December 2026.
 */
export function betOptions(t: RoundGame, { pairsMatch, holes }: { pairsMatch: boolean; holes: number }): BetOption[] {
  const all: Record<RoundGame, BetOption[]> = {
    stroke: [
      { value: 'best', label: 'Best score wins the pot', amount: 'each player', hint: TIE },
      nines(TIE),
      { value: 'each', label: 'Per stroke', amount: 'per stroke', hint: 'Each player settles with each other player on the difference in strokes.' },
    ],
    stableford: [
      { value: 'best', label: 'Best score wins the pot', amount: 'each player', hint: TIE },
      nines(TIE),
      { value: 'each', label: 'Per point', amount: 'per point', hint: 'Each player settles with each other player on the difference in points.' },
    ],
    betterBall: pairsMatch
      ? [
          { value: 'best', label: 'One bet on the match', amount: 'each player', hint: 'Each player on the losing side pays this. A halved match pays nothing.' },
          nines('Three separate bets. Each player on the losing side pays. A halved bet pays nothing.'),
        ]
      : [
          { value: 'best', label: 'Best pair wins the pot', amount: 'each player', hint: TIE },
          nines(TIE),
          { value: 'each', label: 'Per point', amount: 'per point', hint: 'Each player settles with each other pair on the difference in points.' },
        ],
    skins: [
      { value: 'best', label: 'Pot shared out by skins won', amount: 'each player', hint: 'The more skins you win, the bigger your share.' },
      { value: 'each', label: 'Set amount per skin', amount: 'per skin', hint: 'Each player settles with each other player on the difference in skins.' },
    ],
    wolf: [
      { value: 'each', label: 'Per point', amount: 'per point', hint: 'Each player settles with each other player on the difference in points.' },
      { value: 'best', label: 'Most points wins the pot', amount: 'each player', hint: TIE },
    ],
    sixPoint: [
      { value: 'each', label: 'Per point', amount: 'per point', hint: 'Each player settles with each other player on the difference in points.' },
      { value: 'best', label: 'Most points wins the pot', amount: 'each player', hint: TIE },
    ],
    scramble: [
      { value: 'best', label: 'Winning team takes the pot', amount: 'each player', hint: 'The winning team shares it. ' + TIE },
      { value: 'each', label: 'Per team beaten', amount: 'per team', hint: 'Each player wins this for every team theirs beats, and pays it for every team that beats them.' },
    ],
    snake: [
      { value: 'each', label: 'Set amount', amount: 'to each player', hint: 'Whoever holds the snake at the end pays this to each other player.' },
      { value: 'grows', label: 'Goes up with every three-putt', amount: 'per three-putt', hint: 'At the end, the holder pays each other player this for every three-putt in the round.' },
    ],
    match: [{ value: 'each', label: 'One bet on the match', amount: 'on the match', hint: 'The loser pays the winner. A halved match pays nothing.' }],
    nassau: [{ value: 'each', label: 'Front 9, back 9 and overall', amount: 'on each bet', hint: 'Three separate bets for the same amount, so the most you can lose is three times this.' }],
  }
  // Three bets need a front and back nine.
  return all[t].filter((b) => b.value !== 'nines' || holes === 18)
}

/** Whether a bet is a pot that every player puts into, rather than money between players. */
export const isPot = (t: GameType, b: Bet, pairsMatch: boolean) => (b === 'best' || b === 'nines') && !(t === 'betterBall' && pairsMatch)
