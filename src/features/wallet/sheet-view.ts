import type { WalletKind } from '../../lib/wallets'

/** The pages someone turns by hand. The others come up by themselves: while a wallet is asked, and for what it says. */
export type Page = 'ask' | 'get' | 'network' | 'open'
export type View = Page | 'agree' | 'pairing' | 'waiting' | 'switch' | 'connected' | 'new'

/** Which page the sheet is on. Somebody who did what it asked is told so, and never sees an earlier page again. */
export function sheetView({ asking, looking, slow, connectingKind, offersMoney, page, elsewhere, start }: {
  asking: boolean
  looking: boolean
  /** The look has taken long enough to say so on a page of its own. */
  slow: boolean
  connectingKind: WalletKind | null
  offersMoney: boolean
  page: Page | null
  elsewhere: boolean
  start: Page
}): View {
  if (asking) return 'agree'
  // A wallet that only had to change its network isn't being asked for anything, so there's no other page to wait on.
  if (looking && (slow || connectingKind === null)) return 'connected'
  if (connectingKind !== null) return connectingKind === 'freighter-mobile' ? 'pairing' : 'waiting'
  if (offersMoney) return 'new'
  return page ?? (elsewhere ? 'switch' : start)
}
