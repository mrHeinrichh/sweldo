import { StrKey } from '@stellar/stellar-sdk'
import { tryUnits } from '../../state/amount'
import { hasValidAddress, OWN_WALLET_MESSAGE, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'

/** "Ana" from "Ana Santos": questions speak about people the way you would. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? ''
export const possessive = (name: string) => (firstName(name) ? `${firstName(name)}’s` : 'their')

/** Why this person's answers can't be used yet, one reason for each question. */
export function usePersonProblems(person: PayrollRecipient) {
  const { session } = useWallet()
  const form = usePayrollForm()
  const whose = possessive(person.name)
  const valid = hasValidAddress(person)
  const own = valid && !!session && person.employee === session.address
  const wallet = own
    ? OWN_WALLET_MESSAGE
    : valid ? null : person.employee.length === 0 ? `Paste ${whose} wallet address to go on, or make them a new wallet.` : addressHint(person.employee)
  const units = tryUnits(person.total) ?? 0n
  const pay = units <= 0n
    ? 'Enter an amount to go on.'
    : (tryUnits(form.amountPerPayout(person.total)) ?? 0n) <= 0n ? `That’s too small to split into ${form.state.payouts} paydays.` : null
  return { wallet, pay, own }
}

function addressHint(address: string) {
  if (StrKey.isValidEd25519SecretSeed(address)) return 'That’s a secret key, not an address. Delete it, and use the one that starts with G.'
  if (!address.startsWith('G')) return 'A Stellar address starts with G. Check that this is the public one.'
  if (address.length !== 56) return `A Stellar address has 56 characters. This one has ${address.length}.`
  return 'This address has a typo somewhere. Copy it again from their wallet.'
}
