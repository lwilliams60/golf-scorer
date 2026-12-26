import { expect, test as base, type Page } from '@playwright/test'

/** Screen size, with the height of the clock area and the home bar area. */
export type Phone = { width: number; height: number; top: number; bottom: number }

type Item = { name: string; top: number; bottom: number }

/** Every visible piece of text, control and picture on the screen, or in the window open on top of it. */
const items = (page: Page) =>
  page.evaluate(() => {
    const root = [...document.querySelectorAll('[role=dialog]')].pop() ?? document.body
    const scroll = root.matches('.scroll') ? root.scrollTop : root === document.body ? window.scrollY : 0
    const out: Item[] = []
    for (const e of root.querySelectorAll('*')) {
      const r = e.getBoundingClientRect()
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) || e.matches('button, input, select, textarea, svg, img, video')
      if (!own || !r.width || !r.height) continue
      const name = (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30)
      out.push({ name, top: r.top + scroll, bottom: r.bottom + scroll })
    }
    return out
  })

/** Scrolls the page, or the window open on top of it, and waits for it to stay there. Returns how far it went. */
const scrollTo = async (page: Page, y: number) => {
  const go = () =>
    page.evaluate((y) => {
      const root = [...document.querySelectorAll('[role=dialog]')].pop()
      if (root && !root.matches('.scroll')) return { was: 0, now: 0 }
      const s = root ?? document.documentElement
      const was = s.scrollTop
      s.scrollTop = y
      return { was, now: s.scrollTop }
    }, y)
  let { now } = await go()
  // The app may be about to scroll by itself, say to what's missing on a hole, so go again if it has moved.
  for (let tries = 0; tries < 8; tries++) {
    // Also lets the strip behind the clock fade in.
    await page.waitForTimeout(250)
    const again = await go()
    now = again.now
    if (again.was === again.now) return now
  }
  throw new Error('The page keeps scrolling by itself')
}

/** Controls a finger can reach that sit in the band between two heights. */
const controlsBetween = (page: Page, from: number, to: number) =>
  page.evaluate(
    ([from, to]) =>
      [...document.querySelectorAll('button, a, input, select')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          const top = Math.max(r.top, from)
          const bottom = Math.min(r.bottom, to)
          if (!r.width || bottom - top < 2) return false
          const hit = document.elementFromPoint(r.left + r.width / 2, (top + bottom) / 2)
          return hit !== null && e.contains(hit)
        })
        .map((e) => e.getAttribute('aria-label') || e.textContent),
    [from, to],
  )

/** The biggest colour difference along any row behind the clock. Text running through it makes this large. */
const clockContrast = async (page: Page, { width, top }: Phone) => {
  const png = (await page.screenshot({ clip: { x: 0, y: 0, width, height: top } })).toString('base64')
  return page.evaluate(async (png) => {
    const img = new Image()
    img.src = `data:image/png;base64,${png}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    let most = 0
    for (let y = 0; y < c.height; y++) {
      const row = g.getImageData(0, y, c.width, 1).data
      let lo = 255
      let hi = 0
      for (let i = 0; i < row.length; i += 4) {
        lo = Math.min(lo, row[i + 1])
        hi = Math.max(hi, row[i + 1])
      }
      most = Math.max(most, hi - lo)
    }
    return most
  }, png)
}

/** The same screen twice: once as an iPhone shows it, and once with no clock or home bar to compare against. */
export class Pair {
  readonly phone: Page
  readonly plain: Page
  readonly size: Phone
  readonly picture: (name: string) => string

  constructor(phone: Page, plain: Page, size: Phone, picture: (name: string) => string) {
    this.phone = phone
    this.plain = plain
    this.size = size
    this.picture = picture
  }

  /** Does the same thing on both. */
  async both<T>(step: (page: Page) => Promise<T>) {
    return Promise.all([step(this.phone), step(this.plain)])
  }

  async check(name: string) {
    const { phone, plain, size } = this
    await base.step(`check ${name}`, async () => {
      await this.both((p) => scrollTo(p, 0))
      await phone.screenshot({ path: this.picture(name) })
      const [a, b] = await Promise.all([items(phone), items(plain)])
      expect(a.map((i) => i.name.replace(/[A-Z0-9]{6}/, 'CODE')), `${name}: both copies show the same things`).toEqual(b.map((i) => i.name.replace(/[A-Z0-9]{6}/, 'CODE')))

      // Making room for the clock moves the whole screen down once. It must not open a gap part way down.
      const gaps = a.flatMap((x, i) => {
        const [next, was, wasNext] = [a[i + 1], b[i], b[i + 1]]
        if (!next || wasNext.top < was.bottom) return []
        const extra = next.top - x.bottom - (wasNext.top - was.bottom)
        return extra > 8 ? [`${Math.round(extra)} px extra between "${x.name}" and "${next.name}"`] : []
      })
      expect.soft(gaps, `${name}: empty gaps that only show on an iPhone`).toEqual([])

      expect.soft(await controlsBetween(phone, 0, size.top), `${name}: controls under the clock`).toEqual([])
      const wide = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect.soft(wide, `${name}: pixels wider than the screen`).toBeLessThanOrEqual(0)

      for (const y of [60, 300, 1e6]) {
        if (!(await scrollTo(phone, y))) break
        expect.soft(await clockContrast(phone, size), `${name}: page showing behind the clock when scrolled`).toBeLessThan(12)
      }
      if (size.bottom) expect.soft(await controlsBetween(phone, size.height - size.bottom, size.height), `${name}: controls under the home bar`).toEqual([])
      await phone.screenshot({ path: this.picture(`${name}, scrolled`) })
      await this.both((p) => scrollTo(p, 0))
    })
  }
}

export const test = base.extend<{ phone: Phone; pair: Pair }>({
  phone: [{ width: 393, height: 852, top: 59, bottom: 34 }, { option: true }],
  pair: async ({ browser, phone, contextOptions }, run, info) => {
    const errors: string[] = []
    const open = async (top: number, bottom: number) => {
      // With motion off, nothing is still scrolling while the screen is measured.
      const context = await browser.newContext({ ...contextOptions, viewport: { width: phone.width, height: phone.height }, hasTouch: true, reducedMotion: 'reduce' })
      // Nothing outside this computer is needed, and a slow reply must not change the result.
      await context.route(/fonts\.g|\/api\//, (r) => r.abort())
      await context.route(/server\.test/, (r) =>
        r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }),
      )
      const page = await context.newPage()
      page.setDefaultTimeout(10_000)
      page.on('pageerror', (e) => errors.push(e.message))
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom } })
      return page
    }
    const pair = new Pair(await open(phone.top, phone.bottom), await open(0, 0), phone, (name) => info.outputPath(`${name}.png`))
    await run(pair)
    await Promise.all([pair.phone.context().close(), pair.plain.context().close()])
    expect(errors, 'errors in the app').toEqual([])
  },
})
