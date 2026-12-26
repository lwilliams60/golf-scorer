import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { expect, test } from '@playwright/test'

// An open app has to move to a new version by itself, but never while something is half done.
test.use({ serviceWorkers: 'allow' })

const APP = 'node_modules/.tmp/screens-app'
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' }

let version = 1
let server: Server
let url = ''

/** Serves the built app, with the version number in the page title. */
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://app').pathname
    const file = path === '/' ? '/index.html' : path
    const body = await readFile(join(APP, file)).catch(() => null)
    if (!body) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    if (file === '/index.html') res.end(body.toString().replace(/<title>.*<\/title>/, `<title>v${version}</title>`))
    else if (file === '/sw.js') res.end(body.toString().replace(/(index\.html",revision:")[^"]+/, `$1v${version}`))
    else res.end(body)
  })
  await new Promise<void>((done) => server.listen(0, done))
  url = `http://localhost:${(server.address() as AddressInfo).port}/`
})
test.afterAll(() => server.close())

test('moves to a new version', async ({ page }) => {
  // As when the app comes back from the background.
  const back = () => page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))
  const newest = () => page.evaluate(async (v) => (await (await caches.match('/index.html', { ignoreSearch: true }))?.text())?.includes(`<title>v${v}<`), version).catch(() => false)

  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller)

  version++
  await page.reload()
  await expect(page, 'opening the app').toHaveTitle('v2')

  await page.getByText('Get started').click()
  await page.getByLabel('Your name').fill('Luke')
  await page.getByLabel('Handicap Index').fill('6')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.goto(`${url}#create`)
  await page.getByLabel('Name', { exact: true }).first().fill('Half done')
  version++
  await back()
  await expect.poll(newest).toBe(true)
  await page.waitForTimeout(500)
  await expect(page.getByLabel('Name', { exact: true }).first(), 'a form being filled in').toHaveValue('Half done')
  await expect(page).toHaveTitle('v2')

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page, 'leaving the form').toHaveTitle('v3')

  await page.locator('body').click({ position: { x: 4, y: 300 } })
  version++
  await back()
  await expect(page, 'on a screen with nothing half done').toHaveTitle('v4')
})
