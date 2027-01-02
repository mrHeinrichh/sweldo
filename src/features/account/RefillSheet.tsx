import { useEffect, useRef, useState, type ReactNode } from 'react'
import { refillFor, xlmForRefill, type RefillOffer } from '../../lib/refill'
import { refillAsset } from '../../lib/stellar'
import type { TransactionPhase } from '../../lib/transaction-progress'
import { canSpend, FREE_XLM, lowFundsTip, spendableXlm, type WalletBalances } from '../../lib/wallet-funds'
import { openFreighter, preloadWallet, varialIsHere, type WalletKind, type WalletState } from '../../lib/wallets'
import { walletName } from '../../lib/wallets/names'
import { useAccount } from '../../state/account'
import { formatAmount, formatMoney, formatUnits } from '../../state/amount'
import { conversionPair, TEST_ASSET } from '../../state/config'
import { useRefill } from '../../state/refill'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { awaitingApproval, CLOSING_HELP, CLOSING_LATE, usePaymentRun } from '../../ui/payment-run'
import { Sheet } from '../../ui/Sheet'
import { Trouble } from '../../ui/Trouble'
import { SheetHead } from '../conversion/SheetHead'
import { ApprovalInSheet, type RunWords } from '../wallet/ApprovalInSheet'
import { added, CANCELLED, whyNot, type Outcome } from './refill-words'
import './account.css'

/** "Cancel" comes up where the button was. The second half of a double tap isn't about it. */
const DOUBLE_TAP_MS = 600

/** The wallet's test money, and more of it. Whoever is short of it goes straight to the approval. */
export function RefillSheet() {
  const { session } = useWallet()
  const { asked, closeRefill } = useRefill()
  // It slides away with what was on it.
  const [shown, setShown] = useState(asked)
  if (asked && asked !== shown) setShown(asked)
  return (
    <Sheet open={asked !== null} onClose={closeRefill} label="Refill your wallet" maxWidth={480} dismissible={false}>
      {session && shown && <RefillContent key={session.address} session={session} get={shown.get} onClose={closeRefill} />}
    </Sheet>
  )
}

function RefillContent({ session, get, onClose }: { session: WalletState; get: bigint | null; onClose: () => void }) {
  const { address, kind } = session
  const account = useAccount()
  const { gives } = useRefill()
  const toast = useToast()
  /** The one that is being approved or on its way. */
  const [run, setRun] = useState<{ phase: TransactionPhase; units: bigint; offer: RefillOffer | null } | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Its window has to open right after the press, so its code is here before that.
  useEffect(() => preloadWallet(kind), [kind])

  const attempt = useRef<{ stop: AbortController; at: number } | null>(null)
  /** Stops waiting for the wallet. What it may still say is never sent. */
  const stop = () => { attempt.current?.stop.abort(); attempt.current = null }
  useEffect(() => stop, [])

  const add = async (missing: bigint) => {
    if (attempt.current || !TEST_ASSET) return
    const mine = { stop: new AbortController(), at: Date.now() }
    attempt.current = mine
    const units = refillFor(missing)
    const show = (next: Partial<{ phase: TransactionPhase; offer: RefillOffer }>) => {
      if (attempt.current === mine) setRun((was) => ({ phase: 'preparing', units, offer: null, ...was, ...next }))
    }
    setOutcome(null)
    show({})
    const got = added(formatUnits(units), TEST_ASSET.code)
    let result = got
    try {
      await refillAsset(address, TEST_ASSET, units, { onProgress: (phase) => show({ phase }), onOffer: (offer) => show({ offer }), signal: mine.stop.signal })
    } catch (error) {
      result = whyNot(error, lowFundsTip(kind, account.balances))
    }
    await account.refresh()
    // Whoever stopped waiting is somewhere else already.
    if (attempt.current !== mine) return
    attempt.current = null
    // The page that sent them here goes on by itself. Anything else is said where it can be tried again.
    if (get !== null && result === got) { toast(got.text); onClose(); return }
    setRun(null)
    setOutcome(result)
  }
  // Whoever is short of it has pressed the button for it already.
  useEffect(() => { if (get !== null) void add(get) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const fund = async () => {
    setOutcome(null)
    if (await account.fund()) setOutcome(added(formatAmount(FREE_XLM), 'XLM'))
  }
  const cancel = () => {
    if (attempt.current && Date.now() - attempt.current.at < DOUBLE_TAP_MS) return
    stop()
    setRun(null)
    if (get === null) setOutcome(CANCELLED)
    else onClose()
  }

  const content = useRef<HTMLDivElement>(null)
  const page = run ? 'run' : 'money'
  const turned = useRef(page)
  // The button that led here is gone, so the page takes its focus.
  useEffect(() => {
    if (turned.current === page) return
    turned.current = page
    content.current?.focus({ preventScroll: true })
  }, [page])

  return (
    <div className="conversion" ref={content} tabIndex={-1} key={page}>
      {run ? (
        <RefillRun
          {...run}
          kind={kind}
          balances={account.balances}
          onOpen={kind === 'freighter-mobile' && varialIsHere() ? () => openFreighter() : undefined}
          onCancel={cancel}
          onClose={() => { stop(); onClose() }}
        />
      ) : (
        <TestMoney {...account} gives={gives} outcome={outcome} onFund={() => { void fund() }} onAdd={() => { void add(0n) }} onAgain={account.refresh} onClose={onClose} />
      )}
    </div>
  )
}

/** What the wallet can spend of each, what it's for, and how to get more. */
export function TestMoney({ balances, needsFunding, funding, unanswered, error, gives, outcome, onFund, onAdd, onAgain, onClose }: {
  balances: WalletBalances | null
  needsFunding: boolean
  funding: boolean
  /** Stellar didn't say what the wallet holds. */
  unanswered: boolean
  /** Why no XLM came. */
  error: string | null
  /** Whether Stellar's test market has the test asset to give. */
  gives: boolean
  outcome: Outcome | null
  onFund: () => void
  onAdd: () => void
  onAgain: () => void
  onClose: () => void
}) {
  const known = balances !== null || needsFunding
  const has = (code: string, issuer: string | undefined) => (known ? balances?.held?.[`${code}:${issuer}`] ?? 0 : null)
  const full = balances !== null && balances.xlm >= FREE_XLM
  const affords = balances !== null && canSpend(balances, xlmForRefill(refillFor()))
  const code = TEST_ASSET?.code
  return (
    <>
      <SheetHead title="Refill your wallet" onClose={onClose} />
      <p className="conversion-lead">It’s free test money. It has no real value.</p>
      <ul className="refill">
        <Money
          code="XLM" amount={known ? (balances ? spendableXlm(balances) : 0) : null}
          why={`Every payment’s fee comes out of it.${full ? ' It’s full for now.' : ''}`}
          action={known && !full && <Button label="Get 10,000" aria-label="Get 10,000 test XLM" loading={funding} onClick={onFund} />}
        />
        {code && (
          <Money
            code={code} amount={has(code, TEST_ASSET?.issuer)}
            why={`Test dollars, to pay your team with.${!known ? '' : !affords ? ' Get XLM first.' : !gives ? ' There’s none to get right now.' : ''}`}
            action={gives && affords && <Button label="Get 10,000" aria-label={`Get 10,000 test ${code}`} onClick={onAdd} />}
          />
        )}
        {conversionPair && (
          <Money code="PHPT" amount={has('PHPT', conversionPair.destination.issuer)} why={`Test pesos. You get them on My pay, when you claim ${code} as PHPT.`} />
        )}
      </ul>
      <div className="refill-says">
        {outcome && !outcome.wrong ? <p role="status" ref={(line) => line?.scrollIntoView({ block: 'end' })}>{outcome.text}</p>
          : outcome ? <Trouble trigger={outcome} text={outcome.text} />
            : error ? <Trouble trigger={error} text={error} />
              : unanswered && <p>Stellar didn’t answer just now. <button type="button" className="sw-link funds-again" onClick={onAgain}>Check again</button></p>}
      </div>
    </>
  )
}

function Money({ code, amount, why, action }: { code: string; amount: number | null; why: string; action?: ReactNode }) {
  return (
    <li>
      <div>
        <strong>{amount === null ? code : `${formatMoney(amount)} ${code}`}</strong>
        <span>{why}</span>
      </div>
      {action}
    </li>
  )
}

/** From the button to Stellar's answer. */
export function RefillRun({ phase, units, offer, kind, balances, onOpen, onCancel, onClose }: {
  phase: TransactionPhase
  units: bigint
  offer: RefillOffer | null
  kind: WalletKind
  balances: WalletBalances | null
  onOpen?: () => void
  onCancel: () => void
  onClose: () => void
}) {
  const run = usePaymentRun(phase)
  const wallet = walletName(kind), code = TEST_ASSET?.code ?? 'USDC'
  const words: RunWords = {
    preparing: { title: 'Getting it ready.', help: `Wait a moment. ${wallet} asks you soon.`, detail: '' },
    approve: {
      title: `Approve\u00a0it in\u00a0${wallet}.`,
      help: `This puts ${formatUnits(units)}\u00a0${code} in your wallet${offer ? `, for about ${formatMoney(offer.asks)}\u00a0test\u00a0XLM` : ''}.`,
      detail: awaitingApproval('Nothing moves until you say yes.', run, kind, balances),
    },
    closing: { title: `Your ${code} is on its\u00a0way.`, help: 'Nothing left to do. It lands by itself.', detail: run.late ? CLOSING_LATE : CLOSING_HELP },
    checking: { title: 'Checking if it went in.', help: 'Stellar’s answer got lost on the way back.', detail: 'Keep this page open. We’re asking Stellar about it.' },
  }
  return <ApprovalInSheet name={`Getting free ${code}`} run={run} words={words} kind={kind} onOpen={onOpen} onCancel={onCancel} onClose={onClose} />
}
