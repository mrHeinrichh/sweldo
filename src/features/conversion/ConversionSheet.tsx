import { useEffect, useRef, useState } from 'react'
import type { ConversionPair, ConversionQuote, ConversionReceipt } from '../../lib/claim-convert'
import { claimAndConvert } from '../../lib/claim-convert-wallet'
import { server } from '../../lib/stellar'
import { SubmissionUncertain } from '../../lib/submission'
import type { TransactionPhase } from '../../lib/transaction-progress'
import { lowFundsTip } from '../../lib/wallet-funds'
import { openFreighter, preloadWallet, varialIsHere } from '../../lib/wallets'
import { walletName } from '../../lib/wallets/names'
import { useAccount } from '../../state/account'
import { activityLog } from '../../state/activity'
import { formatAmount, formatMoney } from '../../state/amount'
import { explorer } from '../../state/config'
import { usePayouts, type Payout } from '../../state/payouts'
import { testSharing } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { useNow } from '../../ui/hooks'
import { KeyText } from '../../ui/KeyText'
import { ClaimedStamp } from '../../ui/Paper'
import { Sheet } from '../../ui/Sheet'
import { Trouble } from '../../ui/Trouble'
import { ConversionReview } from './ConversionReview'
import { ConversionRun } from './ConversionRun'
import { SheetHead } from './SheetHead'
import { useConversionReadiness } from './useConversionReadiness'
import { CANCELLED, howItWent, type Outcome, type Remedy } from './words'

/** "Cancel" comes up where "Claim and convert" was. The second half of a double tap isn't about it. */
const DOUBLE_TAP_MS = 600

/** Claim-and-convert for one payout. Resolves with the receipt, or closes empty. */
export function ConversionSheet({ open, address, payout, pair, onClose, onReceipt }: {
  open: boolean; address: string; payout: Payout | null; pair: ConversionPair; onClose: () => void; onReceipt: (receipt: ConversionReceipt) => void
}) {
  // It slides away with what was on it.
  const [shown, setShown] = useState(payout)
  if (payout && payout !== shown) setShown(payout)
  return (
    <Sheet open={open} onClose={onClose} label="Claim as PHPT" maxWidth={480} dismissible={false}>
      {shown && <ConversionContent key={shown.balanceId} address={address} payout={shown} pair={pair} onClose={onClose} onReceipt={onReceipt} />}
    </Sheet>
  )
}

function ConversionContent({ address, payout, pair, onClose, onReceipt }: {
  address: string; payout: Payout; pair: ConversionPair; onClose: () => void; onReceipt: (receipt: ConversionReceipt) => void
}) {
  const { session, openSheet } = useWallet()
  const account = useAccount()
  const { refresh } = usePayouts()
  const now = useNow().getTime()
  /** The one that is being approved or on its way. */
  const [run, setRun] = useState<{ quote: ConversionQuote; phase: TransactionPhase } | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  /** The transaction may have landed; the person must check before retrying. */
  const [uncertain, setUncertain] = useState<SubmissionUncertain | null>(null)
  /** They asked for test money here, so an answer about it is theirs. */
  const [asked, setAsked] = useState(false)
  const look = useConversionReadiness({ address, payout, pair, busy: run !== null || account.funding || uncertain !== null })
  const kind = session?.kind ?? 'freighter-extension'
  // Its window has to open right after the press, so its code is here before that.
  useEffect(() => preloadWallet(kind), [kind])

  const content = useRef<HTMLDivElement>(null)
  const page = uncertain ? 'uncertain' : run ? 'run' : 'review'
  const turned = useRef(page)
  // The button that led here is gone, so the page takes its focus and starts at its top.
  useEffect(() => {
    if (turned.current === page) return
    turned.current = page
    content.current?.focus({ preventScroll: true })
    content.current?.closest('.sw-sheet')?.scrollTo(0, 0)
  }, [page])

  const again = () => { setOutcome(null); setAsked(false); look.again() }
  const leave = () => { refresh(); onClose() }

  const attempt = useRef<{ stop: AbortController; at: number } | null>(null)
  /** Stops waiting for the wallet. What it may still say is never sent. */
  const stop = () => { attempt.current?.stop.abort(); attempt.current = null }
  const cancel = () => {
    if (attempt.current && Date.now() - attempt.current.at < DOUBLE_TAP_MS) return
    stop()
    setRun(null)
    setOutcome(CANCELLED)
  }

  const convert = async () => {
    const { quote } = look.readiness
    if (!quote || attempt.current) return
    // It can run out between one second and the next.
    if (Date.now() >= quote.expiresAt) { again(); return }
    setOutcome(null)
    const mine = { stop: new AbortController(), at: Date.now() }
    attempt.current = mine
    let phase: TransactionPhase = 'preparing'
    const onProgress = (next: TransactionPhase) => { phase = next; if (attempt.current === mine) setRun({ quote, phase }) }
    onProgress(phase)
    const report = (hash: string) => {
      if (!session) return
      void activityLog.transactionSubmitted('worker_claim_confirmed', hash, session.kind)
      testSharing.submitted('claim', hash, session.kind)
    }
    try {
      const receipt = await claimAndConvert(server, quote, { onProgress, signal: mine.stop.signal })
      report(receipt.hash)
      onReceipt(receipt)
    } catch (error) {
      // Whoever stopped waiting has the quote back in front already.
      if (attempt.current !== mine) return
      attempt.current = null
      setRun(null)
      if (error instanceof SubmissionUncertain) {
        // It may still have landed. The ledger decides whether it counts.
        report(error.transactionHash)
        setUncertain(error)
        return
      }
      setOutcome(howItWent(error, phase, lowFundsTip(kind, account.balances)))
    }
  }

  const help: Record<Remedy, () => void> = {
    switch: openSheet,
    money: () => { setAsked(true); void account.fund() },
    look: again,
    rate: again,
    leave,
  }

  return (
    <div className="conversion" ref={content} tabIndex={-1} key={page}>
      {uncertain ? (
        <>
          <SheetHead title="Claim as PHPT" onClose={leave} />
          <Trouble trigger={uncertain} title="We can’t tell yet if it went in." text="A payday can only be claimed once, so nothing can go missing. Look it up on Stellar, or in your pay list in a moment." />
          <div className="conversion-uncertain">
            <KeyText value={uncertain.transactionHash} edge={10} />
            <ExternalLink href={explorer.transaction(uncertain.transactionHash)} label="Open on Stellar Expert" />
          </div>
          <div className="conversion-foot"><Button label="Back to my pay" large expand onClick={leave} /></div>
        </>
      ) : run ? (
        <ConversionRun
          {...run}
          kind={kind}
          balances={account.balances}
          now={now}
          onOpen={kind === 'freighter-mobile' && varialIsHere() ? () => openFreighter() : undefined}
          onCancel={cancel}
          onClose={() => { stop(); onClose() }}
        />
      ) : (
        <>
          <SheetHead title="Claim as PHPT" onClose={onClose} />
          <p className="conversion-lead">Your {formatMoney(payout.amount)} USDC arrives as PHPT.</p>
          <ConversionReview
            {...look}
            now={now}
            about={{ wallet: walletName(kind), saysNetwork: kind !== 'xbull', address, amount: payout.amount }}
            pair={pair}
            money={{ coming: account.funding, error: asked ? account.error : null }}
            outcome={outcome}
            onAgain={again}
            onRemedy={(remedy) => help[remedy]()}
            onConvert={() => { void convert() }}
          />
        </>
      )}
    </div>
  )
}

/** Proof that a claim-and-convert landed. */
export function ConversionReceiptCard({ receipt }: { receipt: ConversionReceipt }) {
  const received = receipt.receivedAmount
  return (
    <div className="receipt-card" aria-live="polite">
      <div className="receipt-head">
        <span className="t-subtitle">Payout claimed as PHPT</span>
        <ClaimedStamp label="Converted" animate color="var(--payday)" />
      </div>
      <p className="t-body-sm t-ink m0">
        {formatAmount(receipt.sentAmount)} test-USDC claimed. {received !== null
          ? `${formatAmount(received)} PHPT received.`
          : `At least ${formatAmount(receipt.minimumAmount)} PHPT received. Open the transaction for the exact amount.`}
      </p>
      <div style={{ height: 'var(--s-sm)' }} />
      <KeyText value={receipt.hash} edge={10} />
      <ExternalLink href={explorer.transaction(receipt.hash)} label="Verify on Stellar Expert" className="tone-success" />
    </div>
  )
}
