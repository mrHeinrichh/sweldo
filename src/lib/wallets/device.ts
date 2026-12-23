// Which device this page is open on. A phone can say it's a computer: Chrome's
// "Desktop site" does, and so do iPads. Their owners were told to scan a code off
// the screen in their own hand, so a screen that's used by hand counts as well.

/** By hand first, unlike a laptop that also has a touchscreen. An iPad with a keyboard still has `standalone`, which no Mac does. */
const byHand = () => navigator.maxTouchPoints > 0 && ('standalone' in navigator || window.matchMedia('(pointer: coarse)').matches)

export const isAndroid = () => /Android/i.test(navigator.userAgent) || (/X11; Linux/.test(navigator.userAgent) && byHand())
export const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && byHand())

/** A phone or a tablet: an app like Varial can be opened right here. */
export const isMobileBrowser = () => isAndroid() || isIOS()

/** Varial is most likely on this very phone. Whoever holds a tablet may well have it on their phone instead. */
export const isPhone = () => isMobileBrowser() && Math.min(window.screen.width, window.screen.height) < 600
