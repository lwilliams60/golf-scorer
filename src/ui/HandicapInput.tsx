/**
 * A box for a Handicap Index. The iPhone number pad has no + key, so a button in the box marks a plus handicap.
 * `value` is what golfers write, such as "14.2" or "+2.1". Put it inside a label.
 */
export function HandicapInput({ value, onChange, placeholder = '14.2' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const plus = isPlus(value)
  const digits = value.trim().replace(/^[+-]/, '')
  return (
    <span className={`hcpin ${plus ? 'on' : ''}`}>
      {/* First, so that tapping the label opens the keypad. */}
      <input
        inputMode="decimal"
        value={digits}
        placeholder={plus ? '2.1' : placeholder}
        onChange={(e) => {
          const typed = e.target.value
          onChange((isPlus(typed) || plus ? '+' : '') + typed.replace(/^[+-]/, ''))
        }}
        // Deleting back past the first number takes the + away too.
        onKeyDown={(e) => e.key === 'Backspace' && !digits && onChange('')}
      />
      <button
        type="button"
        aria-pressed={plus}
        aria-label="Plus handicap, better than scratch"
        // Keeps the keypad open.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => onChange(plus ? digits : `+${digits}`)}
      >
        +
      </button>
    </span>
  )
}

/** Written with a sign in front, as golfers better than scratch do. */
const isPlus = (s: string) => /^[+-]/.test(s.trim())
