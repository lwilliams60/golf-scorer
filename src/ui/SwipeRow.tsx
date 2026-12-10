import { useRef, useState, type ReactNode } from 'react'

const WIDTH = 84

/**
 * A row that slides left to show a red trash button behind it, like a phone's mail app.
 * Tapping the row while it is open closes it instead of opening the row.
 */
export function SwipeRow({
  open,
  onOpenChange,
  onOpen,
  onDelete,
  label,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpen: () => void
  onDelete: () => void
  label: string
  children: ReactNode
}) {
  const [drag, setDrag] = useState<number | null>(null)
  const start = useRef<{ x: number; y: number; base: number; swiping: boolean | null } | null>(null)
  const moved = useRef(false)
  const x = drag ?? (open ? -WIDTH : 0)

  return (
    <div className="swipe">
      <button className="swipe-del" aria-label={`Delete ${label}`} tabIndex={open ? 0 : -1} onClick={onDelete}>
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </svg>
        <span>Delete</span>
      </button>
      <button
        className="rrow swipe-front"
        style={{ transform: `translateX(${x}px)`, transition: drag === null ? 'transform .2s ease' : 'none' }}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY, base: open ? -WIDTH : 0, swiping: null }
          moved.current = false
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s) return
          const dx = e.clientX - s.x
          const dy = e.clientY - s.y
          if (s.swiping === null && Math.hypot(dx, dy) > 8) {
            s.swiping = Math.abs(dx) > Math.abs(dy)
            if (s.swiping) e.currentTarget.setPointerCapture(e.pointerId)
          }
          if (!s.swiping) return
          moved.current = true
          setDrag(Math.max(-WIDTH - 20, Math.min(0, s.base + dx)))
        }}
        onPointerUp={() => {
          if (start.current?.swiping && drag !== null) onOpenChange(drag < -WIDTH / 2)
          start.current = null
          setDrag(null)
        }}
        onPointerCancel={() => {
          start.current = null
          setDrag(null)
        }}
        onClick={() => {
          if (moved.current) return
          if (open) onOpenChange(false)
          else onOpen()
        }}
      >
        {children}
      </button>
    </div>
  )
}
