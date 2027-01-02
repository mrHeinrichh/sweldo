import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { useReducedMotion, useWide } from './hooks'
import { Sheet } from './Sheet'
import './menu.css'

export type MenuItem = {
  /** A verb and what it acts on: "Copy address". */
  label: string
  onSelect?: () => void
  /** Leaves the app instead, and is marked as doing so. */
  href?: string
  /** For what browsers only allow inside the tap itself, like copying. */
  atOnce?: boolean
  /** A switch instead, and whether it's on. It flips right there, and the menu stays to flip it back. */
  on?: boolean
}

/** Long enough to see the hole punch, too short to wait for. */
const BEAT = 150
const LEAVING = 130

/**
 * A button with a few things to do behind it. Drops from the button on wide
 * screens and comes up beside the thumb on phones.
 */
export function Menu({ label, className = '', heading, items, children }: {
  label: string; className?: string; heading?: ReactNode; items: MenuItem[]; children: ReactNode
}) {
  const wide = useWide()
  const reduced = useReducedMotion()
  const [state, setState] = useState<'closed' | 'open' | 'leaving'>('closed')
  const open = state === 'open'
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const close = () => {
    window.clearTimeout(timer.current)
    setState('leaving')
    timer.current = window.setTimeout(() => setState('closed'), LEAVING)
  }
  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close })

  // On phones the sheet listens for these itself.
  useEffect(() => {
    if (!open || !wide) return
    const outside = (event: globalThis.PointerEvent) => { if (!root.current?.contains(event.target as Node)) closeRef.current() }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Tab') closeRef.current()
      if (event.key === 'Escape') { closeRef.current(); button.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', onKey) }
  }, [open, wide])

  /** The choice is seen to land, then the menu goes and the thing happens. */
  const choose = (item: MenuItem) => {
    if (item.on !== undefined) { item.onSelect?.(); return }
    window.clearTimeout(timer.current)
    if (item.atOnce) item.onSelect?.()
    const act = () => { close(); button.current?.focus(); if (!item.atOnce) item.onSelect?.() }
    if (reduced) act()
    else timer.current = window.setTimeout(act, BEAT)
  }

  const content = (
    <>
      {heading && <div className="menu-heading">{heading}</div>}
      <MenuList label={label} items={items} onChoose={choose} />
    </>
  )
  return (
    <div className="menu" ref={root}>
      <button
        ref={button}
        type="button"
        className={`menu-button ${className}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={() => (open ? close() : (window.clearTimeout(timer.current), setState('open')))}
      >
        {children}
        <ChevronDown size={18} className="menu-chevron" />
      </button>
      {wide
        ? state !== 'closed' && <div className={`menu-panel ${open ? '' : 'is-leaving'}`}>{content}</div>
        : <Sheet open={open} onClose={close} label={label}><div className="menu-sheet">{content}</div></Sheet>}
    </div>
  )
}

/**
 * The wheel's feed strip laid flat, one hole to a choice. One choice is always
 * in front: its hole is punched and the others wait at half strength, so what a
 * tap will do is seen before it is done. Follows the pointer, a sliding finger
 * or the arrow keys.
 */
export function MenuList({ label, items, onChoose }: { label: string; items: MenuItem[]; onChoose: (item: MenuItem) => void }) {
  const [front, setFront] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  /** Where a press began, until it ends. */
  const pressed = useRef<number | null>(null)

  const bring = (index: number) => list.current?.querySelectorAll<HTMLElement>('.menu-item')[index]?.focus({ preventScroll: true })
  // After the sheet has taken focus for itself.
  useEffect(() => {
    const timer = window.setTimeout(() => bring(0), 30)
    return () => window.clearTimeout(timer)
  }, [])

  const onKeyDown = (event: KeyboardEvent) => {
    const last = items.length - 1
    const moves: Record<string, number> = { ArrowDown: front === last ? 0 : front + 1, ArrowUp: front === 0 ? last : front - 1, Home: 0, End: last }
    if (!(event.key in moves)) return
    event.preventDefault()
    bring(moves[event.key])
  }

  /** Only a pointer that moves counts; a menu opening or closing under a resting one changes nothing. */
  const point = (index: number, event: PointerEvent<HTMLElement>) => {
    if (chosen === null && index !== front) event.currentTarget.focus({ preventScroll: true })
  }

  const press = (index: number, event: PointerEvent<HTMLElement>) => {
    point(index, event)
    pressed.current = index
    // A touch is held by whatever it landed on; letting go lets the finger slide to another row.
    const held = event.target as Element
    if (held.hasPointerCapture(event.pointerId)) held.releasePointerCapture(event.pointerId)
    const lift = () => {
      pressed.current = null
      window.removeEventListener('pointerup', lift)
      window.removeEventListener('pointercancel', lift)
    }
    window.addEventListener('pointerup', lift)
    window.addEventListener('pointercancel', lift)
  }

  return (
    <div
      ref={list}
      className={`menu-list ${chosen === null ? '' : 'is-chosen'}`}
      role="menu"
      aria-label={label}
      style={{ ['--front' as string]: front, ['--rows' as string]: items.length } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      <span className="menu-strip" aria-hidden><span className="menu-punch" /></span>
      {items.map((item, index) => {
        const row = {
          role: item.on === undefined ? 'menuitem' : 'menuitemcheckbox',
          'aria-checked': item.on,
          tabIndex: index === front ? 0 : -1,
          className: `menu-item ${index === front ? 'is-front' : ''}`,
          onFocus: () => { if (chosen === null) setFront(index) },
          onPointerMove: (event: PointerEvent<HTMLElement>) => point(index, event),
          onPointerDown: (event: PointerEvent<HTMLElement>) => press(index, event),
          // A press that started on another row makes no click here, so make one.
          onPointerUp: (event: PointerEvent<HTMLElement>) => { if (pressed.current !== null && pressed.current !== index) event.currentTarget.click() },
          onClick: () => {
            if (chosen !== null) return
            setFront(index)
            if (item.on === undefined) setChosen(index)
            onChoose(item)
          },
        }
        return item.href
          ? <a key={item.label} {...row} href={item.href} target="_blank" rel="noreferrer"><span>{item.label}</span><ArrowUpRight size={20} aria-hidden /></a>
          : (
            <button key={item.label} {...row} type="button">
              <span>{item.label}</span>
              {item.on !== undefined && <span className={`menu-switch ${item.on ? 'is-on' : ''}`} aria-hidden><i />{item.on ? 'On' : 'Off'}</span>}
            </button>
          )
      })}
    </div>
  )
}
