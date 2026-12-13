import { useEffect, useMemo, useRef, useState } from 'react'
import type { Round } from '../engine/types'
import { buildShareCard } from '../share/cardData'
import { availableCards, canvasToBlob, drawCard, loadCardFonts, type CardKind, type CardTheme } from '../share/drawCard'

const CARD_NAMES: Record<CardKind, string> = { score: 'Score', highlights: 'Highlights', board: 'Leaderboard' }

interface Rendered {
  kind: CardKind
  file: File
  url: string
}

/** Full-screen sheet with story-sized round cards to post to Instagram, Snapchat, Facebook and the rest. */
export function ShareCards({ round, playerId, onClose }: { round: Round; playerId: string; onClose: () => void }) {
  const data = useMemo(() => buildShareCard(round, playerId), [round, playerId])
  const kinds = useMemo(() => availableCards(data), [data])
  const [theme, setTheme] = useState<CardTheme>('green')
  const [cards, setCards] = useState<Rendered[]>([])
  const [active, setActive] = useState(0)
  const [note, setNote] = useState('')
  const strip = useRef<HTMLDivElement>(null)

  // Draw every card up front so the share sheet can open straight from the tap (iOS needs that).
  useEffect(() => {
    let live = true
    const made: Rendered[] = []
    ;(async () => {
      await loadCardFonts()
      for (const kind of kinds) {
        const canvas = document.createElement('canvas')
        drawCard(canvas, data, kind, theme)
        const blob = await canvasToBlob(canvas)
        const slug = round.course.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        made.push({ kind, file: new File([blob], `${slug || 'round'}-${kind}.png`, { type: 'image/png' }), url: URL.createObjectURL(blob) })
      }
      if (live) setCards(made)
      else made.forEach((m) => URL.revokeObjectURL(m.url))
    })()
    return () => {
      live = false
    }
  }, [data, kinds, theme, round.course.name])
  useEffect(() => () => cards.forEach((m) => URL.revokeObjectURL(m.url)), [cards])

  // Close on Escape, and keep the page behind from scrolling.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  function onScroll() {
    const el = strip.current
    if (!el) return
    const i = Math.round(el.scrollLeft / el.clientWidth)
    if (i !== active) setActive(i)
  }
  function jump(i: number) {
    strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' })
    setActive(i)
  }

  const current = cards[active]
  const canShareFiles = !!current && typeof navigator.canShare === 'function' && navigator.canShare({ files: [current.file] })

  function save(card: Rendered) {
    const a = document.createElement('a')
    a.href = card.url
    a.download = card.file.name
    a.click()
    setNote('Saved. Add it to your story from your photos.')
  }

  async function share() {
    if (!current) return
    setNote('')
    if (!canShareFiles) return save(current)
    try {
      await navigator.share({ files: [current.file], title: round.name })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') save(current)
    }
  }

  return (
    <div className="share-sheet" role="dialog" aria-modal="true" aria-label="Share your round">
      <div className="share-top">
        <button className="link" onClick={onClose}>
          Close
        </button>
        <h2>Share your round</h2>
        <div className="seg share-theme" role="group" aria-label="Card colour">
          {(['green', 'ivory'] as CardTheme[]).map((t) => (
            <button key={t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)} aria-pressed={theme === t}>
              {t === 'green' ? 'Green' : 'Ivory'}
            </button>
          ))}
        </div>
      </div>
      <div className="share-strip" ref={strip} onScroll={onScroll}>
        {kinds.map((k, i) => (
          <div className="share-slide" key={k}>
            {cards[i] ? <img src={cards[i].url} alt={`${CARD_NAMES[k]} card`} /> : <div className="share-loading" />}
          </div>
        ))}
      </div>
      <div className="share-dots">
        {kinds.map((k, i) => (
          <button key={k} className={i === active ? 'on' : ''} onClick={() => jump(i)}>
            {CARD_NAMES[k]}
          </button>
        ))}
      </div>
      <div className="share-actions">
        <button className="primary" onClick={share} disabled={!current}>
          {canShareFiles ? 'Share to story' : 'Save image'}
        </button>
        {canShareFiles && current && (
          <button className="secondary" onClick={() => save(current)}>
            Save
          </button>
        )}
      </div>
      <p className="muted small share-note">{note || (canShareFiles || !current ? 'Pick Instagram, Snapchat, Facebook or WhatsApp from the share menu.' : 'Save the image, then add it to your story from your photos.')}</p>
    </div>
  )
}
