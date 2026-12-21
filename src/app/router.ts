import { useSyncExternalStore } from 'react'
import { House, UsersRound, Wallet, type LucideIcon } from 'lucide-react'
import { PAYROLL_PATH } from '../features/payroll/steps'
import { isFeedbackFlow, isReplayPath } from '../features/sharing/steps'

// Hash routes, the same URLs as the Flutter web build: /#/, /#/employer, /#/pay, /#/story.
// /#/activity and /#/feedback are web only.

export type AppRoute = { path: string; label: string; icon: LucideIcon }

export const ROUTES: AppRoute[] = [
  { path: '/', label: 'Overview', icon: House },
  { path: '/employer', label: 'Pay your team', icon: UsersRound },
  { path: '/pay', label: 'My pay', icon: Wallet },
]

export const STORY_PATH = '/story'
export const ACTIVITY_PATH = '/activity'
const KNOWN = new Set([...ROUTES.map((route) => route.path), STORY_PATH, ACTIVITY_PATH])

/** The payroll questions: full screen on phones, one address per question. */
export const isPayrollFlow = (path: string) => path === PAYROLL_PATH || path.startsWith(`${PAYROLL_PATH}/`)

function readPath() {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const path = raw.split('?')[0]
  return KNOWN.has(path) || isPayrollFlow(path) || isFeedbackFlow(path) || isReplayPath(path) ? path : '/'
}

const listeners = new Set<() => void>()
function subscribe(callback: () => void) {
  listeners.add(callback)
  window.addEventListener('hashchange', callback)
  window.addEventListener('popstate', callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('hashchange', callback)
    window.removeEventListener('popstate', callback)
  }
}

export function useLocation() {
  return useSyncExternalStore(subscribe, readPath, () => '/')
}

/** Pages Sweldo itself opened before this one, so Back never leaves the app by surprise. */
const depth = () => Number((window.history.state as { depth?: number } | null)?.depth ?? 0)

export function navigate(path: string, { replace = false }: { replace?: boolean } = {}) {
  if (readPath() === path && window.location.hash) return
  const state = { depth: replace ? depth() : depth() + 1 }
  if (replace) window.history.replaceState(state, '', `#${path}`)
  else window.history.pushState(state, '', `#${path}`)
  listeners.forEach((listener) => listener())
}

/** Back to the page before, or to `fallback` when Sweldo was opened right here. */
export function goBack(fallback: string) {
  if (depth() > 0) window.history.back()
  else navigate(fallback, { replace: true })
}

/** The top-level destination a path belongs to. */
export function routeFor(path: string) {
  return ROUTES.find((route) => route.path !== '/' && path.startsWith(route.path)) ?? ROUTES[0]
}
