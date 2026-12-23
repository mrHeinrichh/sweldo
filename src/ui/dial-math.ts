// The feed wheel's geometry and motion, kept free of React so it can be
// tested on its own. Positions are measured in holes: option 3 sits under
// the reading line when the position is 3.

/** Sprocket holes round the wheel. Even, so the greenbar bands alternate all the way round. */
export const HOLES = 24
export const STEP = (Math.PI * 2) / HOLES

/** The turn from one hole to the next. More holes make a larger, flatter wheel, whose choices tilt less. */
export const stepOf = (holes: number) => (Math.PI * 2) / holes

/** The wheel's radius for a label size: `pitch` label-heights from one hole to the next. */
export const dialRadius = (size: number, pitch = 1.5, step = STEP) => (size * pitch) / step

/** Clear space between the wheel's edge and its labels. */
export const labelGap = (size: number) => Math.max(14, size * 0.36)

/**
 * How far a label reaches above or below the reading line when it is turned `turn` away from it: its own
 * height, how far round it is, and its far end, which swings out as it tilts. `width` is in label sizes.
 */
export const labelReach = (size: number, pitch: number, width: number, turn: number, step = STEP) =>
  Math.abs(Math.sin(turn)) * (dialRadius(size, pitch, step) + labelGap(size) + width * size) + size * 0.45

/** The largest label whose neighbours can still be read whole with `room` either side of the reading line. */
export const sizeForWhole = (room: number, pitch: number, width: number, step = STEP) => room / labelReach(1000, pitch, width, step, step) * 1000

/**
 * A wheel that runs on from its first choice, like paydays in order. Nothing comes before the first, so the reading line
 * sits `lead` below the top and what comes next fills the page under it. Room for less than one more is shared.
 */
export function runningOn(height: number, lead: number, largest: number, pitch: number, width: number, step = STEP) {
  const size = Math.min(largest, (height - lead) / (0.45 + labelReach(1000, pitch, width, step, step) / 1000))
  const spareAfter = (next: number) => height - lead - size * 0.45 - labelReach(size, pitch, width, step * next, step)
  let next = 1
  while (next < 4 && spareAfter(next + 1) >= 0) next += 1
  return { size, line: lead + size * 0.45 + Math.max(0, spareAfter(next)) / 2 }
}

/**
 * A wheel of two always has an empty side. The reading line sits high enough that the pair is in the middle of the page
 * when it opens on the first, and low enough that the first can be read whole above the second.
 */
export function pairedOn(height: number, largest: number, pitch: number, width: number, step = STEP) {
  const size = Math.min(largest, height / 2 / (labelReach(1000, pitch, width, step, step) / 1000 + pitch / 2))
  return { size, line: height / 2 - (size * pitch) / 2 }
}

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

/**
 * The option under a tap, or null for bare wheel, from how far `across` and `down` the tap is from the wheel's hub.
 * Labels run out from the hub like spokes, so a long one is picked from either end of it.
 */
export function indexAtTap(across: number, down: number, position: number, count: number, step = STEP) {
  const index = Math.round(position + Math.atan2(down, across) / step)
  return across <= 0 || index < 0 || index >= count ? null : index
}

/** The option whose label is the digits just typed ("2", then "24"). */
export function indexTyped(digits: string, labels: string[]) {
  const index = labels.indexOf(String(Number(digits)))
  return index === -1 ? null : index
}
