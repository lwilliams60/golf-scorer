import type { ReactNode } from 'react'
import { go } from '../nav'

type TabId = 'home' | 'rounds' | 'practice' | 'stats'

const TABS: { id: TabId; label: string; to: string; icon: ReactNode }[] = [
  {
    id: 'home',
    label: 'Home',
    to: '',
    icon: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  },
  {
    id: 'rounds',
    label: 'Rounds',
    to: 'rounds',
    icon: (
      <>
        <path d="M6 21V3" />
        <path d="M6 4h11l-3 4 3 4H6" />
      </>
    ),
  },
  {
    id: 'practice',
    label: 'Practice',
    to: 'practice',
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="12" cy="12" r="0.6" />
      </>
    ),
  },
  {
    id: 'stats',
    label: 'Stats',
    to: 'stats',
    icon: <path d="M5 20V10M12 20V4M19 20v-7" />,
  },
]

/** The bottom bar that moves between the four main screens. */
export function TabBar({ on }: { on: TabId }) {
  return (
    <nav className="tabbar" aria-label="Main">
      <div>
        {TABS.map((t) => (
          <button key={t.id} className={on === t.id ? 'on' : ''} aria-current={on === t.id ? 'page' : undefined} onClick={() => on !== t.id && go(t.to)}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {t.icon}
            </svg>
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  )
}
