import { pendingWallet } from './pending.ts'

// A phone opens another app in answer to a tap, not to a page that thought of
// it a few seconds later: Chrome on Android refuses, and used to open the store
// instead, with Varial installed. Getting a link from WalletConnect takes those
// seconds. So the link is made before anyone taps, and the tap opens Varial.

/** One request to connect. Varial asks again every time its link is opened, until it's answered or runs out. */
type Pairing<Session> = { uri: string; madeAt: number; answer: Promise<Session>; waiting: number }

/** WalletConnect keeps a link for 5 minutes. Past this it's replaced, so there are 3 left to find Varial, unlock it and answer. */
const STALE_MS = 2 * 60_000

export function pairings<Session>({ ask, leave, now = Date.now }: {
  /** A new link from WalletConnect, and the promise of an answer. */
  ask: () => Promise<{ uri?: string; approval: () => Promise<Session> }>
  /** Ends a connection approved after nobody was waiting for it any more. */
  leave: (session: Session) => void
  now?: () => number
}) {
  let latest: Pairing<Session> | null = null
  let coming: Promise<Pairing<Session>> | null = null

  const ready = () => latest && now() - latest.madeAt < STALE_MS ? latest : null

  async function make(): Promise<Pairing<Session>> {
    const { uri, approval } = await ask()
    if (!uri) throw new Error('WalletConnect gave no link.')
    const made: Pairing<Session> = { uri, madeAt: now(), answer: approval(), waiting: 0 }
    const over = () => { if (latest === made) latest = null }
    made.answer.then((session) => {
      over()
      if (!made.waiting) leave(session)
    }, over)
    latest = made
    return made
  }

  async function next() {
    return ready() ?? await (coming ??= make().finally(() => { coming = null }))
  }

  return {
    /** Has a link waiting for the tap. Failing is fine: the tap asks again, and says what's wrong. */
    prepare() { next().catch(() => {}) },
    /** The link to open right now, if there is one. */
    link: () => ready()?.uri ?? null,
    /** Waits for Varial's answer for as long as someone is there to give it. `onLink` gets null when a link runs out, and then a new one. */
    async connect(onLink: (uri: string | null) => void, signal: AbortSignal): Promise<Session> {
      for (;;) {
        const pairing = await pendingWallet(next(), signal)
        onLink(pairing.uri)
        pairing.waiting += 1
        try {
          return await pendingWallet(pairing.answer, signal)
        } catch (error) {
          if (signal.aborted || !/expired/i.test((error as Error)?.message ?? '')) throw error
          onLink(null)
        } finally {
          pairing.waiting -= 1
        }
      }
    },
  }
}
