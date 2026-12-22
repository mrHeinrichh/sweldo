import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { ChevronRight, Globe, LoaderCircle, PiggyBank, Puzzle, Smartphone, SquareArrowOutUpRight, X } from 'lucide-react'
import { freighterStoreName, freighterStoreUrl, insideVarial, isMobileBrowser, openFreighter, prepareConnection, properBrowser, unavailableReason, WALLET_KINDS, walletName, type WalletKind } from '../../lib/wallets'
import { FREE_XLM } from '../../lib/wallet-funds'
import { useAccount } from '../../state/account'
import { formatAmount } from '../../state/amount'
import { testSharing, useSharedTest } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { shortKey } from '../../ui/format'
import { AnimatedNotice } from '../../ui/Notice'
import { PayrollPaper, PunchSlot } from '../../ui/Paper'
import { Sheet } from '../../ui/Sheet'
import { ActivityProgress } from '../../ui/ActivityProgress'
import { ConnectActivityNote } from '../activity/ActivityLinks'
import { AgreeView } from '../sharing/AgreeView'
import './wallet.css'

/**
 * The wallet picker. Closes itself once a wallet connects, unless the wallet is new: then it offers the free
 * test money first. On Testnet builds that share tests, people agree before any of it.
 */
export function ConnectWalletSheet() {
  const wallet = useWallet()
  const asking = useSharedTest() === null && testSharing.required
  const pairing = wallet.connectingKind === 'freighter-mobile'
  const view = asking ? 'agree' : wallet.offersMoney ? 'new' : pairing ? 'pairing' : 'choices'
  // Once it worked the sheet slides away as it is, without the choices coming up again.
  const [last, setLast] = useState(view)
  if (wallet.sheetOpen && last !== view) setLast(view)
  const shown = wallet.sheetOpen ? view : last
  const [blocked, setBlocked] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  // The wallet that was picked is gone from the sheet, so what comes next takes the focus.
  useEffect(() => { if (wallet.offersMoney || pairing) content.current?.focus({ preventScroll: true }) }, [wallet.offersMoney, pairing])
  const agree = () => {
    const agreed = testSharing.agree()
    setBlocked(!agreed)
    // The button that was pressed is gone, so the wallet choices take the focus.
    if (agreed) content.current?.focus({ preventScroll: true })
  }
  return (
    <Sheet open={wallet.sheetOpen} onClose={wallet.closeSheet} label={asking ? 'Share your test' : wallet.offersMoney ? 'Get free test XLM' : 'Connect wallet'}>
      <div className="connect-content" ref={content} tabIndex={-1}>
        {shown === 'agree' && <AgreeView key="agree" blocked={blocked} onAgree={agree} onLeave={wallet.closeSheet} />}
        {shown === 'new' && <NewWalletView key="new" />}
        {shown === 'pairing' && <PairingView key="pairing" />}
        {shown === 'choices' && <WalletChoices key="choices" />}
      </div>
    </Sheet>
  )
}

const LOOKING = 'Looking at what it holds.'
/** Long enough to see the money land and read that it's ready. */
const READY_MS = 1800

/** A wallet Testnet has never heard of, right after it connects. Nothing works without a little XLM, and here it's free. */
function NewWalletView() {
  const wallet = useWallet()
  const account = useAccount()
  const { session, isNew, closeSheet } = wallet
  const ready = !isNew
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(closeSheet, READY_MS)
    return () => window.clearTimeout(timer)
  }, [ready, closeSheet])
  return (
    <div className="connect-view">
      <h2 className="t-title m0">{ready ? 'Your wallet is ready.' : 'This wallet is new.'}</h2>
      <p className="t-body-sm m0 connect-lede" role="status">
        {ready
          ? 'The test money is in. It has no real value.'
          : account.funding
            ? 'Stellar is adding your test money. It takes about 5 seconds.'
            : `It’s still empty, so it can’t pay anyone or claim pay. Get ${formatAmount(FREE_XLM)} test XLM for free. It has no real value.`}
      </p>
      <div className="new-wallet-slip">
        <PayrollPaper>
          <div className="new-wallet-line">
            <PunchSlot state={ready ? 'punched' : account.funding ? 'working' : 'locked'} />
            <span className="t-mono">{shortKey(session?.address ?? '', 5)}</span>
            <span key={ready ? 'in' : 'empty'} className={`new-wallet-amount ${ready ? 'is-in' : ''}`}>{formatAmount(Math.floor(account.balances?.xlm ?? 0))} XLM</span>
          </div>
        </PayrollPaper>
      </div>
      <AnimatedNotice data={!ready && account.error ? { tone: 'error', text: account.error } : null} />
      <div className="new-wallet-actions">
        {ready
          ? <Button key="main" label="Done" large expand onClick={closeSheet} />
          : <Button key="main" label="Get free test XLM" icon={<PiggyBank />} large expand loading={account.funding} onClick={account.fund} />}
        <Button label="Not now" tone="quiet" large expand className={ready ? 'is-gone' : ''} disabled={account.funding || ready} onClick={closeSheet} />
      </div>
    </div>
  )
}

/** Often enough that the request waiting for a tap is never an old one. */
const PREPARE_MS = 20_000

function WalletChoices() {
  const wallet = useWallet()
  const onPhone = isMobileBrowser()
  const kinds: WalletKind[] = onPhone
    ? ['freighter-mobile', 'xbull']
    : ['freighter-extension', 'freighter-mobile', 'xbull']
  useEffect(() => {
    prepareConnection()
    const timer = window.setInterval(prepareConnection, PREPARE_MS)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="connect-view">
      <h2 className="t-title m0">Connect wallet</h2>
      <p className="t-body-sm m0 connect-lede">Your wallet signs each transaction after you review it. Sweldo never sees your keys.</p>
      <AnimatedNotice data={wallet.problem} gap="top" />
      <div className="connect-options">
        {kinds.map((kind) => {
          const reason = unavailableReason(kind)
          const busy = wallet.connectingKind === kind
          const enabled = reason === null && wallet.connectingKind === null
          return (
            <button
              key={kind}
              type="button"
              className={`connect-option sw-interactive ${busy ? 'busy' : ''} ${reason ? 'unavailable' : ''}`}
              disabled={!enabled}
              onClick={() => wallet.connect(kind)}
            >
              <span className="connect-option-icon">{kind === 'freighter-extension' ? <Puzzle size={20} /> : kind === 'xbull' ? <Globe size={20} /> : <Smartphone size={20} />}</span>
              <span className="connect-option-text">
                <span className="t-subtitle">{WALLET_KINDS[kind].title}{kind === kinds[0] && <span className="wallet-recommended">Recommended</span>}</span>
                <span className="t-body-sm">{reason ?? (onPhone && kind === 'freighter-mobile' ? 'Opens by itself and asks to connect.' : WALLET_KINDS[kind].description)}</span>
              </span>
              {busy
                ? <LoaderCircle size={18} className="spin connect-option-spinner" />
                : reason === null && <ChevronRight size={24} className="connect-option-chevron" />}
            </button>
          )
        })}
      </div>
      {wallet.status === 'restoring' && <ActivityProgress title="Restoring your wallet connection" steps={['Find your wallet', 'Connected']} current={0} detail="Checking the wallet you used last time. You can also choose one here." />}
      {wallet.connectingKind && (
        <ActivityProgress
          title="Connecting your wallet"
          steps={['Wallet chosen', `Approve it in ${walletName(wallet.connectingKind)}`, 'Connected']}
          current={wallet.session ? 2 : 1}
          detail={wallet.session ? LOOKING : 'Your wallet is opening. Approve the connection, then come back here.'}
          approval={!wallet.session}
        />
      )}
      {wallet.status === 'connecting' && <Button label="Cancel connection" icon={<X />} tone="secondary" onClick={wallet.dismissPairing} />}
      <p className="t-body-sm m0 connect-get">
        <ExternalLink href={freighterStoreUrl()} label={`Get Varial on ${freighterStoreName()}`} className="connect-get-link" />
        <ExternalLink href="https://xbull.app" label="Get xBull" className="connect-get-link" />
      </p>
      <ConnectActivityNote />
    </div>
  )
}

/** An app that opens covers the page well within this. */
const OPENING_MS = 1500
/** An answer that's there already takes about a second after coming back. */
const BACK_MS = 4000

/**
 * What came of asking Varial to open. "stayed": the page kept the focus, so it didn't. Varial isn't installed, or
 * somebody said no to the phone's question. While that question is up the page has no focus, and nothing is decided
 * yet; it's back for a moment after a yes, too. "back": somebody was in Varial and has been back for a while, still
 * not connected.
 */
function useVisit(asked: string | null, tries: number) {
  const [seen, setSeen] = useState<{ ask: string; visit: 'stayed' | 'back' } | null>(null)
  const ask = `${asked} ${tries}`
  useEffect(() => {
    if (!asked) return
    let since = Date.now()
    let back = 0
    const staying = window.setInterval(() => {
      if (!document.hasFocus() || insideVarial()) since = Date.now()
      if (Date.now() - since < OPENING_MS) return
      window.clearInterval(staying)
      setSeen({ ask, visit: 'stayed' })
    }, 250)
    const moved = () => {
      window.clearInterval(staying)
      window.clearTimeout(back)
      setSeen(null)
      if (document.visibilityState === 'visible') back = window.setTimeout(() => setSeen({ ask, visit: 'back' }), BACK_MS)
    }
    document.addEventListener('visibilitychange', moved)
    return () => {
      window.clearInterval(staying)
      window.clearTimeout(back)
      document.removeEventListener('visibilitychange', moved)
    }
  }, [asked, ask])
  return seen?.ask === ask ? seen.visit : null
}

function whyNotOpened() {
  const browser = properBrowser()
  return browser
    ? `Varial can’t open from inside this app. Open ${window.location.host} in ${browser} and connect there.`
    : `Varial hasn’t opened. If it isn’t on this phone yet, get it from ${freighterStoreName()} first.`
}

/** Waiting for the Varial app: it opens by itself on a phone, and scans a code on a computer. */
function PairingView() {
  const { pairingLink: link, session, dismissPairing } = useWallet()
  const onPhone = isMobileBrowser()
  const [svg, setSvg] = useState('')
  // The links opened with the button. Opening the same one again is fine: Varial asks again.
  const [pressed, setPressed] = useState<string[]>([])
  const uri = link?.uri ?? null
  const opened = onPhone && link !== null && (link.opened || pressed.includes(link.uri))
  const visit = useVisit(opened ? uri : null, pressed.length)

  useEffect(() => {
    if (onPhone || !uri) return
    QRCode.toString(uri, { type: 'svg', margin: 0, errorCorrectionLevel: 'L', color: { dark: '#14213A', light: '#FFFFFF' } })
      .then(setSvg)
      .catch(() => setSvg(''))
  }, [onPhone, uri])

  const notConnected = `Not connected yet? If Varial said Wrong Network, switch it to Testnet in its Settings, then ${onPhone ? 'open it again' : 'scan again'}.`
  const detail = session ? LOOKING
    : !uri ? 'Getting the request ready. It takes a few seconds.'
      : visit === 'stayed' ? whyNotOpened()
        : visit === 'back' ? notConnected
          : !onPhone ? 'Keep this page open. It carries on by itself.'
            : opened ? 'Then come back here. This page carries on by itself.' : 'The request is ready. Open Varial to see it.'
  const help = session || !uri ? undefined : visit === 'stayed' || (onPhone && !opened) ? detail : notConnected

  return (
    <div className="connect-view">
      <h2 className="t-title m0">{onPhone ? 'Approve it in Varial' : 'Scan it with Varial'}</h2>
      <p className="t-body-sm m0 connect-lede">
        {onPhone
          ? 'Varial asks to connect Sweldo. Tap Connect.'
          : 'Open Varial on your phone, tap the scanner, and point it at this code. Then tap Connect.'}
      </p>
      {!onPhone && <div className="connect-qr" role="img" aria-label="Code for Varial to scan" aria-busy={!svg} dangerouslySetInnerHTML={{ __html: svg }} />}
      <ActivityProgress
        title="Connecting to Varial"
        steps={['Request ready', 'You tap Connect in Varial', 'Connected']}
        current={session ? 2 : uri ? 1 : 0}
        detail={detail}
        help={help}
        approval={uri !== null && !session}
      />
      <div className="connect-pairing-actions">
        {onPhone && (
          <Button
            label="Open Varial"
            icon={<SquareArrowOutUpRight />}
            large
            expand
            loading={!uri && !session}
            disabled={session !== null}
            onClick={() => { if (uri) { openFreighter(uri); setPressed((links) => [...links, uri]) } }}
          />
        )}
        <Button label="Back" tone="quiet" large expand disabled={session !== null} onClick={dismissPairing} />
      </div>
      {onPhone && <p className="t-body-sm m0 connect-get"><ExternalLink href={freighterStoreUrl()} label={`Get Varial on ${freighterStoreName()}`} className="connect-get-link" /></p>}
    </div>
  )
}
