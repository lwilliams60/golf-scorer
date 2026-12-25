import { useState } from 'react'
import { isEmail, methods, sendCode, sendEmailCode, signInWith, toE164, verifyCode, verifyEmailCode } from '../store/auth'

type Via = 'email' | 'phone'

export function SignInScreen({ onBack }: { onBack: () => void }) {
  const hasEmail = methods.includes('email')
  const hasPhone = methods.includes('phone')
  const [via, setVia] = useState<Via>(hasEmail ? 'email' : 'phone')
  const [raw, setRaw] = useState('')
  // Where the code went: an email address or a +44… number.
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const target = via === 'email' ? (isEmail(raw) ? raw.trim().toLowerCase() : null) : toE164(raw)

  async function send() {
    if (!target) return
    setBusy(true)
    setErr('')
    try {
      if (via === 'email') await sendEmailCode(target)
      else await sendCode(target)
      setSentTo(target)
    } catch {
      setErr(
        via === 'email'
          ? "We couldn't send an email to that address. Check it, or wait a minute and try again."
          : "We couldn't send a text to that number. Check it and try again.",
      )
    }
    setBusy(false)
  }

  async function verify(c: string) {
    setBusy(true)
    setErr('')
    try {
      if (via === 'email') await verifyEmailCode(sentTo!, c)
      else await verifyCode(sentTo!, c)
    } catch {
      setErr(`That code didn't work. Check the ${via === 'email' ? 'email' : 'text'} or send a new one.`)
      setCode('')
      setBusy(false)
    }
  }

  async function oauth(p: 'google' | 'apple') {
    setBusy(true)
    setErr('')
    try {
      await signInWith(p)
    } catch {
      setErr(`Couldn't open ${p === 'google' ? 'Google' : 'Apple'}. Try again, or use your email.`)
      setBusy(false)
    }
  }

  if (sentTo)
    return (
      <div className="screen">
        <div className="top" style={{ minHeight: 0 }} />
        <main className="pad" style={{ paddingLeft: 24, paddingRight: 24 }}>
          <button className="link muted" onClick={() => (setSentTo(null), setCode(''), setErr(''))}>
            ‹ Back
          </button>
          <h1 className="bigtitle">Enter your code</h1>
          <p className="lead">
            {via === 'email' ? `We've emailed a 6-digit code to ${sentTo}.` : `We've texted a 6-digit code to your mobile ending ••${sentTo.slice(-2)}.`}
          </p>
          <input
            className="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
            value={code}
            disabled={busy}
            aria-label="6-digit code"
            style={{ height: 64, fontSize: 30 }}
            onChange={(e) => {
              const c = e.target.value.replace(/\D/g, '').slice(0, 6)
              setCode(c)
              if (c.length === 6) verify(c)
            }}
          />
          <p className="muted small" style={{ marginTop: 14 }}>
            Didn't arrive?{via === 'email' && ' Check your junk folder, or'}{' '}
            <button className="link" style={{ color: 'var(--accent)' }} disabled={busy} onClick={send}>
              send it again
            </button>
          </p>
          {err && <p className="warn">{err}</p>}
        </main>
      </div>
    )

  return (
    <div className="screen">
      <div className="top" style={{ minHeight: 0 }} />
      <main className="pad" style={{ paddingLeft: 24, paddingRight: 24 }}>
        <button className="link muted" onClick={onBack}>
          ‹ Back
        </button>
        <h1 className="bigtitle">Sign in</h1>
        <p className="lead">Your rounds, stats and handicap stay with you on any phone. No password to remember.</p>

        {methods.includes('apple') && (
          <button className="secondary block" disabled={busy} onClick={() => oauth('apple')}>
            Continue with Apple
          </button>
        )}
        {methods.includes('google') && (
          <button className="secondary block" disabled={busy} onClick={() => oauth('google')}>
            Continue with Google
          </button>
        )}
        {(methods.includes('apple') || methods.includes('google')) && (hasEmail || hasPhone) && (
          <p className="muted small" style={{ textAlign: 'center', margin: '22px 0 4px' }}>
            or
          </p>
        )}

        {(hasEmail || hasPhone) && (
          <>
            <label className="field">
              {via === 'email' ? 'Email' : 'Mobile number'}
              <input
                key={via}
                type={via === 'email' ? 'email' : 'tel'}
                inputMode={via === 'email' ? 'email' : 'tel'}
                autoComplete={via === 'email' ? 'email' : 'tel'}
                autoCapitalize="off"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder={via === 'email' ? 'you@example.com' : '07xxx xxxxxx'}
                style={{ fontSize: 20, height: 56 }}
                onKeyDown={(e) => e.key === 'Enter' && send()}
              />
            </label>
            <button className="primary block" disabled={!target || busy} onClick={send}>
              {busy ? 'Sending…' : via === 'email' ? 'Email me a code' : 'Text me a code'}
            </button>
            {hasEmail && hasPhone && (
              <button
                className="link muted block"
                style={{ textAlign: 'center' }}
                onClick={() => (setVia(via === 'email' ? 'phone' : 'email'), setRaw(''), setErr(''))}
              >
                {via === 'email' ? 'Use my mobile number instead' : 'Use my email instead'}
              </button>
            )}
          </>
        )}

        {err && <p className="warn">{err}</p>}
        <p className="muted small" style={{ marginTop: 20 }}>
          We only use your {hasEmail ? 'email' : hasPhone ? 'number' : 'account details'} to sign you in. They're stored securely with your
          account and never shown to other players.{' '}
          <a href="/privacy.html" style={{ color: 'var(--accent)' }}>
            Privacy policy
          </a>
        </p>
      </main>
    </div>
  )
}
