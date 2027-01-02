import type { ReactNode } from 'react'
import { SquareArrowOutUpRight } from 'lucide-react'
import type { WalletKind } from '../../lib/wallets'
import { walletName } from '../../lib/wallets/names'
import { ActivityProgress } from '../../ui/ActivityProgress'
import { Button } from '../../ui/Button'
import type { PaymentRun, RunStage } from '../../ui/payment-run'
import { SheetHead } from '../conversion/SheetHead'
import { approveGuide } from './ApproveGuide'
import '../conversion/conversion.css'

const STEPS = ['Ready', 'You say yes', 'Stellar confirms it']

export type RunWords = Record<Exclude<RunStage, 'idle'>, { title: string; help: ReactNode; detail: string }>

/**
 * One approval and one ledger, in a sheet. First there's one thing to do and it's shown where it's done, in the wallet.
 * After the yes there's nothing left to do. `name` says what it is to somebody who can't see it.
 */
export function ApprovalInSheet({ name, run, words, kind, extra, onOpen, onCancel, onClose }: {
  name: string
  run: PaymentRun
  words: RunWords
  kind: WalletKind
  /** One more line over the buttons, while it can still be cancelled. */
  extra?: ReactNode
  /** Opens the wallet, on a phone that has it. */
  onOpen?: () => void
  onCancel: () => void
  onClose: () => void
}) {
  const waiting = run.stage === 'preparing' || run.stage === 'approve'
  const guide = waiting ? approveGuide(kind) : null
  const { title, help, detail } = words[run.stage === 'idle' ? 'approve' : run.stage]
  return (
    <>
      <SheetHead title={title} onClose={waiting ? onClose : undefined} />
      <p className="sr-only" role="status">{title}</p>
      <p className="conversion-lead">{help}</p>
      {guide ?? (
        <ActivityProgress
          title={name} steps={STEPS} current={run.stage === 'preparing' ? 0 : waiting ? 1 : 2}
          detail={waiting ? '' : detail} help={waiting ? '' : detail} approval={run.stage === 'approve'} passage={run.stage === 'closing' ? run.passage : null}
        />
      )}
      {waiting && (
        <div className="conversion-foot">
          <div>
            {detail && <p className="conversion-detail" role="status">{detail}</p>}
            {extra}
          </div>
          {onOpen && <Button label={`Open ${walletName(kind)}`} icon={<SquareArrowOutUpRight />} large expand onClick={onOpen} />}
          <Button label="Cancel" tone="quiet" large expand onClick={onCancel} />
        </div>
      )}
    </>
  )
}
