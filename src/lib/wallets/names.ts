import type { WalletKind } from './types'

/** The name people know the wallet by. Kept apart from the wallet code, which it doesn't need. */
export const walletName = (kind: WalletKind) => (kind === 'xbull' ? 'xBull' : 'Varial')
