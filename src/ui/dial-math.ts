// The feed wheel's geometry and motion, kept free of React so it can be
// tested on its own. Positions are measured in holes: option 3 sits under
// the reading line when the position is 3.

/** Sprocket holes round the wheel. Even, so the greenbar bands alternate all the way round. */
export const HOLES = 24
export const STEP = (Math.PI * 2) / HOLES

/** The wheel's radius for a label size: `pitch` label-heights from one hole to the next. */
export const dialRadius = (size: number, pitch = 1.5) => (size * pitch) / STEP

/** How far the wheel leans back before it rolls, and runs past the hole before it drops in. */
const LEAN = 0.16
const PAST = 0.07
const WIND_UP = 0.24

/** A flick keeps the wheel turning for about this long. */
const COAST_SECONDS = 0.2
const MAX_COAST = 14

export const clampIndex = (value: number, count: number) => Math.max(0, Math.min(Math.max(0, count - 1), value))

/**
 * Holes travelled at time `t` (0 to 1) of a roll of `distance` holes. The wheel
 * leans back first, so the move is expected before it happens, then rolls
 * forward and settles onto the hole. The lean is the same size however far it goes.
 */
export function roll(t: number, distance: number) {
  if (distance === 0 || t <= 0) return 0
  if (t >= 1) return distance
  const way = Math.sign(distance)
  if (t < WIND_UP) return -way * LEAN * Math.sin(((t / WIND_UP) * Math.PI) / 2)
  const u = (t - WIND_UP) / (1 - WIND_UP)
  return way * (-LEAN + (Math.abs(distance) + LEAN) * easeOut(u) + settle(u))
}

/** Holes still to go at time `t` as the wheel spins in from `distance` holes away. */
export function arrive(t: number, distance: number) {
  if (t >= 1) return 0
  if (t <= 0) return distance
  return distance * (1 - easeOut(t)) - Math.sign(distance) * settle(t)
}

const easeOut = (t: number) => 1 - (1 - t) ** 3
const settle = (t: number) => (t > 0.55 ? PAST * Math.sin((Math.PI * (t - 0.55)) / 0.45) : 0)

/** Longer rolls take longer, but never keep anyone waiting. */
export const rollDuration = (distance: number) => Math.min(980, 420 + 45 * Math.abs(distance))

/** Where a released wheel stops: it coasts with the flick, then drops onto a hole. */
export function restingIndex(position: number, velocity: number, count: number) {
  const coast = Math.max(-MAX_COAST, Math.min(MAX_COAST, velocity * COAST_SECONDS))
  return clampIndex(Math.round(position + coast), count)
}

/** Past either end the wheel resists instead of stopping dead. */
export function resist(position: number, count: number) {
  const end = Math.max(0, count - 1)
  const give = (over: number) => 0.9 * (1 - Math.exp(-over / 2.2))
  if (position < 0) return -give(-position)
  if (position > end) return end + give(position - end)
  return position
}

/** How strongly a label shows, by how many holes it sits from the reading line. */
export function presence(distance: number) {
  const stops = [1, 0.5, 0.2, 0.06, 0]
  const d = Math.abs(distance)
  const i = Math.floor(d)
  if (i >= stops.length - 1) return 0
  return stops[i] + (stops[i + 1] - stops[i]) * (d - i)
}

/** The option under a tap `offset` pixels below the reading line, or null for bare wheel. */
export function indexAtOffset(offset: number, radius: number, position: number, count: number) {
  if (radius <= 0 || Math.abs(offset) > radius) return null
  const index = Math.round(position + Math.asin(offset / radius) / STEP)
  return index < 0 || index >= count ? null : index
}

/** The option whose label is the digits just typed ("2", then "24"). */
export function indexTyped(digits: string, labels: string[]) {
  const index = labels.indexOf(String(Number(digits)))
  return index === -1 ? null : index
}
