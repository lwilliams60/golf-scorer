import { expect, type Page } from '@playwright/test'
import { test, type Pair } from './phone'

const APP = 'http://localhost:4301/'
const SIGN_IN = 'http://localhost:4302/'

const photo = async (page: Page) => ({ name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() })

async function newPlayer(pair: Pair) {
  await pair.both(async (p) => {
    await p.goto(APP)
    await p.getByText('Get started').click()
    await p.getByLabel('Your name').fill('Luke')
    await p.getByLabel('Handicap Index').fill('6')
    await p.getByRole('button', { name: 'Save' }).click()
    await p.getByText('Handicap Index').waitFor()
  })
}

async function newRound(pair: Pair, pots = false) {
  await newPlayer(pair)
  await pair.both(async (p) => {
    await p.goto(`${APP}#create`)
    await p.getByLabel('Search courses').fill('newb')
    await p.locator('.rrow').first().click()
    // A higher handicap, so the scorecard shows a dot for a shot received.
    await p.getByText('+ Add player').click()
    await p.getByLabel('Name', { exact: true }).last().fill('Grace')
    await p.getByPlaceholder('14.2').last().fill('25')
    // Nothing is picked for you.
    await expect(p.locator('.game input:checked')).toHaveCount(0)
    const game = p.locator('.game').filter({ hasText: 'Stableford' }).first()
    await game.getByRole('checkbox').check()
    if (pots) {
      await expect(game.getByLabel(/£/)).toHaveCount(0)
      await game.getByRole('button', { name: 'Add a bet' }).click()
      await game.getByLabel('How it pays').selectOption('nines')
      await game.getByLabel('£ front 9').fill('5')
      await game.getByLabel('£ back 9').fill('5')
      await game.getByLabel('£ overall').fill('10')
      await expect(game.getByText('Each player puts in £20. With 2 players, the pots are £10 front, £10 back, £20 overall. A tie splits it.')).toBeVisible()
    }
  })
  if (pots) await pair.check('New round with pots')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Create round' }).click()
    await p.locator('.dial').waitFor()
  })
}

/** The five taps for your own shots on a hole. */
async function logShots(p: Page, distance: string) {
  const group = (title: string) => p.locator('.chipgroup').filter({ has: p.getByText(title, { exact: true }) })
  if (await group('Tee shot').count()) await group('Tee shot').getByRole('button', { name: 'Fairway' }).click()
  await group('Approach distance').getByRole('button', { name: distance, exact: true }).click()
  await group('Approach').getByRole('button', { name: 'Green', exact: true }).click()
  await group('First putt').getByRole('button', { name: '3–10 ft' }).click()
  await p.locator('.puttrow').getByRole('button', { name: '2', exact: true }).click()
}

const tab = (pair: Pair, name: string) => pair.both((p) => p.locator('.rtabs button', { hasText: name }).click())

test('first screens', async ({ pair }) => {
  await pair.both((p) => p.goto(APP))
  await pair.check('Welcome')
  await pair.both((p) => p.getByText('Get started').click())
  await pair.check('New profile')
})

test('sign in', async ({ pair }) => {
  await pair.both(async (p) => {
    await p.goto(SIGN_IN)
    await p.getByText('Get started').click()
  })
  await pair.check('Sign in')
  await pair.both(async (p) => {
    await p.getByLabel('Email').fill('a@example.com')
    await p.getByText('Email me a code').click()
    await p.getByText('Enter your code').waitFor()
  })
  await pair.check('Enter your code')
})

test('main screens', async ({ pair }) => {
  await newPlayer(pair)
  await pair.check('Home')
  for (const [name, link, text] of [
    ['Rounds', 'rounds', 'No rounds yet'],
    ['Practice', 'practice', 'Add your first session'],
    ['Join with a code', 'join', 'Code for a round or tournament'],
    ['Your details', 'profile', 'Your name'],
    ['New round', 'new', 'Single round'],
    ['Single round', 'create', 'Round name'],
  ]) {
    await pair.both(async (p) => {
      await p.goto(`${APP}#${link}`)
      await p.getByText(text).first().waitFor()
    })
    await pair.check(name)
  }
  await pair.both((p) => p.getByText('+ Add a course by hand').click())
  await pair.check('Course editor')
})

test('round', async ({ pair }) => {
  await newRound(pair)
  await pair.check('Scorecard')
  // The key for the dots goes away for good, and comes back when a dot is tapped.
  await pair.both(async (p) => {
    const line = p.getByText('Each dot is a handicap shot on this hole')
    await p.getByRole('button', { name: 'Got it' }).click()
    await expect(line).toBeHidden()
    await p.reload()
    await p.locator('.dotbtn').first().waitFor()
    await expect(line).toBeHidden()
    await p.locator('.dotbtn').first().click()
    await expect(line).toBeVisible()
  })
  // Nobody is betting in this round, so there is nothing to settle.
  await pair.both((p) => expect(p.getByRole('button', { name: 'Settle up' })).toHaveCount(0))
  for (const name of ['Leaderboard', 'Moments']) {
    await tab(pair, name)
    await pair.check(name)
  }
  await pair.both((p) => p.locator('.rlinks').getByText('Edit').click())
  await pair.check('Groups')
})

test('a bet on every game', async ({ pair }) => {
  await newPlayer(pair)
  await pair.both(async (p) => {
    await p.goto(`${APP}#create`)
    const games = await p.locator('.game').all()
    for (const game of games) {
      await game.getByRole('checkbox').check()
      await expect(game.getByLabel(/£/)).toHaveCount(0)
      await game.getByRole('button', { name: 'Add a bet' }).click()
      await game.getByLabel(/£/).last().fill('5')
    }
    await expect(p.locator('.bets')).toHaveCount(10)
  })
  await pair.check('A bet on every game')
})

test('each hole is completed before the next', async ({ pair }) => {
  await newRound(pair)
  await pair.both(async (p) => {
    await p.locator('.scorerbar select').selectOption({ index: 1 })
    await p.locator('.prow-score .val').first().click()
    await p.getByRole('button', { name: 'Next hole' }).last().click()
    await expect(p.getByRole('alert')).toHaveText("Still to add on hole 1: Grace's score, your tee shot, approach distance, approach, first putt, putts.")
    await p.getByRole('button', { name: /^Hole 5,/ }).click()
    await expect(p.getByRole('heading', { name: 'Hole 1', exact: true })).toBeVisible()
  })
  await pair.check('Hole not complete')
  await pair.both(async (p) => {
    await p.locator('.prow-score .val').last().click()
    await logShots(p, '100–125')
    await expect(p.getByRole('alert')).toBeHidden()
    await p.getByRole('button', { name: 'Next hole' }).last().click()
    await p.getByRole('heading', { name: 'Hole 2', exact: true }).waitFor()
  })
})

test('stats and the finished round', async ({ pair }) => {
  await newRound(pair, true)
  await pair.both(async (p) => {
    await p.locator('.scorerbar select').selectOption({ index: 1 })
    for (let hole = 1; hole <= 18; hole++) {
      await p.getByRole('heading', { name: `Hole ${hole}`, exact: true }).waitFor()
      for (const val of await p.locator('.prow-score .val').all()) await val.click()
      await logShots(p, hole === 1 ? 'Under 50' : '75–100')
      if (hole < 18) await p.getByRole('button', { name: 'Next hole' }).last().click()
    }
  })
  await tab(pair, 'Settle up')
  await pair.both((p) => p.getByText(/Front 9: .* wins £10 · Back 9: .* wins £10 · Overall: .* wins £20/).waitFor())
  await pair.check('Settle up with pots')
  await tab(pair, 'Leaderboard')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Round summary' }).click()
    await p.locator('.share-cta').waitFor()
  })
  await pair.check('Round summary')
  await pair.both(async (p) => {
    await p.locator('.share-cta').click()
    await p.locator('.share-loading').first().waitFor({ state: 'detached' })
  })
  await pair.check('Story cards')

  await pair.both((p) => p.goto(`${APP}#stats`))
  const parts = await pair.phone.locator('.stabs button').allTextContents()
  for (const part of parts) {
    await pair.both((p) => p.locator('.stabs button', { hasText: part }).click())
    await pair.check(`Stats, ${part}`)
  }
  await pair.both(async (p) => {
    await p.locator('.stabs button').first().click()
    await p.getByRole('button', { name: 'Share my last rounds' }).click()
    const token = await p.waitForFunction(() => Object.values(localStorage).map((v) => /"token":"([^"]+)"/.exec(v)?.[1]).find(Boolean))
    await p.goto(`${APP}#coach/${await token.jsonValue()}`)
    await p.locator('.standings').first().waitFor()
  })
  await pair.check("Coach's page")
})

test('photos and videos', async ({ pair }) => {
  await newRound(pair)
  await pair.both((p) => p.locator('.prow-score').first().getByRole('button').first().click())
  await pair.check('Add a clip')
  await pair.both(async (p) => {
    await p.getByText('Record a video').click()
    await p.getByRole('button', { name: 'Start recording' }).and(p.locator(':enabled')).waitFor()
  })
  await pair.check('Record')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Cancel' }).click()
    await p.locator('[data-pick=roll]').setInputFiles(await photo(p))
    await p.locator('.share-view img').waitFor()
  })
  await pair.check('Share a photo')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Share with everyone playing' }).click()
    await p.locator('.clip-full').waitFor({ state: 'detached' })
  })
  await tab(pair, 'Moments')
  await pair.both(async (p) => {
    await p.locator('.moment-pic').first().click()
    await p.locator('img.clip-media').waitFor()
  })
  await pair.check('Photo viewer')
})
