import type { ConversionQuote } from '../../lib/claim-convert'
import type { TransactionPhase } from '../../lib/transaction-progress'
import type { WalletBalances } from '../../lib/wallet-funds'
import type { WalletKind } from '../../lib/wallets'
import { walletName } from '../../lib/wallets/names'
import { formatAmount, formatMoney } from '../../state/amount'
import { plural } from '../../ui/format'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, usePaymentRun } from '../../ui/payment-run'
import { ApprovalInSheet, type RunWords } from '../wallet/ApprovalInSheet'
import { RateRing } from './RateRing'
import { secondsLeft } from './words'

/** From "Claim and convert" to Stellar's answer, with the time the rate leaves for saying yes. */
export function ConversionRun({ phase, quote, kind, balances, now, onOpen, onCancel, onClose }: {
  phase: TransactionPhase
  quote: ConversionQuote
  kind: WalletKind
  balances: WalletBalances | null
  now: number
  /** Opens the wallet, on a phone that has it. */
  onOpen?: () => void
  onCancel: () => void
  onClose: () => void
}) {
  const run = usePaymentRun(phase)
  const wallet = walletName(kind)
  const left = secondsLeft(quote.expiresAt, now)
  const pay = `${formatMoney(quote.sendAmount)}\u00a0USDC`

  const words: RunWords = {
    preparing: { title: 'Getting it ready.', help: `Wait a moment. ${wallet} asks you soon.`, detail: '' },
    approve: {
      title: `Approve\u00a0it in\u00a0${wallet}.`,
      help: `This turns your ${pay} into about ${formatAmount(quote.expectedAmount)}\u00a0PHPT.`,
      detail: awaitingApproval('Nothing moves until you say yes.', run, kind, balances),
    },
    closing: { title: 'It’s on its way to\u00a0you.', help: 'Nothing left to do. It lands by itself.', detail: run.late ? CLOSING_LATE : CLOSING_HELP },
    checking: { title: 'Checking if it went in.', help: 'A payday can only be claimed once, so nothing can go missing.', detail: 'Keep this page open. We’re asking Stellar about it.' },
  }
  return (
    <ApprovalInSheet
      name="Claiming and converting" run={run} words={words} kind={kind} onOpen={onOpen} onCancel={onCancel} onClose={onClose}
      extra={<p className="conversion-rate"><RateRing seconds={left} />This rate lasts {left} {plural(left, 'second')}.</p>}
    />
  )
}
