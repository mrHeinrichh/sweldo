import { useRef, type KeyboardEvent } from 'react'
import './segmented.css'

/** Two or three views of one thing, one at a time. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: {
  label: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; disabled?: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const at = options.findIndex((option) => option.value === value)
  const onKeyDown = (event: KeyboardEvent) => {
    const move = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!move) return
    event.preventDefault()
    const next = (at + move + options.length) % options.length
    onChange(options[next].value)
    root.current?.querySelectorAll('button')[next]?.focus()
  }
  return (
    <div ref={root} className="segmented" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
