import { amountString, amountUnits } from '../lib/claim-convert.ts'

// Exact Stellar amount arithmetic in stroops, as in the Flutter `Amount`.

export { amountString, amountUnits }

/** Like `amountUnits` but returns null; accepts whitespace and thousands separators. */
export function tryUnits(value: string): bigint | null {
  const cleaned = value.trim().replace(/,/g, '')
  if (!cleaned) return null
  try {
    return amountUnits(cleaned.startsWith('.') ? `0${cleaned}` : cleaned)
  } catch {
    return null
  }
}

/** Splits a total evenly across payouts, rounding down to the stroop. */
export function perPayout(total: string, payouts: number) {
  const units = tryUnits(total)
  if (units === null || payouts < 1) return '0'
  return amountString(units / BigInt(payouts))
}

const display = new Intl.NumberFormat('en-US', { maximumFractionDigits: 7 })

/** Human display with grouping and up to 7 decimals. */
export function formatAmount(value: string | number | null | undefined) {
  const number = typeof value === 'number' ? value : Number(String(value ?? '0').replace(/,/g, ''))
  return display.format(Number.isFinite(number) ? number : 0)
}

export const formatUnits = (units: bigint) => formatAmount(amountString(units))

const cents = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })

/**
 * Money as people read it: two decimals, or three figures of anything under 1. A total that doesn't
 * divide evenly into its paydays leaves seven, and those belong on the receipt, not on every line.
 */
export function formatMoney(value: string | number | bigint) {
  const number = Number(typeof value === 'bigint' ? amountString(value) : String(value).replace(/,/g, '')) || 0
  return (Math.abs(number) < 1 ? small : cents).format(number)
}

/** The same, saying so when it's rounded: "about 222.22". */
export function aboutMoney(value: string | number | bigint) {
  const said = formatMoney(value)
  const number = Number(typeof value === 'bigint' ? amountString(value) : String(value).replace(/,/g, '')) || 0
  return Math.abs(Number(said.replace(/,/g, '')) - number) > 1e-9 ? `about ${said}` : said
}

/** Whole numbers from 10 up, two decimals below. Rounded so that a shortage never looks smaller, or what's left larger, than it is. */
export function roughUnits(units: bigint, toward: 'more' | 'less') {
  const step = units >= 100_000_000n ? 10_000_000n : 100_000n
  return formatUnits((units + (toward === 'more' ? step - 1n : 0n)) / step * step)
}
