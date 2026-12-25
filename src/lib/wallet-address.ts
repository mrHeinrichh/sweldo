import { StrKey } from '@stellar/stellar-sdk'

// What somebody types or pastes where a wallet address goes. It is read the way
// a person at the counter would: the address is picked out of whatever came with
// it, anything else is named for what it is, and a secret is never kept.

export const ADDRESS_LENGTH = 56

export type Pasted =
  /** Exactly one real address was in there, on its own or inside a message or a link. */
  | { kind: 'address'; address: string }
  /** A secret key or recovery words. Whoever holds these holds the money, so they go nowhere. */
  | { kind: 'secret'; what: 'key' | 'words' }
  /** Several different addresses, and no way to know which one is meant. */
  | { kind: 'several'; count: number }
  /** Anything else, tidied up, for the field to show and `checkAddress` to explain. */
  | { kind: 'text'; text: string }

/** Spaces of every width, and the invisible marks chat apps add. */
const BLANK = /[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]+/g
const KEY = (first: string) => new RegExp(`(?<![A-Z0-9])${first}[A-Z2-7]{55}(?![A-Z0-9])`, 'g')
/** Recovery phrases have one of these many words. */
const PHRASES = new Set([12, 15, 18, 21, 24])
/** Nobody types this much of a secret key by accident. */
const SECRET_SO_FAR = 20

function hasSecret(text: string): 'key' | 'words' | null {
  const flat = text.replace(BLANK, '').toUpperCase()
  if ((text.toUpperCase().match(KEY('S')) ?? []).some((key) => StrKey.isValidEd25519SecretSeed(key))) return 'key'
  if (StrKey.isValidEd25519SecretSeed(flat)) return 'key'
  if (new RegExp(`^S[A-Z2-7]{${SECRET_SO_FAR},}$`).test(flat)) return 'key'
  const words = text.trim().split(/[\s,]+/)
  return PHRASES.has(words.length) && words.every((word) => /^(\d+[.)])?[a-z]{3,8}$/i.test(word)) ? 'words' : null
}

export function readPasted(text: string): Pasted {
  const what = hasSecret(text)
  if (what) return { kind: 'secret', what }
  const upper = text.toUpperCase()
  // Chat apps break a long address over two lines, so it's also looked for with the blanks out.
  const found = new Set([...(upper.match(KEY('G')) ?? []), upper.replace(BLANK, '')].filter((key) => StrKey.isValidEd25519PublicKey(key)))
  if (found.size === 1) return { kind: 'address', address: [...found][0] }
  if (found.size > 1) return { kind: 'several', count: found.size }
  const flat = text.replace(BLANK, '')
  // Stellar writes its keys in capitals. Anything else stays the way it was typed.
  return { kind: 'text', text: (/^[a-z0-9]+$/i.test(flat) && !/^0x/i.test(flat) ? flat.toUpperCase() : flat).slice(0, 120) }
}

export type AddressCheck =
  | { state: 'empty' }
  /** Nothing wrong so far, and not all of it is there. */
  | { state: 'typing'; count: number }
  | { state: 'good' }
  /** `wrong` says what it is, `fix` what to do about it. */
  | { state: 'bad'; startsWithG: boolean; count: number; wrong: string; fix: string }

const COPY_AGAIN = 'Copy it again from the wallet app, then paste it here.'

/** What stands in the way of using this as somebody's wallet, in words for someone who has never seen an address. */
export function checkAddress(text: string): AddressCheck {
  const count = text.length
  if (count === 0) return { state: 'empty' }
  if (StrKey.isValidEd25519PublicKey(text)) return { state: 'good' }
  const bad = (wrong: string, fix: string) => ({ state: 'bad' as const, startsWithG: /^G/i.test(text), count, wrong, fix })
  if (/^G/i.test(text)) {
    const odd = text.slice(1).match(/[^A-Z2-7]/i)
    if (odd) return bad(`“${odd[0]}” is never part of an address.`, COPY_AGAIN)
    if (count < ADDRESS_LENGTH) return { state: 'typing', count }
    if (count > ADDRESS_LENGTH) return bad(`This is too long. It has ${count} characters, and an address has ${ADDRESS_LENGTH}.`, COPY_AGAIN)
    return bad('One character in this address is wrong.', COPY_AGAIN)
  }
  const useG = 'A Stellar wallet address starts with G.'
  if (/^S[A-Z2-7]*$/i.test(text)) return bad('This starts with S, like a secret key.', 'Never type a secret key here. The wallet address starts with G.')
  if (/^C[A-Z2-7]{10,}$/i.test(text)) return bad('This is an app’s address, not a person’s.', useG)
  if (/^M[A-Z2-7]{10,}$/i.test(text)) return bad('This address belongs to an exchange.', 'Ask for their own wallet. It starts with G.')
  if (/^0x/i.test(text)) return bad('This is an Ethereum address.', useG)
  if (/^(bc1|T[A-Za-z0-9]{33}$)/i.test(text)) return bad('This address is for another coin.', useG)
  if (/@/.test(text)) return bad('This is an email address.', useG)
  if (/\*/.test(text)) return bad('This is a short name for a wallet.', 'Sweldo needs the long address that starts with G.')
  if (/^\+?[\d()-]+$/.test(text)) return bad('This is a number, not a wallet address.', useG)
  if (/^https?:/i.test(text)) return bad('There is no wallet address in this link.', useG)
  return bad('This isn’t a wallet address.', useG)
}
