import { useState } from 'react'
import { playerLimit } from '../engine/tournament'
import type { Tournament } from '../store/tournament'

const invite = (t: Tournament) => {
  const url = `${location.origin}${location.pathname}#join/${t.code}`
  return { url, text: `Join "${t.setup.name}" with code ${t.code}` }
}

/** Shares a tournament's link and code, or copies them where the phone has no share menu. `copied` is true for a moment after a copy. */
function useInvite(t: Tournament) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${invite(t).text}: ${invite(t).url}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      /* not allowed */
    }
  }
  async function share() {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: t.setup.name, ...invite(t) })
    } catch {
      /* cancelled */
    }
  }
  return { share, copy, copied }
}

/** The small button at the top of a tournament. */
export function InviteButton({ t }: { t: Tournament }) {
  const { share, copied } = useInvite(t)
  return (
    <button className="invite-btn" onClick={share} aria-label={`Invite players to join with code ${t.code}`}>
      {copied ? (
        'Invite link copied'
      ) : (
        <>
          + Invite · <span className="invite-code">{t.code}</span>
        </>
      )}
    </button>
  )
}

/** How people get in without the organiser typing them: a link to send, or a code to read out. */
export function InviteCard({ t }: { t: Tournament }) {
  const { share, copy, copied } = useInvite(t)
  return (
    <section className="card invitecard">
      <h2 className="ct">Let players add themselves</h2>
      <p className="muted small">Send the link to your group chat. Each player taps it and joins with their own name and handicap.</p>
      <button className="primary block" onClick={share}>
        Share the link
      </button>
      <div className="codeline">
        <span>
          <span className="muted small">Or they tap Join with code and enter</span>
          <strong>{t.code}</strong>
        </span>
        <button className="link" onClick={copy}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <p className="muted small">
        {t.players.length} of {playerLimit(t.setup)} players in so far.
      </p>
    </section>
  )
}
