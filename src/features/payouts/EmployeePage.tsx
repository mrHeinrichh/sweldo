import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRightLeft, LockKeyhole, QrCode, RefreshCw, SquareArrowOutUpRight, Wallet } from 'lucide-react'
import { supportsConversion, type ConversionReceipt } from '../../lib/claim-convert'
import { payoutTotals } from '../../lib/payroll-assets'
import { openFreighter, varialIsHere, walletName } from '../../lib/wallets'
import { AccountProvider, useAccount } from '../../state/account'
import { formatMoney } from '../../state/amount'
import { assetLabel, conversionPair, explorer, payrollAssets } from '../../state/config'
import { unlockTimeFor, usePayouts, type Payout } from '../../state/payouts'
import { useEvidenceShot } from '../../state/evidence'
import { useWallet } from '../../state/wallet'
import { ActivityProgress } from '../../ui/ActivityProgress'
import { Button, IconButton } from '../../ui/Button'
import { LedgerCloses } from '../../ui/Countdown'
import { Dial, useDialType } from '../../ui/Dial'
import { ExternalLink } from '../../ui/ExternalLink'
import { countdownLabel, formatDayTime, paydayLabels, plural, unbroken } from '../../ui/format'
import { useNow, useWide } from '../../ui/hooks'
import { PingDot } from '../../ui/Motion'
import { ClaimedStamp } from '../../ui/Paper'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, thump, usePaymentRun } from '../../ui/payment-run'
import type { PictureName } from '../../ui/Picture'
import { Question } from '../../ui/Question'
import { Segmented } from '../../ui/Segmented'
import { BlankPaper, Stage } from '../../ui/Stage'
import { Trouble } from '../../ui/Trouble'
import { AccountSetupPrompts } from '../account/AccountSetupPrompts'
import { MONEY_FIRST, useFreeMoney } from '../account/useFreeMoney'
import { ConversionReceiptCard, ConversionSheet } from '../conversion/ConversionSheet'
import { savedRole } from '../onboarding/role'
import { FeedbackFormLink } from '../sharing/FeedbackPrompt'
import { useFeedbackDue } from '../sharing/useFeedbackDue'
import { approveGuide } from '../wallet/ApproveGuide'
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
    <Stage paper={<BlankPaper title="Every payday" />}>
      <div className="stage-main">
        <Question
          id="connect"
          picture="wallet"
          title="Connect your wallet."
          help="Use the one your employer pays. We show you how, step by step."
          actions={<span data-tour="connect-pay" className="pay-connect"><Button label="Connect wallet" icon={<Wallet />} large expand loading={wallet.isBusy} onClick={wallet.openSheet} /></span>}
        />
      </div>
    </Stage>
  )
}

/** Paydays in the order they arrive, named by date, or by time when several share a day. */
function usePaydays(address: string): Payday[] {
  const { payouts, claimedHashes } = usePayouts()
  const now = useNow()
  const sorted = useMemo(() => payouts
    .map((payout) => ({ payout, at: unlockTimeFor(payout, address) }))
    .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)), [payouts, address])
  const labels = paydayLabels(sorted.map(({ at }) => at))
  return sorted.map(({ payout, at }, i) => {
    const hash = claimedHashes[payout.balanceId]
    return { payout, at, hash, status: hash ? 'claimed' : !at || now >= at ? 'ready' : 'locked', label: labels[i] }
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
  const pick = (next: number) => {
    // What went wrong was about the payday that was in front, and so was a receipt.
    if (next !== index && payouts.notice?.tone === 'error') payouts.dismissNotice()
    if (next !== index && payouts.receipt) payouts.dismissReceipt()
    setPicked(paydays[next]?.payout.balanceId ?? null)
  }

  const bar = (
    <div className="pay-bar">
      <Segmented label="My pay" options={[{ value: 'paydays', label: 'Paydays' }, { value: 'claimed', label: 'Claimed' }]} value={view} onChange={setView} />
      <IconButton icon={<RefreshCw />} label="Check the ledger again" loading={payouts.loading} onClick={payouts.refresh} size={44} />
    </div>
  )

  const open = payouts.openPayouts
  const receiveAsset = payrollAssets.find((option) => option.id !== 'native' && open.some((payout) => payout.asset === option.id))?.asset ?? payrollAssets[0].asset
  const setup = (
    <AccountProvider assetOverride={receiveAsset}>
      <AccountSetupPrompts showTestUsdcFunding={false} trustlineMessage="Add a trustline so this wallet can receive the payroll asset before you claim." />
    </AccountProvider>
  )
  const trouble = payouts.notice?.tone === 'error' ? payouts.notice.text : null
  const money = useFreeMoney({ why: MONEY_TO_CLAIM })

  let content: ReactNode
  // Until there are paydays to print on it, the paper beside the question is waiting for them.
  let paper: ReactNode = <BlankPaper title="Every payday" />
  if (view === 'claimed') {
    const { history } = payouts
    const list = history.length > 0 && <ClaimHistoryList history={history} assetLabel={assetLabel} freshKey={payouts.freshClaimKey} />
    paper = list || <BlankPaper title="Receipts" />
    content = (
      <Question id="claimed" plain picture="receipt" title={history.length ? 'What you’ve claimed.' : 'Nothing claimed yet.'} help={history.length ? `${history.length} ${plural(history.length, 'payday')}, ${history.length === 1 ? '' : 'each '}with ${history.length === 1 ? 'a' : 'its'} receipt on Stellar.` : 'Each payday you claim is kept here, with its receipt.'} actions={null}>
        {!wide && list}
      </Question>
    )
  } else if (!payouts.loaded) {
    content = (
      <Question id="reading" plain picture="money" title="Finding your pay." help="Wait a moment." actions={null}>
        <ActivityProgress title="Reading the Stellar ledger" steps={['Wallet connected', 'Find your paydays']} current={1} detail="Looking for every payday addressed to your wallet." />
      </Question>
    )
  } else if (!payday && trouble) {
    // Nothing was read, which isn't the same as nothing being there.
    content = <Question id="unread" picture="warning" title="We couldn’t find your pay." help={trouble} actions={<Button label="Check again" large loading={payouts.loading} onClick={payouts.refresh} />} />
  } else if (!payday) {
    content = (
      <Question
        id="none"
        picture={money ? 'money' : 'scan'}
        title="No paydays yet."
        help={money ? MONEY_FIRST : 'Show your wallet code to your employer, so they can pay you.'}
        notice={setup}
        detail={money?.detail ?? (savedRole() === 'employer' && <span>Did you lock a payroll? It’s in <a className="sw-link" href="#/employer"><span>Pay your team</span></a>.</span>)}
        actions={(
          <>
            {money?.button}
            <Button label="Show my wallet code" icon={<QrCode />} tone={money ? 'quiet' : 'primary'} large onClick={() => setShowCode(true)} />
            {!money && <Button label="Check again" tone="quiet" large loading={payouts.loading} onClick={payouts.refresh} />}
          </>
        )}
      />
    )
  } else {
    paper = <PaydayList paydays={paydays} index={index} onPick={pick} total={totals(open)} />
    content = (
      <PaydayQuestion
        payday={payday}
        paydays={paydays}
        index={index}
        onPick={pick}
        now={now}
        notice={setup}
        receipt={payouts.receipt?.hash === payday.hash ? payouts.receipt : null}
        onConvert={setConverting}
        onSeeClaimed={() => setView('claimed')}
      />
    )
  }

  return (
    <Stage paper={paper}>
      <div className="stage-main">{bar}{content}</div>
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
    </Stage>
  )
}

const MONEY_TO_CLAIM = 'Your wallet is empty. It needs a little test money to claim with. It’s free.'
const totals = (open: Payout[]) => payoutTotals(open).map((total) => `${formatMoney(total.units)} ${total.assetCode}`).join(' and ')

function PaydayQuestion({ payday, paydays, index, onPick, now, notice, receipt, onConvert, onSeeClaimed }: {
  payday: Payday; paydays: Payday[]; index: number; onPick: (index: number) => void; now: Date; notice: ReactNode
  /** It was just claimed as PHPT, and this is what became of it. */
  receipt: ConversionReceipt | null
  onConvert: (payout: Payout) => void; onSeeClaimed: () => void
}) {
  const payouts = usePayouts()
  const due = useFeedbackDue()
  const { payout, at, status } = payday
  // The money comes before the claim, so the main button gets it first, however far off the payday is.
  const freeMoney = useFreeMoney({ why: MONEY_TO_CLAIM })
  const money = due || status === 'claimed' ? null : freeMoney
  const trouble = payouts.notice?.tone === 'error' ? payouts.notice : null
  const amount = `${formatMoney(payout.amount)} ${payout.assetCode}`
  const claiming = payouts.claimingId !== null
  const inFront = payouts.claimingId === payout.balanceId
  const busy = claiming || payouts.loading
  const convertible = !!conversionPair && supportsConversion({ balance_id: payout.balanceId, asset: payout.asset, amount: payout.amount, claimants: payout.claimants }, conversionPair)
  const waiting = paydays.findIndex((item, i) => i !== index && item.status === 'ready')
  const next = paydays.findIndex((item) => item.status !== 'claimed')
  const ahead = payouts.openPayouts.length
  const claim = useClaimRun(amount)
  const type = useDialType()
  const record = payday.hash ? payouts.history.find((item) => item.transactionHash === payday.hash) : undefined
  const converted = record?.asset === 'PHPT'
  // For the tester's folder, when they share their test.
  useEvidenceShot(converted ? 'Pay claimed as PHPT' : 'Pay claimed', status === 'claimed' && !claiming ? payday.hash : null, 1300)

  // The wheel can be rolled while a claim is on its way. Once it's in, that payday comes back for its stamp.
  const { claimingId, claimedHashes } = payouts
  const [followed, setFollowed] = useState(claimingId)
  const [arrived, setArrived] = useState<string | null>(null)
  if (followed !== claimingId) {
    setFollowed(claimingId)
    if (claimingId === null && followed && followed in claimedHashes) setArrived(followed)
  }
  useEffect(() => {
    const at = paydays.findIndex((item) => item.payout.balanceId === arrived)
    if (at !== -1) onPick(at)
  }, [arrived]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = status === 'claimed'
    ? 'It’s in your wallet.'
    : status === 'ready' ? 'It’s payday!' : `Payday is in ${countdownLabel(at!.getTime() - now.getTime())}.`
  const toCome = ahead ? `${totals(payouts.openPayouts)} still to come, over ${ahead} ${plural(ahead, 'payday')}.` : 'That’s everything for now.'
  /** The one thing to do about the payday in front. */
  const ask: { picture: PictureName; help: string } = due
    ? { picture: due.picture, help: due.help }
    : status === 'claimed' ? { picture: 'done', help: toCome }
      : money ? { picture: 'money', help: MONEY_FIRST }
        : status === 'ready' ? { picture: 'money', help: convertible ? 'Tap a button to get your pay.' : 'Tap the green button to get your pay.' }
          : { picture: 'lock', help: 'Your pay is safe. Come back on payday.' }

  const actions = status === 'claimed'
    ? next === -1
      ? <Button label="See what you’ve claimed" large tone="secondary" onClick={onSeeClaimed} />
      : <Button label="Next" large onClick={() => onPick(next)} />
    : money
      ? money.button
      : status === 'ready'
        ? (
          <>
            {/* Holding on this payday keeps it in front once it's claimed, for the stamp. */}
            {convertible && <Button label="Claim as PHPT" icon={<ArrowRightLeft />} large disabled={busy} onClick={() => { onPick(index); onConvert(payout) }} />}
            <Button
              label={convertible ? `Claim ${payout.assetCode} only` : `Claim ${amount}`}
              tone={convertible ? 'quiet' : 'payday'}
              large
              disabled={busy}
              onPointerEnter={payouts.getReady}
              onPointerDown={payouts.getReady}
              onFocus={payouts.getReady}
              onClick={() => { onPick(index); payouts.claim(payout) }}
            />
          </>
        )
        : (
          <>
            <Button label={`Claim ${payday.label.includes(':') ? 'at' : 'on'} ${payday.label}`} icon={<LockKeyhole />} tone="secondary" large disabled />
            {waiting !== -1 && <Button label={`${paydays[waiting].label} is ready to claim`} tone="quiet" large onClick={() => onPick(waiting)} />}
          </>
        )

  /** One thing at a time above the button, the one most in the way first. */
  const detail = () => {
    if (trouble) return <Trouble trigger={trouble} text={trouble.text} />
    if (money) return money.detail
    return (
      <span className="pay-detail">
        {status === 'claimed' ? `${amount} claimed${converted ? ` as ${record.amount ? `${formatMoney(record.amount)} ` : ''}PHPT` : ''}.` : at ? `${status === 'ready' ? 'Unlocked' : 'Unlocks'} ${formatDayTime(at)}.` : 'Ready whenever you are.'}
        <ExternalLink href={payday.hash ? explorer.transaction(payday.hash) : explorer.claimableBalance(payout.balanceId)} label={payday.hash ? 'See the receipt' : 'See it on Stellar'} small />
        {payday.hash && <FeedbackFormLink hash={payday.hash} kind="claim" />}
      </span>
    )
  }

  // The wheel makes way for a receipt, like it does after a lock, until they move on.
  if (receipt && !claiming) {
    return (
      <Question id="receipt" plain title={title} {...ask} notice={notice} actions={due?.button ?? actions}>
        <ConversionReceiptCard receipt={receipt} />
        <FeedbackFormLink hash={receipt.hash} kind="claim" className="feedback-form-link" />
      </Question>
    )
  }

  return (
    <Question
      id={claiming ? claim.stage : 'paydays'}
      title={claiming ? claim.title : title}
      help={claiming ? claim.help : ask.help}
      picture={claiming ? claim.picture : ask.picture}
      notice={claiming ? undefined : notice}
      plain={claiming && claim.guide !== null}
      steady={(claiming && !claim.guide) || status === 'claimed'}
      detail={claiming ? claim.detail : detail()}
      actions={claiming ? claim.actions : due?.button ?? actions}
    >
      {(claiming && claim.guide) || <Dial
        data-tour="pay-dial"
        label="Your paydays"
        options={paydays.map((item) => item.label)}
        index={index}
        onChange={onPick}
        onHold={claim.hold}
        spoken={`${payday.label}, ${amount}, ${status === 'ready' ? 'ready to claim' : status}`}
        {...type.dates}
        work={inFront ? claim.work : payout.balanceId === arrived ? 'done' : undefined}
        passage={claim.passage}
        braced={inFront && claim.braced}
        onPunch={() => { setArrived(null); thump() }}
      >
        <span key={`${payout.balanceId}${status}`} className={`pay-mark is-${status}`}>
          {status === 'claimed'
            ? <ClaimedStamp animate />
            : <>{status === 'ready' ? !inFront && <PingDot size={9} /> : <LockKeyhole size={16} />}{amount}</>}
        </span>
      </Dial>}
    </Question>
  )
}

/** What the screen says while a payday is on its way into the wallet, and where to say yes to it, in moving pictures. */
function useClaimRun(amount: string) {
  const payouts = usePayouts()
  const { session } = useWallet()
  const run = usePaymentRun(payouts.claimingId ? payouts.transactionPhase ?? 'preparing' : null)
  const wallet = session ? walletName(session.kind) : 'your wallet'
  const { balances } = useAccount()

  const words = (): { title: string; help: ReactNode; picture?: PictureName; detail?: ReactNode } => {
    switch (run.stage) {
      case 'idle': return { title: '', help: undefined }
      case 'preparing': return { title: 'Getting it ready.', picture: 'money', help: `Wait a moment. ${wallet} asks you soon.`, detail: '' }
      case 'approve': return {
        title: `Approve\u00a0it in\u00a0${wallet}.`,
        picture: 'tap',
        help: `This moves ${unbroken(amount)} into your wallet.`,
        detail: awaitingApproval('Nothing moves until you say yes.', run, session?.kind, balances),
      }
      case 'closing': return {
        title: 'It’s on its way to\u00a0you.',
        picture: 'money',
        help: run.late ? CLOSING_LATE : <>{CLOSING_HELP} <LedgerCloses passage={run.passage} /></>,
        detail: 'Nothing left to do. It lands by itself.',
      }
      case 'checking': return {
        title: 'Checking if it went in.',
        picture: 'warning',
        help: 'Keep this page open. We’re asking Stellar about your claim.',
        detail: 'A payday can only be claimed once, so nothing can go missing.',
      }
    }
  }
  const waiting = run.stage === 'approve' || run.stage === 'preparing'
  const actions = waiting && (
    <>
      {session?.kind === 'freighter-mobile' && varialIsHere() && (
        <Button label={`Open ${wallet}`} icon={<SquareArrowOutUpRight />} large onClick={() => openFreighter()} />
      )}
      <Button label="Cancel" tone="quiet" large onClick={payouts.stopClaiming} />
    </>
  )
  const guide = waiting ? approveGuide(session?.kind) : null
  return { ...run, guide, work: waiting ? 'waiting' as const : 'running' as const, actions, ...words() }
}
