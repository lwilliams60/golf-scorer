import type { Page } from '@playwright/test'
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

async function newRound(pair: Pair) {
  await newPlayer(pair)
  await pair.both(async (p) => {
    await p.goto(`${APP}#create`)
    await p.getByLabel('Search courses').fill('newb')
    await p.locator('.rrow').first().click()
    await p.getByRole('button', { name: 'Create round' }).click()
    await p.locator('.dial').waitFor()
  })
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
    ['Join a round', 'join', 'Round code'],
    ['Your details', 'profile', 'Your name'],
    ['New round', 'create', 'Round name'],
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
  for (const name of ['Leaderboard', 'Moments', 'Settle up']) {
    await tab(pair, name)
    await pair.check(name)
  }
  await pair.both((p) => p.locator('.rlinks').getByText('Edit').click())
  await pair.check('Groups')
})

test('stats and the finished round', async ({ pair }) => {
  await newRound(pair)
  await pair.both(async (p) => {
    for (let hole = 1; hole <= 18; hole++) {
      await p.getByRole('heading', { name: `Hole ${hole}`, exact: true }).waitFor()
      await p.locator('.prow-score .val').first().click()
      if (hole < 18) await p.getByRole('button', { name: 'Next hole' }).last().click()
    }
  })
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
    await p.locator('.standings').waitFor()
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
