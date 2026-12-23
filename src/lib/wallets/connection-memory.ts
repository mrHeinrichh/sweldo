// What this browser remembers of its connection to the Varial app. WalletConnect
// keeps the connection itself, but not where Varial is, nor how long Varial will
// still know this browser.

export type RememberedConnection = {
  /** WalletConnect's name for the connection. */
  topic: string
  address: string
  /** Varial is on this very device, so it can be opened. Otherwise it's on a phone that scanned a code. */
  here: boolean
  /** When Varial forgets this browser, in milliseconds. */
  until: number
}

const KEY = 'sweldo-varial-v1'

function parse(stored: string | null): RememberedConnection | null {
  try {
    const { topic, address, here, until } = JSON.parse(stored ?? 'null') as RememberedConnection
    return typeof topic === 'string' && typeof address === 'string' && typeof here === 'boolean' && typeof until === 'number' ? { topic, address, here, until } : null
  } catch { return null }
}

export function connectionMemory(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, now: () => number = Date.now) {
  const listeners = new Set<() => void>()
  const tell = () => listeners.forEach((listener) => listener())
  let stored: string | null = null
  let read: RememberedConnection | null = null
  /** Read every time, because another tab may have changed it. The same connection is always the same object. */
  const current = () => {
    const latest = storage.getItem(KEY)
    if (latest !== stored) [stored, read] = [latest, parse(latest)]
    return read && now() < read.until ? read : null
  }
  return {
    /** The latest connection, until Varial has forgotten it. */
    current,
    keep(connection: RememberedConnection) {
      try { storage.setItem(KEY, JSON.stringify(connection)) } catch { /* Storage is full. The next connection takes a scan again. */ }
      tell()
    },
    /** Forgets that connection, or whichever there is. */
    forget(topic?: string) {
      if (topic && parse(storage.getItem(KEY))?.topic !== topic) return
      storage.removeItem(KEY)
      tell()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
