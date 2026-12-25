import { Networks } from '@stellar/stellar-sdk'
import { needed } from '../again'
import { FreighterMissingError } from './freighter-extension'
import { walletName } from './names'
import { kitAccount, signWithKit, type KitTransport, type KitWalletKind } from './signing'

let kitPromise: Promise<KitTransport> | null = null

function walletError(error: unknown): Error {
  if (error instanceof Error) return error
  const message = (error as { message?: string })?.message
  return new Error(message || 'The wallet request was cancelled or unavailable. Nothing was submitted.')
}

async function bounded<T>(request: Promise<T>, milliseconds: number, silence: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) throw new DOMException('Connection cancelled.', 'AbortError')
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort: (() => void) | undefined
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(silence)), milliseconds)
        abort = () => reject(new DOMException('Connection cancelled.', 'AbortError'))
        signal?.addEventListener('abort', abort, { once: true })
      }),
    ])
  } catch (error) {
    throw walletError(error)
  } finally {
    clearTimeout(timer)
    if (abort) signal?.removeEventListener('abort', abort)
  }
}

/** Load only the two scoped kit modules, and only when a wallet is used. */
async function transport(): Promise<KitTransport> {
  kitPromise ??= (async () => {
    const { StellarWalletsKit } = await needed(() => import('@creit.tech/stellar-wallets-kit/sdk'))
    const { VarialModule } = await needed(() => import('@creit.tech/stellar-wallets-kit/modules/varial'))
    const { xBullModule } = await needed(() => import('@creit.tech/stellar-wallets-kit/modules/xbull'))
    StellarWalletsKit.init({ modules: [new VarialModule(), new xBullModule()], network: Networks.TESTNET })
    const api: KitTransport = {
      async address(kind, requestAccess) {
        StellarWalletsKit.setWallet(kind === 'xbull' ? 'xbull' : 'varial')
        if (kind === 'freighter-extension' && !await StellarWalletsKit.selectedModule.isAvailable()) throw new FreighterMissingError()
        return requestAccess
          ? StellarWalletsKit.fetchAddress()
          : StellarWalletsKit.selectedModule.getAddress({ skipRequestAccess: true })
      },
      network: () => StellarWalletsKit.getNetwork(),
      sign: (xdr, options) => StellarWalletsKit.signTransaction(xdr, options),
    }
    return api
  })().catch((error) => { kitPromise = null; throw walletError(error) })
  return kitPromise
}

/** Fetches the wallet code before it's needed. A failure here is simply met again when it is. */
export function preloadKit() {
  transport().catch(() => {})
}

export async function connectKit(kind: KitWalletKind, signal?: AbortSignal) {
  const api = await transport()
  if (signal?.aborted) throw new DOMException('Connection cancelled.', 'AbortError')
  return bounded(kitAccount(api, kind, true), 120_000, `${walletName(kind)} didn’t answer. Unlock it, then try again.`, signal)
}

export async function currentKitAccount(kind: KitWalletKind) {
  return bounded(kitAccount(await transport(), kind), 120_000, `${walletName(kind)} didn’t answer. Unlock it, then try again.`)
}

export async function signKit(xdr: string, address: string, networkPassphrase: string, kind: KitWalletKind) {
  const wallet = walletName(kind)
  try {
    // Only the wallet can sign, and only Sweldo sends, so silence means nothing moved.
    return await bounded(signWithKit(await transport(), kind, xdr, address, networkPassphrase), 5 * 60_000, `${wallet} didn’t answer, so nothing was sent. Unlock it, then try again.`)
  } catch (error) {
    // Each wallet words a "no" its own way, usually about "the user".
    if (error instanceof Error && /reject|declin|denied/i.test(error.message)) throw new Error(`You declined it in ${wallet}. Nothing was sent.`)
    throw error
  }
}
