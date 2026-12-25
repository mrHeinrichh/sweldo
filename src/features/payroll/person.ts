import { ADDRESS_LENGTH, checkAddress } from '../../lib/wallet-address'
import { tryUnits } from '../../state/amount'
import { usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { useWallet } from '../../state/wallet'

/** "Ana" from "Ana Santos": questions speak about people the way you would. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? ''
export const possessive = (name: string) => (firstName(name) ? `${firstName(name)}’s` : 'their')

/** What stands in the way, and what to do about it. */
export type Problem = { title: string; text: string }

/** Why this person's answers can't be used yet, one reason for each question. */
export function usePersonProblems(person: PayrollRecipient) {
  const { session } = useWallet()
  const form = usePayrollForm()
  const check = checkAddress(person.employee)
  const own = check.state === 'good' && person.employee === session?.address
  /** Somebody else on this payroll with the same address. It may be right, so it only gets a word of warning. */
  const twin = check.state === 'good' ? form.state.recipients.findIndex((row) => row.id !== person.id && row.employee === person.employee) : -1

  const wallet = (): Problem | null => {
    if (own) return { title: 'This is your own wallet.', text: 'You can’t pay yourself. Use another wallet’s address.' }
    switch (check.state) {
      case 'good': return null
      case 'empty': return { title: 'There’s no address yet.', text: `Paste ${possessive(person.name)} wallet address in the box.` }
      case 'typing': return { title: 'This address isn’t complete.', text: `It has ${check.count} characters, and an address has ${ADDRESS_LENGTH}. Copy all of it again.` }
      case 'bad': return { title: check.wrong, text: check.fix }
    }
  }
  const pay = (): Problem | null => {
    if ((tryUnits(person.total) ?? 0n) <= 0n) return { title: 'There’s no amount yet.', text: 'Type how much to pay, like 500.' }
    if ((tryUnits(form.amountPerPayout(person.total)) ?? 0n) <= 0n) return { title: 'This amount is too small.', text: `It has to be split into ${form.state.payouts} paydays. Type a bigger one.` }
    return null
  }
  return { check, own, twin: twin === -1 ? null : firstName(form.state.recipients[twin].name) || `Person ${twin + 1}`, wallet: wallet(), pay: pay() }
}
