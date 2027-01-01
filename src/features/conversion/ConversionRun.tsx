import type { ReactNode } from 'react'
import { SquareArrowOutUpRight } from 'lucide-react'
import type { ConversionQuote } from '../../lib/claim-convert'
import type { TransactionPhase } from '../../lib/transaction-progress'
import type { WalletBalances } from '../../lib/wallet-funds'
import type { WalletKind } from '../../lib/wallets'
import { walletName } from '../../lib/wallets/names'
import { formatAmount, formatMoney } from '../../state/amount'
import { ActivityProgress } from '../../ui/ActivityProgress'
import { Button } from '../../ui/Button'
import { plural } from '../../ui/format'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, usePaymentRun, type RunStage } from '../../ui/payment-run'
import { approveGuide } from '../wallet/ApproveGuide'
import { SheetHead } from './SheetHead'
import { RateRing } from './RateRing'
import { secondsLeft } from './words'

const STEPS = ['Ready', 'You say yes', 'Stellar confirms it']

/**
 * From "Claim and convert" to Stellar's answer. First there's one thing to do and it's shown where it's done, in the
 * wallet, with the time the rate leaves for it. After the yes there's nothing left to do.
 */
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
  const waiting = run.stage === 'preparing' || run.stage === 'approve'
  const guide = waiting ? approveGuide(kind) : null
  const left = secondsLeft(quote.expiresAt, now)
  const pay = `${formatMoney(quote.sendAmount)}\u00a0USDC`

  const words: Record<Exclude<RunStage, 'idle'>, { title: string; help: ReactNode; detail: string }> = {
    preparing: { title: 'Getting it ready.', help: `Wait a moment. ${wallet} asks you soon.`, detail: '' },
    approve: {
      title: `Approve\u00a0it in\u00a0${wallet}.`,
      help: `This turns your ${pay} into about ${formatAmount(quote.expectedAmount)}\u00a0PHPT.`,
      detail: awaitingApproval('Nothing moves until you say yes.', run, kind, balances),
    },
    closing: { title: 'It’s on its way to\u00a0you.', help: 'Nothing left to do. It lands by itself.', detail: run.late ? CLOSING_LATE : CLOSING_HELP },
    checking: { title: 'Checking if it went in.', help: 'A payday can only be claimed once, so nothing can go missing.', detail: 'Keep this page open. We’re asking Stellar about it.' },
  }
  const { title, help, detail } = words[run.stage === 'idle' ? 'approve' : run.stage]

  return (
    <>
      <SheetHead title={title} onClose={waiting ? onClose : undefined} />
      <p className="sr-only" role="status">{title}</p>
      <p className="conversion-lead">{help}</p>
      {guide ?? (
        <ActivityProgress
          title="Claiming and converting" steps={STEPS} current={run.stage === 'preparing' ? 0 : waiting ? 1 : 2}
          detail={waiting ? '' : detail} help={waiting ? '' : detail} approval={run.stage === 'approve'} passage={run.stage === 'closing' ? run.passage : null}
        />
      )}
      {waiting && (
        <div className="conversion-foot">
          <div>
            {detail && <p className="conversion-detail" role="status">{detail}</p>}
            <p className="conversion-rate"><RateRing seconds={left} />This rate lasts {left} {plural(left, 'second')}.</p>
          </div>
          {onOpen && <Button label={`Open ${wallet}`} icon={<SquareArrowOutUpRight />} large expand onClick={onOpen} />}
          <Button label="Cancel" tone="quiet" large expand onClick={onCancel} />
        </div>
      )}
    </>
  )
}
