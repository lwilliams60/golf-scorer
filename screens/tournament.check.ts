import { expect, type Page } from '@playwright/test'
import { test, type Pair } from './phone'

const APP = 'http://localhost:4301/'
const NAMES = 'Jordan Sam Grace Priya Ben Tom Alex Nina Omar Kate Leo Maya Finn Ruby Jack Ella Noah Isla Owen Zara Adam Lucy Ravi Beth Carl Dana Evan Gina Hugo Iris Joel'.split(' ')

/** A new player starts a tournament and adds everyone. */
async function start(pair: Pair, type: RegExp, players: number, teamSize?: string) {
  // Both copies have to draw the same groups to be compared.
  await pair.both((p) =>
    p.addInitScript(() => {
      let seed = 7
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    }),
  )
  await pair.both(async (p) => {
    await p.goto(APP)
    await p.getByText('Get started').click()
    await p.getByLabel('Your name').fill('Luke')
    await p.getByLabel('Handicap Index').fill('6')
    await p.getByRole('button', { name: 'Save' }).click()
    await p.getByRole('button', { name: 'New round' }).click()
    await p.getByRole('button', { name: /^Tournament/ }).click()
    await p.getByLabel('Tournament name').fill('Algarve Cup')
    await p.getByRole('radio', { name: type }).click()
    if (!teamSize) return
    await expect(p.getByRole('button', { name: 'Create tournament' })).toBeDisabled()
    await p.getByLabel('How many players?').fill(String(players))
    await p.getByRole('button', { name: teamSize, exact: true }).click()
  })
  await pair.check('New tournament')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Create tournament' }).click()
    await p.getByText('Get it ready').waitFor()
  })
  await pair.check('Empty tournament')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Add players myself' }).click()
    for (const [i, name] of NAMES.slice(0, players - 1).entries()) {
      await p.getByLabel("Player's name").fill(name)
      await p.getByPlaceholder('14.2').fill(String(((i * 7) % 27) + 1))
      await p.getByRole('button', { name: 'Add', exact: true }).click()
    }
    await expect(p.locator('.tplayers li')).toHaveCount(players)
  })
}

const pickCourse = async (p: Page) => {
  await p.getByLabel('Search courses').fill('newb')
  await p.locator('.rrow').first().click()
}

test('a cup with 32 players', async ({ pair }) => {
  await start(pair, /^Ryder Cup style/, 32)
  await pair.both(async (p) => {
    // 32 is the most there can be.
    await expect(p.getByLabel("Player's name")).toHaveCount(0)
    await p.getByRole('button', { name: 'Randomise teams' }).click()
    await expect(p.locator('.sides .grp h3').first()).toContainText('16')
  })
  await pair.check('Teams')
  await pair.both((p) => p.locator('.tplayers button').first().click())
  await pair.check('Edit player')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Cancel' }).click()
    await p.getByRole('button', { name: 'Scores' }).click()
    await p.getByRole('button', { name: 'Add the first round' }).click()
    await pickCourse(p)
    await p.getByRole('button', { name: 'Singles' }).click()
    // By hand: a tap puts someone in the next free place on their own side.
    for (let i = 0; i < 2; i++) await p.locator('.chip.side').first().click()
    await expect(p.locator('.place:not(.empty)')).toHaveCount(2)
  })
  await pair.check('Placing by hand')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Randomise matches' }).click()
    await expect(p.locator('.place:not(.empty)')).toHaveCount(32)
    await p.getByRole('button', { name: 'Different holes' }).click()
    // Two taps swap players on the same side.
    const names = p.locator('.place.t0 .nm')
    const [a, b] = [await names.nth(0).textContent(), await names.nth(1).textContent()]
    await p.locator('.place.t0').nth(0).click()
    await p.locator('.place.t0').nth(1).click()
    await expect(names.nth(0)).toHaveText(b!)
    await expect(names.nth(1)).toHaveText(a!)
  })
  await pair.check('Matches')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Add round' }).click()
    await expect(p.locator('.matches li')).toHaveCount(16)
    await p.locator('.tround summary').click()
  })
  await pair.check('Cup score')
  await pair.both(async (p) => {
    await p.goto(`${APP}#new`)
    await p.getByText('Your tournaments').waitFor()
  })
  await pair.check('New round with tournaments')
})

test('foursomes from the 10th', async ({ pair }) => {
  await start(pair, /^Ryder Cup style/, 4)
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Randomise teams' }).click()
    await p.getByRole('button', { name: 'Scores' }).click()
    await p.getByRole('button', { name: 'Add the first round' }).click()
    await pickCourse(p)
    await p.getByRole('button', { name: 'Foursomes' }).click()
    await p.getByRole('button', { name: 'Randomise matches' }).click()
    await p.getByRole('button', { name: 'Different holes' }).click()
    await p.getByLabel('Group 1 starts on hole').selectOption({ label: '10' })
    await p.getByRole('button', { name: 'Add round' }).click()
    await p.getByRole('button', { name: 'Open my scorecard' }).click()
    await p.getByRole('heading', { name: 'Hole 10', exact: true }).waitFor()
  })
  await pair.check('Foursomes scorecard')
  await pair.both(async (p) => {
    await p.locator('.scorerbar select').selectOption({ index: 1 })
    const me = await p.locator('.scorerbar select').evaluate((s: HTMLSelectElement) => [...s.options].findIndex((o) => o.text.startsWith('Luke')))
    await p.locator('.scorerbar select').selectOption({ index: me })
    for (let k = 0; k < 18; k++) {
      await p.getByRole('heading', { name: `Hole ${((k + 9) % 18) + 1}`, exact: true }).waitFor()
      for (const val of await p.locator('.stepper .val').all()) await val.click()
      // The first pair makes a birdie on the last three holes.
      if (k > 14) await p.getByLabel('One less').first().click()
      if (k < 17) await p.getByRole('button', { name: 'Next hole' }).last().click()
    }
    await p.getByRole('button', { name: 'Finish round' }).click()
    await p.getByRole('button', { name: 'Back to the tournament' }).last().click()
    // Whoever gets shots, the match is over and the point is won or shared.
    await expect(p.locator('.cuphero strong').first()).toHaveText(/^(0|½|1)$/)
    await expect(p.locator('.cuphero p')).toHaveText(/win|level/)
  })
  await pair.check('Finished cup')
})

test('teams and singles', async ({ pair }) => {
  await start(pair, /^Singles/, 4)
  await pair.both(async (p) => {
    // The iPhone keypad has only numbers, so the + is a button.
    await p.getByLabel("Player's name").fill('Harry')
    const box = p.locator('.hcpin input')
    await box.click()
    await p.locator('.hcpin button').click()
    await expect(box).toBeFocused()
    await box.pressSequentially('2.1')
  })
  await pair.check('Plus handicap')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(p.locator('.tplayers li').last()).toHaveText('Harry+2.1')
    // The keypad pushes the page up on an iPhone. The tabs move down by as much, clear of the clock.
    await p.setViewportSize({ width: p.viewportSize()!.width, height: 420 })
    await p.mouse.wheel(0, 300)
    const top = () => p.locator('.rtabs').evaluate((e) => e.getBoundingClientRect().top)
    await expect.poll(() => p.evaluate(() => scrollY)).toBeGreaterThan(200)
    const before = await top()
    await p.evaluate(() => {
      Object.defineProperty(visualViewport!, 'offsetTop', { value: 34, configurable: true })
      visualViewport!.dispatchEvent(new Event('scroll'))
    })
    expect((await top()) - before).toBe(34)
    await p.evaluate(() => {
      Object.defineProperty(visualViewport!, 'offsetTop', { value: 0, configurable: true })
      visualViewport!.dispatchEvent(new Event('scroll'))
    })
    await p.setViewportSize(pair.size)
  })
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Scores' }).click()
    await p.getByRole('button', { name: 'Add the first round' }).click()
    await pickCourse(p)
    await p.getByRole('button', { name: 'Randomise groups' }).click()
    // Every par 3, less one, and the first par 5.
    await p.getByLabel('Nearest the pin', { exact: true }).check()
    await p.getByLabel('Longest drive', { exact: true }).check()
    const pins = p.getByRole('group', { name: 'Nearest the pin holes' })
    await expect(pins.locator('.on')).toHaveCount(5)
    await pins.getByRole('button', { name: 'Hole 6,' }).click()
    await expect(pins.locator('.on')).toHaveCount(4)
  })
  await pair.check('Groups for singles')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Add round' }).click()
    await p.getByRole('button', { name: 'Open my scorecard' }).click()
    await p.getByRole('button', { name: /^Hole 3,/ }).click()
    const prize = p.getByRole('region', { name: 'Nearest the pin' })
    await prize.getByLabel(/distance/).fill('12.5')
    await prize.getByRole('button', { name: 'Save' }).click()
    await expect(prize.getByText('Luke leads at 12.5 ft.')).toBeVisible()
  })
  await pair.check('Prize hole')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Back to the tournament' }).click()
    await expect(p.locator('.prizes li').first()).toHaveText(/Hole 3.*Luke.*12.5 ft/)
    await p.getByRole('button', { name: 'Add another round' }).click()
    await p.getByRole('button', { name: 'Randomise groups' }).click()
    await p.getByRole('button', { name: 'Add round' }).click()
    await p.getByRole('button', { name: 'Overall' }).waitFor()
  })
  await pair.check('Singles leaderboard')
})

test('pairs stay together', async ({ pair }) => {
  await start(pair, /^Teams/, 8, '2')
  const couples = (p: Page) => p.locator('.fourplaces').evaluateAll((gs) => gs.flatMap((g) => [0, 2].map((k) => [...g.querySelectorAll('.place')].slice(k, k + 2).map((e) => e.querySelector('.nm')?.textContent ?? '').sort().join(' & '))).sort())
  // Eight in, so there's no room for a ninth.
  await pair.both((p) => expect(p.getByLabel("Player's name")).toHaveCount(0))
  await pair.check('Everyone is in')
  await pair.both(async (p) => {
    await p.getByRole('button', { name: 'Randomise teams' }).click()
    await expect(p.locator('.grp h3').first()).toHaveText('Team 1 2')
    const teams = await p.locator('.grp').evaluateAll((gs) => gs.map((g) => [...g.querySelectorAll('li button span:first-child')].map((e) => e.textContent).sort().join(' & ')).filter(Boolean).sort())
    await p.getByRole('button', { name: 'Scores' }).click()
    await p.getByRole('button', { name: 'Add the first round' }).click()
    await pickCourse(p)
    // By hand, one tap places both.
    await expect(p.locator('.grp .chip')).toHaveCount(4)
    await p.locator('.grp .chip').first().click()
    await expect(p.locator('.place:not(.empty)')).toHaveCount(2)
    for (let i = 0; i < 3; i++) {
      await p.getByRole('button', { name: 'Randomise groups' }).click()
      expect(await couples(p)).toEqual(teams)
    }
    // A swap moves both partners.
    const names = p.locator('.place .nm')
    const was = await names.allTextContents()
    await p.locator('.place').nth(1).click()
    await expect(p.locator('.place.on')).toHaveCount(2)
    await p.locator('.place').nth(6).click()
    expect(await names.allTextContents()).toEqual([...was.slice(6), ...was.slice(2, 6), ...was.slice(0, 2)])
    expect(await couples(p)).toEqual(teams)
  })
  await pair.check('Groups for pairs')
})

test('joining, changing and deleting a team tournament', async ({ pair }) => {
  await start(pair, /^Teams/, 3, '2')
  const links = await pair.both(async (p) => {
    // Three players leave one place short in the second team. Make room for one more.
    await p.getByRole('button', { name: /^Change the name, players or teams/ }).click()
    await expect(p.getByText('2 teams of 2')).toBeVisible()
    await p.getByLabel('How many players?').fill('2')
    await expect(p.getByText('3 players are already in.')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await p.getByLabel('How many players?').fill('4')
    await p.getByRole('button', { name: 'Save changes' }).click()
    await expect(p.getByText('3 of 4 players in')).toBeVisible()
    return p.url().replace('#tournament/', '#join/')
  })
  // Someone else opens the link on this phone.
  const as = (p: Page, name: string) => p.evaluate((n) => localStorage.setItem('golf:profile', JSON.stringify({ id: n, name: n, handicapIndex: 9, gender: 'm' })), name)
  await pair.both(async (p) => {
    const link = links[p === pair.phone ? 0 : 1]
    await as(p, 'Olivia')
    await p.goto('about:blank')
    await p.goto(link)
    await expect(p.getByText('3 of 4 players')).toBeVisible()
  })
  await pair.check('Join a team')
  await pair.both(async (p) => {
    const link = links[p === pair.phone ? 0 : 1]
    await p.getByRole('button', { name: /^Join as Olivia/ }).click()
    await p.getByText('Nearly ready').waitFor()
    // Only the organiser can delete it.
    await expect(p.getByRole('button', { name: 'Delete tournament' })).toHaveCount(0)
    await as(p, 'Peter')
    await p.goto('about:blank')
    await p.goto(link)
    await expect(p.getByText('This tournament is full')).toBeVisible()
    await expect(p.getByRole('button', { name: /^Join as/ })).toHaveCount(0)
    // Back to the organiser.
    const code = link.split('/').pop()!
    await p.evaluate((c) => {
      const all = JSON.parse(localStorage.getItem(`golf:round:${c}`)!)
      localStorage.setItem(`golf:me:${c}`, JSON.stringify(all.event.createdBy))
    }, code)
    await p.goto('about:blank')
    await p.goto(link.replace('#join/', '#tournament/'))
    await p.getByRole('button', { name: 'Delete tournament' }).click()
    await expect(p.getByRole('dialog')).toContainText('3 other players')
  })
  await pair.check('Delete tournament')
  await pair.both(async (p) => {
    await p.getByRole('dialog').getByRole('button', { name: 'Delete tournament' }).click()
    await p.getByRole('button', { name: 'New round' }).waitFor()
    await expect(p.getByText('Algarve Cup')).toHaveCount(0)
    await p.goto(links[p === pair.phone ? 0 : 1].replace('#join/', '#tournament/'))
    await expect(p.getByText('Tournament deleted')).toBeVisible()
  })
})
