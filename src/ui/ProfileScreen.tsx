import { PhotoCredit } from './Photo'
import { useState } from 'react'
import type { Profile } from '../store/profile'
import { deleteAccount, saveProfileToAccount, signInOn, signOut } from '../store/auth'
import { go } from '../nav'
import type { Gender } from '../engine/types'
import { newId } from '../store/round'
import { indexText, parseIndex } from '../engine/handicap'

export function ProfileScreen({
  profile,
  suggestedName,
  onSave,
}: {
  profile: Profile | null
  /** Name from Google or Apple sign-in, for a new profile. */
  suggestedName?: string
  onSave: (p: Profile) => void
}) {
  const [name, setName] = useState(profile?.name ?? suggestedName ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteErr, setDeleteErr] = useState('')
  const [index, setIndex] = useState(profile ? indexText(profile.handicapIndex) : '')
  const [gender, setGender] = useState<Gender>(profile?.gender ?? 'm')
  const idx = parseIndex(index)
  const valid = name.trim() && idx != null
  const plus = /^[+-]/.test(index.trim())

  return (
    <div className="screen">
      <header className="top">
        {profile && (
          <button className="link" onClick={() => go('')}>
            ‹ Back
          </button>
        )}
        <h1>{profile ? 'Your details' : 'Welcome'}</h1>
      </header>
      <main className="pad">
        {!profile && <p className="muted">Set up your player profile. Your handicap is used to work out your strokes on each hole.</p>}
        <label className="field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Luke" autoFocus />
        </label>
        <label className="field">
          Handicap Index
          <input inputMode="decimal" value={index} onChange={(e) => setIndex(e.target.value)} placeholder="e.g. 14.2" />
        </label>
        {/* The iPhone number pad has no + key. */}
        <button className="link small" onClick={() => setIndex(plus ? index.trim().slice(1) : `+${index.trim()}`)}>
          {plus ? 'Not a plus handicap' : 'Better than scratch? Add a +'}
        </button>
        {index.trim().length > 1 && idx == null && <p className="warn small">Enter a handicap from +10 to 54.</p>}
        <div className="field">
          Card
          <div className="seg">
            <button className={gender === 'm' ? 'on' : ''} onClick={() => setGender('m')}>
              Men's
            </button>
            <button className={gender === 'w' ? 'on' : ''} onClick={() => setGender('w')}>
              Women's
            </button>
          </div>
        </div>
        <button
          className="primary block"
          disabled={!valid}
          onClick={() => {
            if (idx == null) return
            const p: Profile = { id: profile?.id ?? newId(), name: name.trim(), handicapIndex: idx, gender }
            saveProfileToAccount(p).catch(() => {})
            onSave(p)
          }}
        >
          Save
        </button>
        {signInOn && profile && (
          <button className="secondary block" onClick={() => signOut()}>
            Sign out
          </button>
        )}
        {signInOn && profile && !confirmDelete && (
          <button className="link muted block" style={{ marginTop: 24 }} onClick={() => setConfirmDelete(true)}>
            Delete my account
          </button>
        )}
        {signInOn && confirmDelete && (
          <div className="card" style={{ marginTop: 24 }}>
            <p style={{ marginTop: 0 }}>
              This deletes your account, sign-in details, coach links and any photos and videos you added for good. Scores you played with other people stay on their
              scorecards.
            </p>
            <button
              className="primary block"
              onClick={() =>
                deleteAccount()
                  .then(() => window.location.replace('/'))
                  .catch(() => setDeleteErr("Couldn't delete your account. Check your signal and try again."))
              }
            >
              Delete my account
            </button>
            <button className="link muted block" onClick={() => setConfirmDelete(false)}>
              Keep my account
            </button>
            {deleteErr && <p className="warn">{deleteErr}</p>}
          </div>
        )}
        <PhotoCredit />
      </main>
    </div>
  )
}
