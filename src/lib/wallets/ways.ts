import type { PhoneTrouble } from './ask-phone.ts'

// There are up to three ways to reach Varial. The phone that connected before is
// asked over that connection, an app on this very device is opened with a link,
// and any other phone scans a code. Only the person knows where their Varial is,
// so none of them waits for another. The first yes is the connection.

type Pair<Session> = (onLink: (uri: string | null) => void, signal: AbortSignal) => Promise<Session>

/** What Varial is waited for with right now. */
export type Ways = {
  phone: {
    address: string
    /** The request is out, and waits in Varial until it's opened there. */
    sent: boolean
    trouble: PhoneTrouble | null
  } | null
  /** Opens Varial on this device, and whether it was asked to already. */
  link: { uri: string; opened: boolean } | null
  /** For Varial on another device to scan. */
  code: string | null
  /** Asks that phone once more, after trouble. */
  askAgain: () => void
  /** Makes a code as well, where there isn't one from the start. */
  showCode: () => void
}

export async function connectAnyWay<Session extends object>({ phone, link, code, onWays, signal }: {
  /** Gives null when that phone doesn't know this browser any more. */
  phone: { address: string; ask: (onSent: () => void, signal: AbortSignal) => Promise<Session | PhoneTrouble | null> } | null
  /** `open` says whether the device was asked to open Varial. */
  link: { pair: Pair<Session>; open: (uri: string) => boolean } | null
  code: { pair: Pair<Session>; atOnce: boolean }
  onWays: (ways: Ways) => void
  signal: AbortSignal
}): Promise<{ session: Session; here: boolean }> {
  const over = new AbortController()
  const stop = () => over.abort(signal.reason)
  signal.addEventListener('abort', stop)
  try {
    return await new Promise((resolve, reject) => {
      over.signal.addEventListener('abort', () => reject(over.signal.reason))
      if (signal.aborted) { stop(); return }
      let ways: Ways = { phone: null, link: null, code: null, askAgain: askPhone, showCode }
      const change = (changed: Partial<Ways>) => {
        if (over.signal.aborted) return
        ways = { ...ways, ...changed }
        onWays(ways)
      }

      let asking = false
      function askPhone() {
        if (!phone || asking) return
        asking = true
        const { address } = phone
        change({ phone: { address, sent: false, trouble: null } })
        // A no from that phone isn't the last word: somebody else may be at this screen, scanning the code.
        phone.ask(() => change({ phone: { address, sent: true, trouble: null } }), over.signal)
          .catch((): PhoneTrouble => 'unreached')
          .then((answer) => {
            asking = false
            if (answer && typeof answer === 'object') resolve({ session: answer, here: false })
            else change({ phone: answer && { address, sent: false, trouble: answer } })
          })
      }

      let coded = false
      function showCode() {
        if (coded) return
        coded = true
        code.pair((uri) => change({ code: uri }), over.signal).then((session) => resolve({ session, here: false }), reject)
      }

      change({})
      askPhone()
      link?.pair((uri) => change({ link: uri === null ? null : { uri, opened: link.open(uri) } }), over.signal).then((session) => resolve({ session, here: true }), reject)
      if (code.atOnce) showCode()
    })
  } finally {
    signal.removeEventListener('abort', stop)
    over.abort()
  }
}
