// To WalletConnect's relay, every Sweldo tab in a browser is the same client.
// It hands the phone's messages to whichever tab connected last, even once that
// tab has closed. Any other tab waits forever: the phone says approved, and the
// page never hears of it. So a tab connects again before it asks the phone for
// something, and every tab passes on what it hears, in case another one waits.

type RelayMessage = { topic: string; message: string }
type Relayer = {
  restartTransport: () => Promise<void>
  /** Every message from the relay goes through here. WalletConnect keeps this step to itself, so it may change. */
  onMessageEvent?: (message: RelayMessage) => Promise<void>
}
type Tabs = Pick<BroadcastChannel, 'postMessage' | 'onmessage'>

/** The relay spoke to this tab so recently that it still does. */
const JUST_HEARD_MS = 10_000
/** Asking late is better than not asking, so a slow reconnection isn't waited for. */
const PATIENCE_MS = 4_000

/** Joins this tab to the others. Returns how it becomes the one the phone's answers go to, which never fails. */
export function joinTabs(relayer: Relayer, tabs: Tabs | null, {
  now = Date.now,
  wait = (milliseconds: number): Promise<unknown> => new Promise((resolve) => { setTimeout(resolve, milliseconds) }),
} = {}) {
  let heardAt = -Infinity
  const receive = relayer.onMessageEvent?.bind(relayer)
  if (receive) {
    relayer.onMessageEvent = (message) => {
      heardAt = now()
      // Passing it on must never cost this tab its own message.
      try { tabs?.postMessage(message) } catch { /* The other tabs do without. */ }
      return receive(message)
    }
    // WalletConnect ignores what this tab has no part in, or has seen before.
    if (tabs) tabs.onmessage = ({ data }: MessageEvent<RelayMessage>) => { receive(data).catch(() => {}) }
  }
  return async function comeForward() {
    if (now() - heardAt < JUST_HEARD_MS) return
    await Promise.race([relayer.restartTransport().catch(() => {}), wait(PATIENCE_MS)])
  }
}
