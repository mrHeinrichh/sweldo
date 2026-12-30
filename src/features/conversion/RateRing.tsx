import { QUOTE_LIFETIME_MS } from '../../lib/claim-convert'

const RADIUS = 6.8, ROUND = 2 * Math.PI * RADIUS

/** How long a rate still holds, as a ring that empties. */
export function RateRing({ seconds }: { seconds: number }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden className="quote-ring">
      <circle cx={8} cy={8} r={RADIUS} />
      <circle cx={8} cy={8} r={RADIUS} strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - seconds * 1000 / QUOTE_LIFETIME_MS)} transform="rotate(-90 8 8)" />
    </svg>
  )
}
