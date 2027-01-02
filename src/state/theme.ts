import { useSyncExternalStore } from 'react'

/** Dark mode, switched on and off in the wallet menu and kept in this browser. index.html reads it too, before anything is drawn. */
export const DARK_KEY = 'sweldo-dark-v1'

const listeners = new Set<() => void>()
const isDark = () => document.documentElement.dataset.theme === 'dark'

function paint(dark: boolean) {
  const root = document.documentElement
  // The whole page turns at once: nothing on it fades at its own pace meanwhile.
  root.classList.add('is-turning')
  if (dark) root.dataset.theme = 'dark'
  else delete root.dataset.theme
  // The browser's own bar round the page on phones.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim())
  window.setTimeout(() => root.classList.remove('is-turning'), 60)
  listeners.forEach((listener) => listener())
}

export function setDarkMode(dark: boolean) {
  // Without storage it still turns, until the page is closed.
  try { if (dark) localStorage.setItem(DARK_KEY, 'on'); else localStorage.removeItem(DARK_KEY) } catch { /* Private window. */ }
  paint(dark)
}

// Sweldo open in another tab turns along. A cleared browser sends no key.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === DARK_KEY || event.key === null) paint(event.key !== null && event.newValue === 'on')
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useDarkMode = () => useSyncExternalStore(subscribe, isDark, () => false)
