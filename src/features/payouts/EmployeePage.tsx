import { useMemo, useState, type ReactNode } from 'react'
import { ArrowRightLeft, LockKeyhole, QrCode, RefreshCw, Wallet } from 'lucide-react'
import { supportsConversion } from '../../lib/claim-convert'
import { payoutTotals } from '../../lib/payroll-assets'
import { AccountProvider } from '../../state/account'
import { formatAmount, formatUnits } from '../../state/amount'
import { assetLabel, conversionPair, explorer, payrollAssets } from '../../state/config'
import { unlockTimeFor, usePayouts, type Payout } from '../../state/payouts'
import { useWallet } from '../../state/wallet'
import { ActivityProgress, TransactionActivity } from '../../ui/ActivityProgress'
import { Button, IconButton } from '../../ui/Button'
import { Dial } from '../../ui/Dial'
import { ExternalLink } from '../../ui/ExternalLink'
import { countdownLabel, formatClock, formatDayTime, formatShortDate, plural } from '../../ui/format'
import { useNow, useWide } from '../../ui/hooks'
import { PingDot } from '../../ui/Motion'
import { AnimatedNotice } from '../../ui/Notice'
import { ClaimedStamp } from '../../ui/Paper'
import { Question } from '../../ui/Question'
import { Segmented } from '../../ui/Segmented'
import { BlankSlip, WalletTile } from '../../ui/WalletTile'
import { AccountSetupPrompts } from '../account/AccountSetupPrompts'
import { ConversionReceiptCard, ConversionSheet } from '../conversion/ConversionSheet'
import { FeedbackButton, FeedbackFormLink, useAskForFeedback } from '../sharing/FeedbackPrompt'
import { WalletAddressQr } from '../wallet/WalletAddressQr'
import { ClaimHistoryList } from './ClaimHistoryList'
import { PaydayList } from './PaydayList'
import './payouts.css'

export type PaydayStatus = 'claimed' | 'ready' | 'locked'
export type Payday = { payout: Payout; at: Date | null; status: PaydayStatus; label: string; hash?: string }

export function EmployeePage() {
  const { session } = useWallet()
  return session ? <PayView key={session.address} address={session.address} /> : <ConnectFirst />
}

function ConnectFirst() {
  const wallet = useWallet()
  return (
    <Question
      id="connect"
      art={<WalletTile />}
      title="Connect to see your pay."
      help="Use the wallet your employer pays. Your paydays are read straight from Stellar."
      actions={<span data-tour="connect-pay" className="pay-connect"><Button label="Connect wallet" icon={<Wallet />} large expand loading={wallet.isBusy} onClick={wallet.openSheet} /></span>}
    />
  )
}

/** Paydays in the order they arrive, named by date, or by time when several share a day. */
function usePaydays(address: string): Payday[] {
  const { payouts, claimedHashes } = usePayouts()
  const now = useNow()
  const sorted = useMemo(() => payouts
    .map((payout) => ({ payout, at: unlockTimeFor(payout, address) }))
    .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)), [payouts, address])
  const sharedDay = sorted.some((item, i) => i > 0 && item.at && sorted[i - 1].at?.toDateString() === item.at.toDateString())
  return sorted.map(({ payout, at }) => {
    const hash = claimedHashes[payout.balanceId]
    return {
      payout, at, hash,
      status: hash ? 'claimed' : !at || now >= at ? 'ready' : 'locked',
      label: !at ? 'Any time' : sharedDay ? formatClock(at) : formatShortDate(at),
    }
  })
}

/**
 * One payday in front at a time, starting with the next one. Locked, it counts
 * down; ready, the same button claims it; claimed, it's stamped and the wheel
 * has the one after it waiting.
 */
function PayView({ address }: { address: string }) {
  const payouts = usePayouts()
  const now = useNow()
  const wide = useWide()
  const paydays = usePaydays(address)
  const [view, setView] = useState<'paydays' | 'claimed'>('paydays')
  const [picked, setPicked] = useState<string | null>(null)
  const [converting, setConverting] = useState<Payout | null>(null)
  const [showCode, setShowCode] = useState(false)

  const upNext = Math.max(0, paydays.findIndex((payday) => payday.status !== 'claimed'))
  const pickedAt = paydays.findIndex((payday) => payday.payout.balanceId === picked)
  const index = pickedAt === -1 ? upNext : pickedAt
  const payday = paydays[index]
  const pick = (next: number) => setPicked(paydays[next]?.payout.balanceId ?? null)

  const bar = (
    <div className="pay-bar">
      <Segmented label="My pay" options={[{ value: 'paydays', label: 'Paydays' }, { value: 'claimed', label: 'Claimed' }]} value={view} onChange={setView} />
      <IconButton icon={<RefreshCw />} label="Check the ledger again" loading={payouts.loading} onClick={payouts.refresh} size={44} />
    </div>
  )
  const open = payouts.openPayouts
  const receiveAsset = payrollAssets.find((option) => option.id !== 'native' && open.some((payout) => payout.asset === option.id))?.asset ?? payrollAssets[0].asset
  const notice = (
    <>
      <AnimatedNotice data={payouts.notice?.tone === 'error' ? payouts.notice : null} />
      <AccountProvider assetOverride={receiveAsset}>
        <AccountSetupPrompts showTestUsdcFunding={false} trustlineMessage="Add a trustline so this wallet can receive the payroll asset before you claim." />
      </AccountProvider>
    </>
  )

  let content: ReactNode
  if (view === 'claimed') {
    content = (
      <Question id="claimed" plain title={payouts.history.length ? 'What you’ve claimed.' : 'Nothing claimed yet.'} help={payouts.history.length ? undefined : 'Each payday you claim is kept here, with its receipt.'} actions={null}>
        {payouts.history.length > 0 && <ClaimHistoryList history={payouts.history} assetLabel={assetLabel} freshKey={payouts.freshClaimKey} />}
      </Question>
    )
  } else if (!payouts.loaded) {
    content = (
      <Question id="reading" plain title="Finding your pay." actions={null}>
        <ActivityProgress title="Reading the Stellar ledger" steps={['Wallet connected', 'Read payouts and history']} current={1} detail="Looking for paydays addressed to your wallet…" />
      </Question>
    )
  } else if (!payday) {
    content = (
      <Question
        id="none"
        art={<BlankSlip />}
        title="No paydays yet."
        help="Show your employer your wallet code so they can add you. Your paydays appear here once payroll is locked."
        notice={notice}
        actions={(
          <>
            <Button label="Show my wallet code" icon={<QrCode />} large onClick={() => setShowCode(true)} />
            <Button label="Check again" tone="quiet" large loading={payouts.loading} onClick={payouts.refresh} />
          </>
        )}
      />
    )
  } else {
    content = (
      <PaydayQuestion
        payday={payday}
        paydays={paydays}
        index={index}
        onPick={pick}
        now={now}
        notice={payouts.receipt && payday.hash === payouts.receipt.hash ? <>{notice}<ConversionReceiptCard receipt={payouts.receipt} /></> : notice}
        onConvert={setConverting}
        onSeeClaimed={() => setView('claimed')}
      />
    )
  }

  return (
    <div className={`pay-view ${view === 'paydays' && paydays.length > 0 && wide ? 'has-list' : ''}`}>
      <div className="pay-main">{bar}{content}</div>
      {wide && view === 'paydays' && paydays.length > 0 && <PaydayList paydays={paydays} index={index} onPick={pick} total={totals(open)} />}
      <WalletAddressQr address={address} open={showCode} onClose={() => setShowCode(false)} />
      {conversionPair && (
        <ConversionSheet
          open={converting !== null}
          address={address}
          payout={converting}
          pair={conversionPair}
          onClose={() => setConverting(null)}
          onReceipt={(receipt) => { setConverting(null); payouts.conversionCompleted(receipt) }}
        />
      )}
    </div>
  )
}

const totals = (open: Payout[]) => payoutTotals(open).map((total) => `${formatUnits(total.units)} ${total.assetCode}`).join(' and ')

function PaydayQuestion({ payday, paydays, index, onPick, now, notice, onConvert, onSeeClaimed }: {
  payday: Payday; paydays: Payday[]; index: number; onPick: (index: number) => void; now: Date; notice: ReactNode
  onConvert: (payout: Payout) => void; onSeeClaimed: () => void
}) {
  const payouts = usePayouts()
  const askForFeedback = useAskForFeedback()
  const { payout, at, status } = payday
  const amount = `${formatAmount(payout.amount)} ${payout.assetCode}`
  const claiming = payouts.claimingId === payout.balanceId
  const busy = payouts.claimingId !== null || payouts.loading
  const convertible = !!conversionPair && supportsConversion({ balance_id: payout.balanceId, asset: payout.asset, amount: payout.amount, claimants: payout.claimants }, conversionPair)
  const waiting = paydays.findIndex((item, i) => i !== index && item.status === 'ready')
  const next = paydays.findIndex((item) => item.status !== 'claimed')
  const ahead = payouts.openPayouts.length

  // While the wallet has the request, that is the only thing happening.
  if (claiming) {
    return (
      <Question id="claiming" plain title={`Claiming ${amount}.`} actions={null}>
        <TransactionActivity phase={payouts.transactionPhase ?? 'preparing'} title="Sending it to your wallet" />
      </Question>
    )
  }

  const title = status === 'claimed'
    ? 'It’s in your wallet.'
    : status === 'ready' ? 'It’s payday!' : `Payday is in ${countdownLabel(at!.getTime() - now.getTime())}.`

  const actions = status === 'claimed'
    ? (
      <>
        {askForFeedback && <FeedbackButton />}
        {next === -1
          ? <Button label="See what you’ve claimed" large tone={askForFeedback ? 'quiet' : 'secondary'} onClick={onSeeClaimed} />
          : <Button label={`Next: ${paydays[next].label}`} large tone={askForFeedback ? 'quiet' : 'primary'} onClick={() => onPick(next)} />}
      </>
    )
    : status === 'ready'
      ? (
        <>
          {/* Holding on this payday keeps it in front once it's claimed, for the stamp. */}
          {convertible && <Button label="Claim as PHPT" icon={<ArrowRightLeft />} large disabled={busy} onClick={() => { onPick(index); onConvert(payout) }} />}
          <Button label={convertible ? `Claim ${payout.assetCode} only` : `Claim ${amount}`} tone={convertible ? 'quiet' : 'payday'} large disabled={busy} onClick={() => { onPick(index); payouts.claim(payout) }} />
        </>
      )
      : (
        <>
          <Button label={`Claim ${payday.label.includes(':') ? 'at' : 'on'} ${payday.label}`} icon={<LockKeyhole />} tone="secondary" large disabled />
          {waiting !== -1 && <Button label={`${paydays[waiting].label} is ready to claim`} tone="quiet" large onClick={() => onPick(waiting)} />}
        </>
      )

  return (
    <Question
      id="paydays"
      title={title}
      help={`${totals(payouts.openPayouts) || 'Nothing'} still to come, over ${ahead} ${plural(ahead, 'payday')}.`}
      notice={notice}
      detail={(
        <span className="pay-detail">
          {status === 'claimed' ? `${amount} claimed.` : at ? `${status === 'ready' ? 'Unlocked' : 'Unlocks'} ${formatDayTime(at)}.` : 'Ready whenever you are.'}
          <ExternalLink href={payday.hash ? explorer.transaction(payday.hash) : explorer.claimableBalance(payout.balanceId)} label={payday.hash ? 'See the receipt' : 'See it on Stellar'} small />
          {payday.hash && <FeedbackFormLink hash={payday.hash} kind="claim" />}
        </span>
      )}
      actions={actions}
    >
      <Dial
        data-tour="pay-dial"
        label="Your paydays"
        options={paydays.map((item) => item.label)}
        index={index}
        onChange={onPick}
        spoken={`${payday.label}, ${amount}, ${status === 'ready' ? 'ready to claim' : status}`}
        size={64}
        pitch={1.95}
      >
        <span key={`${payout.balanceId}${status}`} className={`pay-mark is-${status}`}>
          {status === 'claimed'
            ? <ClaimedStamp animate />
            : <>{status === 'ready' ? <PingDot size={9} /> : <LockKeyhole size={16} />}{amount}</>}
        </span>
      </Dial>
    </Question>
  )
}
