import { toParText, type CardHole, type ShareCardData } from './cardData'

/** Story size used by Instagram, Snapchat and Facebook stories. */
export const CARD_W = 1080
export const CARD_H = 1920

export type CardKind = 'score' | 'highlights' | 'board'
export type CardTheme = 'green' | 'ivory'

interface Palette {
  bg: string
  bg2: string
  ink: string
  muted: string
  brass: string
  line: string
  up: string
  upInk: string
  down: string
  downInk: string
  soft: string
}

const PALETTES: Record<CardTheme, Palette> = {
  green: {
    bg: '#183528',
    bg2: '#0E2218',
    ink: '#F3EEE1',
    muted: '#B7C2B4',
    brass: '#D9BC78',
    line: 'rgba(217, 188, 120, 0.35)',
    up: '#C9E59A',
    upInk: '#132A1F',
    down: '#EF9A80',
    downInk: '#132A1F',
    soft: 'rgba(217, 188, 120, 0.14)',
  },
  ivory: {
    bg: '#F7F2E6',
    bg2: '#EAE2CF',
    ink: '#132A1F',
    muted: '#5E6B5F',
    brass: '#9C7A33',
    line: 'rgba(156, 122, 51, 0.4)',
    up: '#1F5A3A',
    upInk: '#F7F2E6',
    down: '#B5523A',
    downInk: '#F7F2E6',
    soft: 'rgba(156, 122, 51, 0.12)',
  },
}

const SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif"
const SANS = "Manrope, Inter, -apple-system, 'Segoe UI', Roboto, sans-serif"

/** Canvas only uses web fonts once they have loaded, so wait for the ones the cards draw with. */
export async function loadCardFonts() {
  if (!document.fonts) return
  await Promise.all(
    ['700 100px "Playfair Display"', 'italic 600 100px "Playfair Display"', '500 40px Manrope', '700 40px Manrope', '800 40px Manrope'].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  )
}

type Ctx = CanvasRenderingContext2D

function font(c: Ctx, weight: number | string, size: number, family = SANS) {
  c.font = `${weight} ${size}px ${family}`
}

/** Draw text with letter spacing (canvas letterSpacing is not everywhere yet). */
function spaced(c: Ctx, text: string, x: number, y: number, spacing: number, align: 'left' | 'center' | 'right' = 'center') {
  const widths = [...text].map((ch) => c.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1)
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  const prev = c.textAlign
  c.textAlign = 'left'
  ;[...text].forEach((ch, i) => {
    c.fillText(ch, cx, y)
    cx += widths[i] + spacing
  })
  c.textAlign = prev
}

/** Shrink a line until it fits the width. */
function fitText(c: Ctx, text: string, maxW: number, weight: number | string, size: number, family: string, min = 28) {
  let s = size
  font(c, weight, s, family)
  while (c.measureText(text).width > maxW && s > min) {
    s -= 2
    font(c, weight, s, family)
  }
  if (c.measureText(text).width <= maxW) return text
  let t = text
  while (t.length > 1 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}

/** Wrap a title onto at most two lines. */
function wrap2(c: Ctx, text: string, maxW: number): string[] {
  if (c.measureText(text).width <= maxW) return [text]
  const words = text.split(' ')
  let line = ''
  let i = 0
  for (; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i]
    if (c.measureText(test).width > maxW && line) break
    line = test
  }
  let rest = words.slice(i).join(' ')
  while (rest && c.measureText(rest).width > maxW) rest = rest.slice(0, -2).trimEnd() + '…'
  return rest ? [line, rest] : [line]
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

function background(c: Ctx, p: Palette, theme: CardTheme) {
  const g = c.createLinearGradient(0, 0, 0, CARD_H)
  g.addColorStop(0, p.bg)
  g.addColorStop(1, p.bg2)
  c.fillStyle = g
  c.fillRect(0, 0, CARD_W, CARD_H)
  // A soft light from the top, like evening sun on the course.
  const glow = c.createRadialGradient(CARD_W / 2, 360, 40, CARD_W / 2, 360, 900)
  glow.addColorStop(0, theme === 'green' ? 'rgba(217, 188, 120, 0.16)' : 'rgba(255, 255, 255, 0.7)')
  glow.addColorStop(1, theme === 'green' ? 'rgba(217, 188, 120, 0)' : 'rgba(255, 255, 255, 0)')
  c.fillStyle = glow
  c.fillRect(0, 0, CARD_W, CARD_H)
  // Fairway stripes along the bottom.
  c.save()
  const stripe = c.createLinearGradient(0, CARD_H - 620, 0, CARD_H)
  const tone = theme === 'green' ? '243, 238, 225' : '31, 90, 58'
  stripe.addColorStop(0, `rgba(${tone}, 0)`)
  stripe.addColorStop(1, `rgba(${tone}, ${theme === 'green' ? 0.07 : 0.08})`)
  c.fillStyle = stripe
  for (let i = -4; i < 14; i += 2) {
    c.beginPath()
    c.moveTo(i * 120, CARD_H)
    c.lineTo(i * 120 + 120, CARD_H)
    c.lineTo(i * 120 + 620, CARD_H - 620)
    c.lineTo(i * 120 + 500, CARD_H - 620)
    c.fill()
  }
  c.restore()
  // Double brass frame.
  c.strokeStyle = p.brass
  c.lineWidth = 3
  rr(c, 44, 44, CARD_W - 88, CARD_H - 88, 36)
  c.stroke()
  c.strokeStyle = p.line
  c.lineWidth = 1.5
  rr(c, 60, 60, CARD_W - 120, CARD_H - 120, 26)
  c.stroke()
}

function flag(c: Ctx, x: number, y: number, s: number, colour: string) {
  c.save()
  c.strokeStyle = colour
  c.fillStyle = colour
  c.lineWidth = s * 0.09
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(x, y + s)
  c.lineTo(x, y)
  c.stroke()
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x + s * 0.62, y + s * 0.2)
  c.lineTo(x, y + s * 0.4)
  c.closePath()
  c.fill()
  c.beginPath()
  c.ellipse(x, y + s, s * 0.32, s * 0.08, 0, 0, Math.PI * 2)
  c.globalAlpha = 0.5
  c.fill()
  c.restore()
}

function header(c: Ctx, p: Palette, kicker: string, d: ShareCardData) {
  flag(c, CARD_W / 2 - 14, 176, 56, p.brass)
  c.fillStyle = p.brass
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  font(c, 800, 28)
  spaced(c, kicker.toUpperCase(), CARD_W / 2, 296, 7)
  c.fillStyle = p.ink
  font(c, 700, 68, SERIF)
  const lines = wrap2(c, d.course, CARD_W - 240)
  lines.forEach((l, i) => c.fillText(l, CARD_W / 2, 392 + i * 80))
  const y = 392 + (lines.length - 1) * 80 + 60
  c.fillStyle = p.muted
  font(c, 600, 34)
  const date = new Date(d.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  c.fillText(fitText(c, `${d.playerName} · ${date}`, CARD_W - 240, 600, 34, SANS), CARD_W / 2, y)
  return y
}

function footer(c: Ctx, p: Palette) {
  c.textAlign = 'center'
  c.fillStyle = p.brass
  font(c, 'italic 600', 44, SERIF)
  c.fillText('Golf Scorer', CARD_W / 2, CARD_H - 236)
  c.strokeStyle = p.line
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(CARD_W / 2 - 260, CARD_H - 250)
  c.lineTo(CARD_W / 2 - 160, CARD_H - 250)
  c.moveTo(CARD_W / 2 + 160, CARD_H - 250)
  c.lineTo(CARD_W / 2 + 260, CARD_H - 250)
  c.stroke()
}

/** Scorecard marks: circles under par, squares over, as golfers mark a card. */
function holeMark(c: Ctx, p: Palette, h: CardHole, x: number, y: number, r: number) {
  const d = h.score == null ? null : h.score - h.par
  c.lineWidth = 3
  let text = p.ink
  if (d == null) {
    c.strokeStyle = p.line
    c.setLineDash([6, 8])
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.stroke()
    c.setLineDash([])
    text = p.muted
  } else if (d <= -2) {
    c.fillStyle = p.brass
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = p.brass
    c.beginPath()
    c.arc(x, y, r + 9, 0, Math.PI * 2)
    c.stroke()
    text = p.upInk === '#132A1F' ? '#132A1F' : '#F7F2E6'
  } else if (d === -1) {
    c.fillStyle = p.up
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    text = p.upInk
  } else if (d === 0) {
    c.strokeStyle = p.line
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.stroke()
  } else if (d === 1) {
    c.strokeStyle = p.down
    rr(c, x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, 8)
    c.stroke()
    text = p.down
  } else {
    c.fillStyle = p.down
    rr(c, x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, 8)
    c.fill()
    text = p.downInk
  }
  c.fillStyle = text
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  font(c, 800, r * 0.95)
  c.fillText(h.score == null ? '–' : String(h.score), x, y + 2)
  c.textBaseline = 'alphabetic'
}

function holeStrip(c: Ctx, p: Palette, holes: CardHole[], top: number) {
  const perRow = holes.length > 9 ? Math.ceil(holes.length / 2) : holes.length
  const rows = Math.ceil(holes.length / perRow)
  const gap = Math.min(104, (CARD_W - 220) / perRow)
  const r = Math.min(38, gap * 0.38)
  holes.forEach((h, i) => {
    const row = Math.floor(i / perRow)
    const col = i % perRow
    const inRow = Math.min(perRow, holes.length - row * perRow)
    const x = CARD_W / 2 - ((inRow - 1) * gap) / 2 + col * gap
    const y = top + row * 150
    c.fillStyle = p.muted
    c.textAlign = 'center'
    font(c, 700, 22)
    c.fillText(String(h.n), x, y - r - 16)
    holeMark(c, p, h, x, y, r)
  })
  return top + (rows - 1) * 150 + r
}

function statTiles(c: Ctx, p: Palette, tiles: { label: string; value: string }[], top: number) {
  if (!tiles.length) return
  const w = (CARD_W - 200 - (tiles.length - 1) * 20) / tiles.length
  tiles.forEach((t, i) => {
    const x = 100 + i * (w + 20)
    c.fillStyle = p.soft
    rr(c, x, top, w, 190, 24)
    c.fill()
    c.strokeStyle = p.line
    c.lineWidth = 1.5
    c.stroke()
    c.fillStyle = p.ink
    c.textAlign = 'center'
    c.fillText(fitText(c, t.value, w - 24, 800, 64, SANS), x + w / 2, top + 106)
    c.fillStyle = p.brass
    font(c, 800, 22)
    spaced(c, t.label.toUpperCase(), x + w / 2, top + 156, 3)
  })
}

function scoreCard(c: Ctx, p: Palette, d: ShareCardData) {
  const y0 = header(c, p, 'Round summary', d)
  // Big gross score.
  c.fillStyle = p.ink
  c.textAlign = 'center'
  font(c, 700, 300, SERIF)
  c.fillText(String(d.gross || '–'), CARD_W / 2, y0 + 330)
  // To par pill.
  const label = `${toParText(d.toPar)}${d.toPar === 0 ? ' par' : ''}  ·  ${d.holesPlayed === d.holesTotal ? `${d.holesTotal} holes` : `${d.holesPlayed} of ${d.holesTotal} holes`}`
  font(c, 800, 36)
  const w = c.measureText(label).width + 72
  const good = d.toPar <= 0
  c.fillStyle = good ? p.up : p.soft
  rr(c, CARD_W / 2 - w / 2, y0 + 410, w, 72, 36)
  c.fill()
  if (!good) {
    c.strokeStyle = p.brass
    c.lineWidth = 2
    c.stroke()
  }
  c.fillStyle = good ? p.upInk : p.ink
  c.fillText(label, CARD_W / 2, y0 + 459)

  const stripBottom = holeStrip(c, p, d.holes, y0 + 610)

  const tiles: { label: string; value: string }[] = []
  if (d.eagles + d.birdies) tiles.push({ label: d.eagles ? 'Birdies+' : 'Birdies', value: String(d.eagles + d.birdies) })
  tiles.push({ label: 'Pars', value: String(d.pars) })
  if (d.fairways) tiles.push({ label: 'Fairways', value: `${d.fairways.hit}/${d.fairways.of}` })
  if (d.greens) tiles.push({ label: 'Greens', value: `${d.greens.hit}/${d.greens.of}` })
  if (d.putts != null) tiles.push({ label: 'Putts', value: String(d.putts) })
  statTiles(c, p, tiles.slice(0, 4), Math.min(stripBottom + 70, CARD_H - 520))
  footer(c, p)
}

function distribution(c: Ctx, p: Palette, d: ShareCardData, top: number) {
  const parts = [
    { n: d.eagles, label: 'Eagles', colour: p.brass },
    { n: d.birdies, label: 'Birdies', colour: p.up },
    { n: d.pars, label: 'Pars', colour: p.muted },
    { n: d.bogeys, label: 'Bogeys', colour: p.down },
    { n: d.doubles, label: 'Double+', colour: p.downInk === '#132A1F' ? '#B65F49' : '#7E3524' },
  ].filter((x) => x.n > 0)
  const total = parts.reduce((s, x) => s + x.n, 0)
  if (!total) return top
  const x0 = 120
  const W = CARD_W - 240
  let x = x0
  c.save()
  rr(c, x0, top, W, 44, 22)
  c.clip()
  parts.forEach((pt) => {
    const w = (pt.n / total) * W
    c.fillStyle = pt.colour
    c.fillRect(x, top, w + 1, 44)
    x += w
  })
  c.restore()
  // Legend.
  font(c, 700, 28)
  const items = parts.map((pt) => ({ ...pt, text: `${pt.n} ${pt.n === 1 ? pt.label.replace(/s$/, '') : pt.label}` }))
  const widths = items.map((it) => c.measureText(it.text).width + 30)
  const totalW = widths.reduce((a, b) => a + b, 0) + (items.length - 1) * 28
  let lx = CARD_W / 2 - totalW / 2
  items.forEach((it, i) => {
    c.fillStyle = it.colour
    c.beginPath()
    c.arc(lx + 9, top + 96, 9, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = p.ink
    c.textAlign = 'left'
    c.fillText(it.text, lx + 30, top + 106)
    lx += widths[i] + 28
  })
  c.textAlign = 'center'
  return top + 130
}

function highlightsCard(c: Ctx, p: Palette, d: ShareCardData) {
  const y0 = header(c, p, 'Round highlights', d)
  let y = y0 + 30
  c.fillStyle = p.ink
  c.textAlign = 'center'
  font(c, 700, 150, SERIF)
  c.fillText(String(d.gross || '–'), CARD_W / 2, y + 140)
  c.fillStyle = d.toPar <= 0 ? p.up : p.brass
  font(c, 800, 40)
  c.fillText(d.toPar === 0 ? 'Level par' : `${toParText(d.toPar)} to par`, CARD_W / 2, y + 206)
  y = distribution(c, p, d, y + 250)
  y += 30
  const BLOCK = 215
  d.highlights.forEach((h) => {
    // Keep clear of the footer and the bottom of a story, where the apps put their reply box.
    if (y + BLOCK > CARD_H - 290) return
    c.strokeStyle = p.line
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(160, y)
    c.lineTo(CARD_W - 160, y)
    c.stroke()
    c.fillStyle = p.brass
    font(c, 800, 26)
    spaced(c, h.label.toUpperCase(), CARD_W / 2, y + 62, 6)
    c.fillStyle = p.ink
    c.fillText(fitText(c, h.value, CARD_W - 260, 700, 76, SERIF), CARD_W / 2, y + 146)
    if (h.detail) {
      c.fillStyle = p.muted
      c.fillText(fitText(c, h.detail, CARD_W - 260, 600, 34, SANS), CARD_W / 2, y + 196)
    }
    y += BLOCK
  })
  footer(c, p)
}

function boardCard(c: Ctx, p: Palette, d: ShareCardData) {
  const g = d.game!
  const y0 = header(c, p, g.title, d)
  c.textAlign = 'center'
  const won = g.myPos === 1
  if (g.myPos) {
    c.fillStyle = won ? p.brass : p.ink
    font(c, 700, 96, SERIF)
    const ordinal = `${g.myPos}${['th', 'st', 'nd', 'rd'][g.myPos % 100 >= 11 && g.myPos % 100 <= 13 ? 0 : g.myPos % 10] ?? 'th'}`
    c.fillText(won ? 'Winner' : `${ordinal} place`, CARD_W / 2, y0 + 150)
    c.fillStyle = p.muted
    font(c, 600, 34)
    c.fillText(won ? `Top of ${g.players}` : `out of ${g.players}`, CARD_W / 2, y0 + 206)
  }
  // Rows: everyone up to eight, otherwise the top seven and me.
  let rows = g.standings
  if (rows.length > 8) {
    const mine = rows.find((r) => r.me)
    rows = rows.slice(0, 7)
    if (mine && !rows.includes(mine)) rows.push(mine)
    else rows = g.standings.slice(0, 8)
  }
  const top = y0 + (g.myPos ? 280 : 120)
  const avail = CARD_H - 360 - top
  const rowH = Math.min(130, avail / rows.length)
  rows.forEach((r, i) => {
    const y = top + i * rowH
    if (r.me) {
      c.fillStyle = p.soft
      rr(c, 100, y, CARD_W - 200, rowH - 14, 22)
      c.fill()
      c.strokeStyle = p.brass
      c.lineWidth = 2
      c.stroke()
    } else if (i > 0) {
      c.strokeStyle = p.line
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(130, y - 7)
      c.lineTo(CARD_W - 130, y - 7)
      c.stroke()
    }
    const mid = y + (rowH - 14) / 2
    c.textBaseline = 'middle'
    // Position badge.
    const lead = r.pos === 1
    c.fillStyle = lead ? p.brass : 'transparent'
    c.beginPath()
    c.arc(170, mid, 30, 0, Math.PI * 2)
    if (lead) c.fill()
    else {
      c.strokeStyle = p.line
      c.lineWidth = 2
      c.stroke()
    }
    c.fillStyle = lead ? (p.upInk === '#132A1F' ? '#132A1F' : '#F7F2E6') : p.ink
    c.textAlign = 'center'
    font(c, 800, 30)
    c.fillText(String(r.pos), 170, mid + 1)
    c.fillStyle = p.ink
    c.textAlign = 'left'
    const valueFont = Math.min(52, rowH * 0.42)
    font(c, 800, valueFont)
    const vw = c.measureText(r.display).width
    c.fillText(fitText(c, r.name, CARD_W - 360 - vw - 40, r.me ? 800 : 600, Math.min(46, rowH * 0.4), SANS), 230, mid + 1)
    c.textAlign = 'right'
    c.fillStyle = r.me || lead ? p.brass : p.ink
    font(c, 800, valueFont)
    c.fillText(r.display, CARD_W - 140, mid + 1)
    c.textBaseline = 'alphabetic'
  })
  footer(c, p)
}

export function availableCards(d: ShareCardData): CardKind[] {
  const out: CardKind[] = ['score']
  if (d.holesPlayed > 0) out.push('highlights')
  if (d.game) out.push('board')
  return out
}

export function drawCard(canvas: HTMLCanvasElement, d: ShareCardData, kind: CardKind, theme: CardTheme) {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const c = canvas.getContext('2d')!
  const p = PALETTES[theme]
  c.clearRect(0, 0, CARD_W, CARD_H)
  background(c, p, theme)
  if (kind === 'score') scoreCard(c, p, d)
  else if (kind === 'highlights') highlightsCard(c, p, d)
  else if (d.game) boardCard(c, p, d)
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image'))), 'image/png'))
}
