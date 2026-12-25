import type { ReactNode } from 'react'
import './picture.css'

/**
 * Small moving signs, one to a question or a choice. Each does the very thing it stands for: the lock closes, the
 * address fills in after its G, the switch goes over to Test. They are drawn finished, so with reduced motion, or once
 * they have played, what's left is a plain picture of the result.
 */

const Note = ({ x, y }: { x: number; y: number }) => (
  <>
    <rect x={x} y={y} width="36" height="23" rx="4" className="sh f-mint" />
    <circle cx={x + 18} cy={y + 11.5} r="4.5" className="sh f-white" />
  </>
)
const WalletBody = () => (
  <>
    <path className="sh f-lilac" d="M9 29a7 7 0 0 1 7-7h40a7 7 0 0 1 7 7v27a7 7 0 0 1-7 7H16a7 7 0 0 1-7-7z" />
    <path className="sh f-violet" d="M47 36h19v14H47a7 7 0 0 1 0-14z" />
    <circle cx="48.5" cy="43" r="2.4" className="f-white" />
  </>
)
const Phone = () => (
  <>
    <rect x="19" y="4" width="34" height="64" rx="9" className="sh f-white" />
    <path d="M33 10.5h6" className="ln" />
  </>
)
const Good = ({ x, y }: { x: number; y: number }) => (
  <g className="m-pop is-last">
    <circle cx={x} cy={y} r="10.5" className="sh f-green" />
    <path d={`M${x - 4.6} ${y + 0.2}l3.3 3.3 6-6.6`} className="ln s-white" />
  </g>
)
const Calendar = ({ children }: { children: ReactNode }) => (
  <>
    <rect x="8" y="12" width="56" height="52" rx="8" className="sh f-white" />
    <path d="M8 27v-7a8 8 0 0 1 8-8h40a8 8 0 0 1 8 8v7z" className="sh f-lilac" />
    <path d="M22 7v10M50 7v10" className="ln" />
    {[0, 1, 2].map((column) => [0, 1].map((row) => <rect key={`${column}${row}`} x={17 + column * 14} y={34 + row * 13} width="10" height="9" rx="2.5" className="f-green-pale" />))}
    {children}
  </>
)
const HAND = 'M10 9.5V4a2 2 0 0 0-4 0v11.2l-1.76-1.8a2 2 0 0 0-2.83 2.82l3.6 3.6C6.5 21.14 8.2 22 11 22h3a8 8 0 0 0 8-8v-3a2 2 0 0 0-4 0v-1a2 2 0 0 0-4 0V9a2 2 0 0 0-4 0z'

const PICTURES = {
  /** Connecting a wallet. */
  wallet: <><g className="m-peek"><Note x={17} y={9} /></g><WalletBody /></>,
  /** Money arriving in it. */
  money: <><g className="m-fall"><Note x={13} y={8} /></g><WalletBody /><Good x={57} y={17} /></>,
  /** An app on a phone that asks something. */
  phone: <><Phone /><rect x="25" y="17" width="22" height="13" rx="4" className="f-lilac m-drop" /><path d="M29.5 40.5l4.5 4.5 8.5-9.5" className="ln s-green m-draw" /><rect x="26" y="53" width="20" height="8" rx="4" className="f-violet m-press" /></>,
  /** Something added to a browser. */
  browser: <><rect x="5" y="11" width="62" height="50" rx="8" className="sh f-white" /><path d="M5 24.5h62" className="ln" /><circle cx="13.5" cy="18" r="1.9" className="f-ink" /><circle cx="20.5" cy="18" r="1.9" className="f-ink" /><path d="M23 36.5h7a4.1 4.1 0 1 1 7 0h7v5.5a4.1 4.1 0 1 1 0 7V54.5H23z" className="sh f-lilac m-drop" /></>,
  /** A wallet on a website. */
  globe: <><circle cx="36" cy="36" r="28" className="sh f-mint" /><path d="M8 36h56M12.5 21.5h47M12.5 50.5h47" className="ln" /><ellipse cx="36" cy="36" rx="12" ry="28" className="ln m-turn" /></>,
  /** An app that isn't there yet. */
  download: <><Phone /><g className="m-drop"><path d="M36 20v23M26.5 34.5L36 44l9.5-9.5" className="ln s-violet is-bold" /></g><path d="M28 56h16" className="ln" /></>,
  /** From the network with real money to the one for tests. */
  switch: <><rect x="4" y="18" width="64" height="36" rx="18" className="sh f-green-light m-track" /><g className="m-over"><circle cx="50" cy="36" r="12.5" className="sh f-white" /><path d="M44.5 36.2l4 4 7-8" className="ln s-green m-tick" /></g></>,
  warning: <g className="m-nudge"><path d="M31.2 11.2a5.6 5.6 0 0 1 9.6 0l23.7 41a5.6 5.6 0 0 1-4.8 8.3H12.3a5.6 5.6 0 0 1-4.8-8.3z" className="sh f-sun" /><path d="M36 25.5v15" className="ln is-bold" /><circle cx="36" cy="50" r="3.2" className="f-ink" /></g>,
  stop: <g className="m-shake"><path d="M25.5 7h21L65 25.5v21L46.5 65h-21L7 46.5v-21z" className="sh f-red" /><path d="M36 20.5V39" className="ln s-white is-bold" /><circle cx="36" cy="50" r="3.4" className="f-white" /></g>,
  done: <g className="m-pop"><circle cx="36" cy="36" r="28" className="sh f-green" /><path d="M23 37l9 9 18-20" className="ln s-white is-bold m-draw" /></g>,
  /** A name, on a badge. */
  person: <><rect x="10" y="12" width="52" height="54" rx="8" className="sh f-white" /><path d="M29 5h14v12H29z" className="sh f-sun" /><circle cx="36" cy="31.5" r="7" className="sh f-lilac" /><path d="M23.5 50c0-6.2 5.6-9.5 12.5-9.5S48.5 43.8 48.5 50z" className="sh f-lilac" /><path d="M22 58.5h28" className="ln s-violet m-draw" /></>,
  /** A wallet address: a G, and what comes after it. */
  address: <><rect x="4" y="14" width="62" height="44" rx="8" className="sh f-white" /><path d="M29.5 28.7a10 10 0 1 0 1.7 8.3h-7.7" className="ln s-violet is-bold" /><path d="M41 29.5h15" className="ln m-draw" /><path d="M41 37.5h15" className="ln m-draw is-second" /><Good x={59} y={53} /></>,
  /** Pay. */
  pay: <><rect x="14" y="13" width="50" height="31" rx="5" className="sh f-green-pale" /><g className="m-deal"><rect x="6" y="25" width="54" height="34" rx="5" className="sh f-mint" /><circle cx="33" cy="42" r="8" className="sh f-white" /><path d="M14.5 33v0M51.5 51v0" className="ln" /></g></>,
  /** One more person. */
  people: <><circle cx="47" cy="24" r="8" className="sh f-green-pale" /><path d="M36 56c0-9 4-14.5 11-14.5S60 47 60 56z" className="sh f-green-pale" /><circle cx="26" cy="22" r="10" className="sh f-lilac" /><path d="M8 60c0-12 7-18.5 18-18.5S44 48 44 60z" className="sh f-lilac" /><g className="m-pop is-last"><circle cx="57" cy="52" r="10.5" className="sh f-violet" /><path d="M57 47v10M52 52h10" className="ln s-white" /></g></>,
  /** How often: the mark goes from day to day. */
  often: <Calendar><rect x="45" y="34" width="10" height="9" rx="2.5" className="f-violet m-hop" /></Calendar>,
  /** How many: one hole after another. */
  many: <><rect x="11" y="4" width="50" height="64" rx="7" className="sh f-white" />{[17.5, 36, 54.5].map((y, index) => <g key={y}><circle cx="24" cy={y} r="5" className="ln" /><circle cx="24" cy={y} r="5" className={`f-violet m-pop ${['', 'is-second', 'is-last'][index]}`} /><path d={`M37 ${y}h14`} className="ln" /></g>)}</>,
  /** The first one: a ring round one day. */
  first: <Calendar><rect x="31" y="34" width="10" height="9" rx="2.5" className="f-violet" /><ellipse cx="36" cy="38.5" rx="11.5" ry="10.5" className="ln s-red is-bold m-draw" /></Calendar>,
  lock: <><path d="M22 36V24a14 14 0 0 1 28 0v12" className="ln is-bold m-close" /><g className="m-bump"><rect x="11" y="32" width="50" height="35" rx="8" className="sh f-lilac" /><circle cx="36" cy="46.5" r="4" className="f-ink" /><path d="M36 48v7.5" className="ln" /></g></>,
  /** Saying how it went. */
  talk: <><path d="M15 9h42a9 9 0 0 1 9 9v25a9 9 0 0 1-9 9H36L22 64.5V52h-7a9 9 0 0 1-9-9V18a9 9 0 0 1 9-9z" className="sh f-lilac" />{[23.5, 36, 48.5].map((x, index) => <circle key={x} cx={x} cy="30.5" r="4" className={`f-ink m-bounce ${['', 'is-second', 'is-last'][index]}`} />)}</>,
  /** Something that wasn't clear. */
  ask: <><path d="M15 6h42a9 9 0 0 1 9 9v31a9 9 0 0 1-9 9H36L22 67V55h-7a9 9 0 0 1-9-9V15a9 9 0 0 1 9-9z" className="sh f-lilac" /><g className="m-nudge"><path d="M28.5 24.5a7.7 7.7 0 1 1 11.6 6.6c-2.7 1.6-3.8 2.8-3.8 5.6" className="ln is-bold" /><circle cx="36.2" cy="44.6" r="2.7" className="f-ink" /></g></>,
  /** From hard to easy. */
  rate: <><path d="M6 53a30 30 0 0 1 15-26l7.5 13A15 15 0 0 0 21 53z" className="sh f-red" /><path d="M21 27a30 30 0 0 1 30 0l-7.5 13a15 15 0 0 0-15 0z" className="sh f-sun" /><path d="M51 27a30 30 0 0 1 15 26H51a15 15 0 0 0-7.5-13z" className="sh f-green-light" /><g className="m-swing"><path d="M36 53l17-10" className="ln is-bold" /></g><circle cx="36" cy="53" r="5" className="f-ink" /></>,
  /** On its way to somebody. */
  send: <g className="m-fly"><path d="M7 33.5L64 9 51 62 34.5 47z" className="sh f-lilac" /><path d="M64 9L34.5 47 26 41.5z" className="sh f-violet" /><path d="M26 41.5L64 9 34.5 47l-7 12z" className="sh f-white" /></g>,
  /** Proof that it happened. */
  receipt: <><path d="M13 5h42v60l-7-5-7 5-7-5-7 5-7-5-7 5z" className="sh f-white" /><path d="M23 19h22" className="ln m-draw" /><path d="M23 30h22" className="ln m-draw is-second" /><path d="M23 41h11" className="ln m-draw is-last" /><Good x={53} y={45} /></>,
  /** A finger on a button, for what has to be tapped somewhere else. */
  tap: <><g className="m-press"><rect x="4" y="13" width="64" height="28" rx="14" className="sh f-violet" /><path d="M20 27h32" className="ln s-white" /></g><g className="m-poke"><path d={HAND} transform="translate(31 28) scale(1.7)" className="hand" /></g></>,
  scan: <><path d="M8 22v-7a7 7 0 0 1 7-7h7M50 8h7a7 7 0 0 1 7 7v7M64 50v7a7 7 0 0 1-7 7h-7M22 64h-7a7 7 0 0 1-7-7v-7" className="ln is-bold" /><path d="M20 20h12v12H20zM40 20h12v12H40zM20 40h12v12H20z" className="sh f-lilac" /><path d="M41.5 41.5h4M50.5 45v6M41.5 50.5h4" className="ln" /><path d="M10 36h52" className="ln s-red m-scan" /></>,
} satisfies Record<string, ReactNode>

export type PictureName = keyof typeof PICTURES

/** `plays` is how many times it moves before it rests. Left out, it goes on, with a rest after every turn. */
export function Picture({ name, size = 72, plays, className = '' }: { name: PictureName; size?: number; plays?: number; className?: string }) {
  return (
    <svg
      className={`pic pic-${name} ${className}`}
      viewBox="0 0 72 72" width={size} height={size} aria-hidden focusable="false"
      style={plays ? { ['--plays' as string]: plays } : undefined}
    >
      {PICTURES[name]}
    </svg>
  )
}

/** An answer you can see: a moving picture of it and a few big words. Tapping it goes on at once. */
export function PictureChoice({ picture, label, note, disabled, onClick }: { picture: PictureName; label: string; note?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="picture-choice sw-interactive" disabled={disabled} onClick={onClick}>
      <Picture name={picture} size={68} />
      <span><b>{label}</b>{note && <span>{note}</span>}</span>
    </button>
  )
}
