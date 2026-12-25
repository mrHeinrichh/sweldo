import type { Relayer, RelayMessage } from './shared-relay.ts'

// What comes back from the Varial app once somebody has answered there. Two things
// could lose an approval on its way: a refusal that nobody gave, and WalletConnect
// keeping the answer to itself for a while.

type Crypto = { hasKeys: (topic: string) => boolean; decode: (topic: string, message: string) => Promise<unknown> }

/** What's left of an Error that was sent as it is: `{}`, without its message or a code. */
async function isEmptyRefusal(crypto: Crypto, { topic, message }: RelayMessage) {
  try {
    if (!crypto.hasKeys(topic)) return false
    const { error } = await crypto.decode(topic, message) as { error?: object }
    return !!error && Object.keys(error).length === 0
  } catch { return false }
}

/**
 * Varial can be running twice. Android's Back closes its screen but not the app, and the next link starts another
 * WalletConnect in it. The older one doesn't know a connection made with the newer one, so it refuses at once whatever
 * is asked over it, without saying why. Meanwhile Varial shows the request, and signs it. Somebody who says no in Varial
 * always comes with a reason, so a refusal without one is left out here, and the wait for the real answer goes on.
 */
export function skipEmptyRefusals({ relayer, crypto }: { relayer: Relayer; crypto: Crypto }) {
  const receive = relayer.onMessageEvent?.bind(relayer)
  if (!receive) return
  relayer.onMessageEvent = async (message) => { if (!await isEmptyRefusal(crypto, message)) await receive(message) }
}

type Asked = { request: { params?: { request?: { params?: unknown } } }; response?: { result: unknown } | { error: unknown } }
type History = Record<'on' | 'off', (event: 'history_updated', listener: (asked: Asked) => void) => unknown>

/**
 * Has the answer the moment it's here. WalletConnect waits until the relay has confirmed the question as well, and when
 * opening Varial cut this page off right after it asked, that can take another 15 seconds.
 */
export function answerAtOnce<T>(history: History, params: object, ask: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const heard = ({ request, response }: Asked) => {
      if (!response || request.params?.request?.params !== params) return
      if ('result' in response) resolve(response.result as T)
      else reject(response.error)
    }
    history.on('history_updated', heard)
    ask().then(resolve, reject).finally(() => history.off('history_updated', heard))
  })
}
