/**
 * Every new version of Sweldo replaces the files of the one before. A page that was open since then still asks for the
 * old ones, and slow internet can lose one too. This is what to do about a file that doesn't come.
 */
const KEY = 'sweldo-opened-again'
const ONCE_IN = 60_000
const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** Whether Sweldo can be reached at all. Opening the page again without that would leave the browser's own error page. */
export async function siteAnswers() {
  try { return (await fetch(window.location.pathname, { cache: 'no-store' })).ok } catch { return false }
}

/** Opens the site again, which has the new files. Once a minute at most, so it can't go round in circles, and only when the site answers. */
export async function openAgain({ storage = () => window.sessionStorage, answers = siteAnswers, reload = () => window.location.reload(), now = Date.now }: {
  storage?: () => Pick<Storage, 'getItem' | 'setItem'>
  answers?: () => Promise<boolean>
  reload?: () => void
  now?: () => number
} = {}) {
  try {
    if (now() - Number(storage().getItem(KEY) ?? 0) < ONCE_IN) return false
    if (!await answers()) return false
    storage().setItem(KEY, String(now()))
  } catch { return false } // Without storage, nothing would stop the circle.
  reload()
  return true
}

/** A page's own file: asked for twice, and then the site is opened again. */
export async function fetched<T>(load: () => Promise<T>, { wait = 1200, again = openAgain }: { wait?: number; again?: () => Promise<boolean> } = {}): Promise<T> {
  try { return await load() } catch { await pause(wait) }
  try { return await load() } catch (error) {
    if (await again()) return new Promise<never>(() => {}) // This page is on its way out.
    throw error
  }
}

/** A part of a page, where opening the site again would lose what was typed. Asked for twice, then said in plain words. */
export async function needed<T>(load: () => Promise<T>, wait?: number): Promise<T> {
  try { return await fetched(load, { wait, again: async () => false }) } catch {
    throw new Error('Part of Sweldo didn’t load. Check your internet and try again, or open this page again.')
  }
}
