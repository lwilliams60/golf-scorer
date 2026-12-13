import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Round } from '../engine/types'
import { buildShareCard } from '../share/cardData'
import { availableCards, canvasToBlob, drawCard, loadCardFonts, type CardKind, type CardTheme } from '../share/drawCard'

type App = 'instagram' | 'snapchat' | 'facebook' | 'whatsapp' | 'more'

const APPS: Record<App, { name: string; icon: ReactNode; phoneHint: string; web?: string }> = {
  instagram: {
    name: 'Instagram',
    phoneHint: 'Tap Instagram, then Stories.',
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  snapchat: {
    name: 'Snapchat',
    phoneHint: 'Tap Snapchat, then add it to My Story.',
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
        <path d="M12 2.5c3.1 0 5.3 2.4 5.3 5.4v2.3c.5.2 1.1.1 1.6-.2.5-.2 1 .4.6.8-.5.5-1.3.8-2 1 .5 1.7 1.9 3.1 3.6 3.6.4.1.4.6 0 .8-.6.3-1.4.4-1.9.5-.2.4-.1 1-.6 1.1-.6.1-1.3-.2-2 0-1 .2-1.8 1.7-4.6 1.7s-3.6-1.5-4.6-1.7c-.7-.2-1.4.1-2 0-.5-.1-.4-.7-.6-1.1-.5-.1-1.3-.2-1.9-.5-.4-.2-.4-.7 0-.8 1.7-.5 3.1-1.9 3.6-3.6-.7-.2-1.5-.5-2-1-.4-.4.1-1 .6-.8.5.3 1.1.4 1.6.2V7.9c0-3 2.2-5.4 5.3-5.4z" />
      </svg>
    ),
  },
  facebook: {
    name: 'Facebook',
    phoneHint: 'Tap Facebook, then Share to story.',
    web: 'https://www.facebook.com/',
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
        <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H7.9v3h2.6V21h3z" />
      </svg>
    ),
  },
  whatsapp: {
    name: 'WhatsApp',
    phoneHint: 'Tap WhatsApp, then pick a chat or My status.',
    web: 'https://web.whatsapp.com/',
    icon: (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 20l1.2-3.8A8 8 0 1 1 8 19z" strokeLinejoin="round" />
        <path d="M9 8.5c0 3 2.5 6.5 6 6.5l1-1.3-1.8-1-.9.8c-1-.4-2.2-1.6-2.6-2.6l.8-.9-1-1.8z" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  more: { name: 'More', phoneHint: '', icon: null },
}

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
  }

  /** Put the card on the clipboard so it can be pasted into a post or chat on a computer. */
  async function copy(card: Rendered) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.file })])
      return true
    } catch {
      return false
    }
  }

  async function shareTo(app: App) {
    if (!current) return
    setNote('')
    // Phones: the system share menu takes the image straight into the app. Web pages can't open
    // an app's story editor with an image any other way; Instagram and Snapchat only allow it from native apps.
    if (canShareFiles) {
      setNote(APPS[app].phoneHint)
      try {
        await navigator.share({ files: [current.file], title: round.name })
        setNote('')
      } catch (e) {
        if ((e as Error).name !== 'AbortError') {
          save(current)
          setNote('Saved to your downloads. Add it to your story from your photos.')
        } else setNote('')
      }
      return
    }
    // Computers: stories can only be posted from the phone apps, so save it, and for chats and posts copy it and open the site.
    const web = APPS[app].web
    if (web) {
      const copied = await copy(current)
      if (!copied) save(current)
      window.open(web, '_blank', 'noopener')
      setNote(copied ? `Card copied. Paste it into ${APPS[app].name}.` : `Card saved. Attach it in ${APPS[app].name}.`)
    } else {
      save(current)
      setNote(`${APPS[app].name} stories can only be posted from the phone app. Card saved, or open Golf Scorer on your phone to share it in one tap.`)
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
      <div className="share-apps">
        {(['instagram', 'snapchat', 'facebook', 'whatsapp'] as App[]).map((app) => (
          <button key={app} onClick={() => shareTo(app)} disabled={!current} aria-label={`Share to ${APPS[app].name}`}>
            <span className={`share-app-icon ${app}`}>{APPS[app].icon}</span>
            <span>{APPS[app].name}</span>
          </button>
        ))}
        <button onClick={() => (canShareFiles ? shareTo('more') : current && save(current))} disabled={!current} aria-label={canShareFiles ? 'More ways to share' : 'Save image'}>
          <span className="share-app-icon more">{canShareFiles ? '•••' : '↓'}</span>
          <span>{canShareFiles ? 'More' : 'Save'}</span>
        </button>
      </div>
      <p className="muted small share-note">
        {note || (canShareFiles || !current ? 'Tap an app and pick it in the menu that opens. The card goes straight in.' : 'On your phone each button sends the card straight to the app.')}
      </p>
    </div>
  )
}
