// Formatting shared by every screen; mirrors sweldo_flutter/lib/core/utils.

export function shortKey(value: string, edge = 5) {
  if (value.length <= edge * 2 + 1) return value
  return `${value.slice(0, edge)}…${value.slice(-edge)}`
}
/** A wallet named inside a sentence. It stays on one line. */
export const shortKeyInWords = (address: string) => shortKey(address, 4).replace('…', '…\u2060')

const dateTimeFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const clockFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const shortDateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })

/** "Oct 26, 2026 at 11:35 PM" */
export function formatDateTime(value: Date) {
  return `${dateTimeFormat.format(value)} at ${clockFormat.format(value)}`
}
/** "Thu, Dec 24" */
export const formatDay = (value: Date) => dayFormat.format(value)
/** "Thu, Dec 24 at 9:00 AM" */
export const formatDayTime = (value: Date) => `${dayFormat.format(value)} at ${clockFormat.format(value)}`
export const formatClock = (value: Date) => clockFormat.format(value)
export const formatShortDate = (value: Date) => shortDateFormat.format(value)
export const formatTime = (value: Date) => timeFormat.format(value)

/** An amount and its currency, or a few words that belong together, never split over two lines. */
export const unbroken = (text: string) => text.replaceAll(' ', '\u00a0')

/** Countdown label: "3d 4h", "2h 15m", "4m 07s". */
export function countdownLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m ${String(secs).padStart(2, '0')}s`
}

export function plural(count: number, singular: string, pluralForm?: string) {
  return count === 1 ? singular : (pluralForm ?? `${singular}s`)
}

/** What a run of paydays is called on the wheel: by date, or by time when several share a day. */
export function paydayLabels(days: (Date | null)[]) {
  const shared = days.some((day, i) => i > 0 && !!day && days[i - 1]?.toDateString() === day.toDateString())
  return days.map((day) => (!day ? 'Any time' : shared ? formatClock(day) : formatShortDate(day)))
}
