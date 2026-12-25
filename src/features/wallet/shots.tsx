import type { ReactNode } from 'react'
import type { ScreenName } from './VarialScreens'

// What is shown in another app, tap by tap. Each line is the one thing to do, in the words that are on that screen.

export type Shot = {
  screen: ScreenName | 'icon'
  /** What the finger taps there. */
  tap?: string
  /** How far down the screen that is, so a short picture moves along to it. */
  y?: number
  /** The one thing to do, in the words that are on the screen. */
  say: ReactNode
}

/** Main Net has real money on it, and it's what Varial starts with. */
export const TO_TEST_NET: Shot[] = [
  { screen: 'home', tap: 'account', y: 30, say: <>Open Varial. Tap <b>Account 1</b>.</> },
  { screen: 'accounts', tap: 'gear', y: 74, say: <>Tap the <b>gear</b> at the top left.</> },
  { screen: 'settings', tap: 'network', y: 126, say: <>Tap <b>Network</b>.</> },
  { screen: 'network', tap: 'box', y: 100, say: <>Tap the box under <b>Current network</b>.</> },
  { screen: 'choose', tap: 'test', y: 176, say: <>Tap <b>Test Net</b>.</> },
  { screen: 'back', y: 132, say: 'Come back here.' },
]

export const TO_TEST_NET_IN_BROWSER: Shot[] = [
  { screen: 'icon', tap: 'icon', say: <>Click the <b>Varial</b> icon, top right of your browser.</> },
  { screen: 'home', tap: 'account', y: 86, say: <>Click <b>Account 1</b>.</> },
  { screen: 'accounts', tap: 'gear', y: 124, say: <>Click the <b>gear</b> at the top left.</> },
  { screen: 'settings', tap: 'network', y: 176, say: <>Click <b>Network</b>.</> },
  { screen: 'choose', tap: 'test', y: 226, say: <>Under Current Network, choose <b>Test Net</b>.</> },
]

export const GET_VARIAL: Shot[] = [
  { screen: 'welcome', tap: 'create', y: 170, say: <>Get Varial and open it. Tap <b>Create a new wallet</b>.</> },
  { screen: 'words', y: 170, say: <>Write your <b>secret words</b> on paper. Never show them to anyone.</> },
  { screen: 'home', y: 60, say: 'When you see this, come back here.' },
]

export const SAY_YES: Shot[] = [
  { screen: 'connect', tap: 'yes', y: 250, say: <>Varial opens. Tap the <b>white button</b>.</> },
  { screen: 'connected', y: 132, say: 'Come back here.' },
]

/** The phone is in their hand, and this page on a computer in front of them. */
export const SAY_YES_ON_PHONE: Shot[] = [
  { screen: 'home', y: 60, say: <>Open <b>Varial</b> on your phone.</> },
  { screen: 'connect', tap: 'yes', y: 250, say: <>Tap the <b>white button</b>.</> },
  { screen: 'connected', y: 132, say: 'Look at this page again.' },
]

export const APPROVE: Shot[] = [
  { screen: 'approve', tap: 'yes', y: 250, say: <>In Varial, tap the <b>white button</b>.</> },
  { screen: 'approved', y: 132, say: 'Come back here.' },
]

export const APPROVE_ON_PHONE: Shot[] = [
  { screen: 'home', y: 60, say: <>Open <b>Varial</b> on your phone.</> },
  { screen: 'approve', tap: 'yes', y: 250, say: <>Tap the <b>white button</b>.</> },
  { screen: 'approved', y: 132, say: 'Look at this page again.' },
]

export const APPROVE_IN_BROWSER: Shot[] = [
  { screen: 'approve', tap: 'yes', y: 250, say: <>Varial opens in a small window. Click <b>Confirm</b>.</> },
]

export const SAY_YES_IN_BROWSER: Shot[] = [
  { screen: 'connect', tap: 'yes', y: 250, say: <>Varial opens in a small window. Click <b>Connect</b>.</> },
]

/** Somebody else's address: they do this on their own phone. */
export const ASK_FOR_ADDRESS: Shot[] = [
  { screen: 'home', tap: 'account', y: 30, say: <>They open Varial and tap <b>Account 1</b>.</> },
  { screen: 'accounts', tap: 'copy', y: 164, say: <>They tap the <b>copy</b> button.</> },
  { screen: 'message', tap: 'send', y: 160, say: 'They send it to you in a message.' },
  { screen: 'paste', tap: 'paste', y: 100, say: <>You copy it, come back here and tap <b>Paste</b>.</> },
]

export const MAKE_SECOND_WALLET: Shot[] = [
  { screen: 'home', tap: 'account', y: 30, say: <>Open Varial. Tap <b>Account 1</b>.</> },
  { screen: 'accounts', tap: 'add', y: 262, say: <>Tap <b>Add wallet</b>.</> },
  { screen: 'add', tap: 'create', y: 90, say: <>Tap <b>Create a new wallet</b>.</> },
  { screen: 'password', tap: 'new', y: 160, say: <>Type your Varial password. Tap <b>Create New Wallet</b>.</> },
]

export const COPY_SECOND_WALLET: Shot[] = [
  { screen: 'second', tap: 'account', y: 30, say: <>Tap <b>Account 2</b>, your new wallet.</> },
  { screen: 'secondCopy', tap: 'copy', y: 164, say: <>Tap the <b>copy</b> button.</> },
  { screen: 'secondCopied', tap: 'first', y: 220, say: <>Tap <b>Account 1</b> to go back to your own.</> },
  { screen: 'paste', tap: 'paste', y: 100, say: <>Come back here. Tap <b>Paste</b>.</> },
]

export const MAKE_SECOND_WALLET_IN_BROWSER: Shot[] = [
  { screen: 'icon', tap: 'icon', say: <>Click the <b>Varial</b> icon, top right of your browser.</> },
  { screen: 'home', tap: 'account', y: 86, say: <>Click <b>Account 1</b>.</> },
  { screen: 'accounts', tap: 'add', y: 312, say: <>Click <b>Add wallet</b>.</> },
  { screen: 'add', tap: 'create', y: 145, say: <>Click <b>Create a new wallet</b>.</> },
  { screen: 'password', tap: 'new', y: 231, say: <>Type your Varial password. Click <b>Create New Address</b>.</> },
]

export const COPY_SECOND_WALLET_IN_BROWSER: Shot[] = [
  { screen: 'second', tap: 'account', y: 86, say: <>Click <b>Account 2</b>, your new wallet.</> },
  { screen: 'secondCopy', tap: 'copy', y: 219, say: <>Click the <b>copy</b> button.</> },
  { screen: 'secondCopied', tap: 'first', y: 274, say: <>Click <b>Account 1</b> to go back to your own.</> },
  { screen: 'icon', say: <>Come back here. Click <b>Paste</b>.</> },
]
