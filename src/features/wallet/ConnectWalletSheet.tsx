import { useEffect, useRef, useState } from 'react'
import { SquareArrowOutUpRight } from 'lucide-react'
import { freighterStoreUrl, isMobileBrowser, openFreighter, prepareConnection, unavailableReason, walletName } from '../../lib/wallets'
import { testSharing, useSharedTest } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { shortKeyInWords } from '../../ui/format'
import { useOverdue, useWide } from '../../ui/hooks'
import { PictureChoice } from '../../ui/Picture'
import { Sheet } from '../../ui/Sheet'
import { Trouble } from '../../ui/Trouble'
import { ConnectActivityNote } from '../activity/ActivityLinks'
import { AgreeView } from '../sharing/AgreeView'
import { Guide } from './Guide'
import { NewWalletView } from './NewWalletView'
import { PairingView, Waiting } from './PairingView'
import { sheetView, type Page, type View } from './sheet-view'
import { GET_VARIAL, SAY_YES, SAY_YES_IN_BROWSER, TO_TEST_NET, TO_TEST_NET_IN_BROWSER } from './shots'
import { WalletBar, WalletPage } from './WalletPage'
import './wallet.css'

/** Often enough that the request waiting for a tap is never an old one. */
const PREPARE_MS = 20_000
/** With fast internet the next page is there before this one could be read. */
const SLOW_MS = 1200

const LABELS: Record<View, string> = {
  agree: 'Share your test', ask: 'Connect wallet', get: 'Get Varial', network: 'Switch Varial to Test Net', open: 'Connect Varial',
  pairing: 'Approve it in Varial', waiting: 'Approve it in your wallet', switch: 'Switch to Test Net', connected: 'Connected', new: 'Get free test money',
}
/** Which wallet, its network, and the yes. */
const STEP: Partial<Record<View, number>> = { ask: 1, get: 1, network: 2, switch: 2, open: 3, pairing: 3, waiting: 3 }

/**
 * Connecting a wallet, one thing to do at a time and each shown in moving pictures: which wallet, how to put it on Test
 * Net, and the yes. It closes by itself once a wallet is connected, unless there's more to do: another network to
 * leave, or a new wallet to put free test money in. On Testnet builds that share tests, people agree before any of it.
 */
export function ConnectWalletSheet() {
  const wallet = useWallet()
  const wide = useWide()
  const { sheetOpen, session, phone, connectingKind, looking, offersMoney } = wallet
  const slow = useOverdue(String(looking), SLOW_MS)
  const asking = useSharedTest() === null && testSharing.required
  const elsewhere = session !== null && !session.onTestnet
  // Where somebody is, until they close it. A phone that has been connected before knows the way.
  const [page, setPage] = useState<Page | null>(null)
  const [opened, setOpened] = useState(sheetOpen)
  if (opened !== sheetOpen) { setOpened(sheetOpen); if (sheetOpen) setPage(null) }
  const start: Page = phone && isMobileBrowser() ? 'open' : 'ask'
  const view = sheetView({ asking, looking, slow, connectingKind, offersMoney, page, elsewhere, start })
  // Once it worked the sheet slides away as it is, without another page coming up.
  const [last, setLast] = useState(view)
  if (sheetOpen && last !== view) setLast(view)
  const shown = sheetOpen ? view : last

  const [blocked, setBlocked] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  // A page starts at its top, and takes the focus of the button that opened it.
  const turned = useRef(shown)
  useEffect(() => {
    if (turned.current === shown) return
    turned.current = shown
    content.current?.focus({ preventScroll: true })
    content.current?.closest('.sw-sheet')?.scrollTo(0, 0)
  }, [shown])

  // On a phone Varial has to open right from the tap, so its request is ready before anybody gets to the button.
  const choosing = sheetOpen && !asking && connectingKind === null && session === null
  useEffect(() => {
    if (!choosing) return
    prepareConnection()
    const timer = window.setInterval(prepareConnection, PREPARE_MS)
    return () => window.clearInterval(timer)
  }, [choosing])

  const back: Partial<Record<View, () => void>> = {
    get: () => setPage('ask'),
    network: () => setPage('ask'),
    open: () => setPage(phone ? 'ask' : 'network'),
    pairing: session ? undefined : wallet.dismissPairing,
    waiting: session ? undefined : wallet.dismissPairing,
  }
  return (
    <Sheet
      open={sheetOpen} onClose={wallet.closeSheet} label={LABELS[shown]} maxWidth={shown === 'agree' || shown === 'connected' || shown === 'new' ? 480 : 780}
      bar={<WalletBar step={STEP[shown]} of={3} onBack={back[shown]} onClose={wallet.closeSheet} />}
    >
      <div className="wallet-pages" ref={content} tabIndex={-1} key={shown}>
        {shown === 'agree' && <AgreeView blocked={blocked} onAgree={() => setBlocked(!testSharing.agree())} onLeave={wallet.closeSheet} />}
        {shown === 'ask' && <AskPage go={setPage} />}
        {shown === 'get' && <GetPage go={setPage} />}
        {shown === 'network' && <NetworkPage go={setPage} />}
        {shown === 'open' && <OpenPage go={setPage} />}
        {shown === 'pairing' && <PairingView onNetwork={() => { wallet.dismissPairing(); setPage('network') }} />}
        {shown === 'waiting' && <WaitingPage wide={wide} />}
        {shown === 'switch' && <SwitchPage go={setPage} />}
        {shown === 'connected' && <ConnectedPage />}
        {shown === 'new' && <NewWalletView />}
      </div>
    </Sheet>
  )
}

type Turn = { go: (page: Page) => void }

/** Why the last try didn't connect. */
function LastProblem() {
  const { problem } = useWallet()
  return problem && (
    <Trouble trigger={problem} text={problem.text}>
      {problem.link && <ExternalLink href={problem.link} label={problem.linkLabel ?? 'Get Varial'} />}
    </Trouble>
  )
}

/** Which wallet: in words for somebody who may never have had one. */
function AskPage({ go }: Turn) {
  const wallet = useWallet()
  const onDevice = isMobileBrowser()
  const { phone } = wallet
  const noApp = unavailableReason('freighter-mobile')
  const app = () => (phone && !onDevice ? wallet.connect('freighter-mobile') : go(phone ? 'open' : 'network'))
  return (
    <WalletPage
      title={onDevice ? 'Do you have the Varial app?' : 'Where is your Varial wallet?'}
      help={onDevice ? 'Varial is a free wallet app. Tap your answer.' : 'Varial is a free wallet. Click your answer.'}
      warning={wallet.problem && <LastProblem />}
    >
      <div className="picture-choices">
        <PictureChoice
          picture="phone" label={onDevice ? 'Yes, I have it' : 'On my phone'}
          note={noApp ?? (phone ? `Asks your phone, ${shortKeyInWords(phone.address)}.` : undefined)} disabled={noApp !== null} onClick={app}
        />
        {onDevice
          ? <PictureChoice picture="download" label="No, not yet" onClick={() => go('get')} />
          : <PictureChoice picture="browser" label="In this browser" onClick={() => wallet.connect('freighter-extension')} />}
      </div>
      {wallet.status === 'restoring' && <Waiting>Checking the wallet you used last time.</Waiting>}
      <div className="wallet-others">
        {!onDevice && <button type="button" className="sw-link" onClick={() => go('get')}><span>I don’t have a wallet yet</span></button>}
        <button type="button" className="sw-link" onClick={() => wallet.connect('xbull')}><span>I use xBull</span></button>
      </div>
      <ConnectActivityNote />
    </WalletPage>
  )
}

function GetPage({ go }: Turn) {
  const onDevice = isMobileBrowser()
  return (
    <WalletPage
      title="Get the Varial app."
      actions={(
        <>
          <Button label="Get Varial" icon={<SquareArrowOutUpRight />} tone="secondary" large onClick={() => window.open(freighterStoreUrl(), '_blank', 'noopener,noreferrer')} />
          <Button label="Next" large onClick={() => go(onDevice ? 'network' : 'ask')} />
        </>
      )}
    >
      <Guide shots={GET_VARIAL} label="How to make a wallet in Varial" />
    </WalletPage>
  )
}

/** A new Varial is on Main Net, and turns Sweldo down there. So this comes first, and not after it has gone wrong. */
function NetworkPage({ go }: Turn) {
  const wallet = useWallet()
  const onDevice = isMobileBrowser()
  return (
    <WalletPage
      title="Switch Varial to Test Net."
      help="Test Net uses free test money, not real money."
      warning={!onDevice && wallet.problem && <LastProblem />}
      actions={(
        <>
          {onDevice && <Button label="Open Varial" icon={<SquareArrowOutUpRight />} tone="secondary" large onClick={() => openFreighter()} />}
          <Button label="Next" large onClick={() => (onDevice ? go('open') : wallet.connect('freighter-mobile'))} />
        </>
      )}
    >
      <Guide shots={TO_TEST_NET} label="How to switch Varial to Test Net" />
    </WalletPage>
  )
}

/** On a phone, the tap that opens Varial. */
function OpenPage({ go }: Turn) {
  const wallet = useWallet()
  return (
    <WalletPage
      title="Connect Varial."
      help={wallet.phone ? `Your wallet is ${shortKeyInWords(wallet.phone.address)}.` : undefined}
      warning={wallet.problem && <LastProblem />}
      actions={<Button label="Open Varial" icon={<SquareArrowOutUpRight />} large onClick={() => wallet.connect('freighter-mobile')} />}
    >
      <Guide shots={SAY_YES} label="How to say yes in Varial" />
      <div className="wallet-others">
        <button type="button" className="sw-link" onClick={() => go(wallet.phone ? 'ask' : 'network')}><span>{wallet.phone ? 'Use another wallet' : 'Show me Test Net again'}</span></button>
      </div>
    </WalletPage>
  )
}

/** A wallet in this browser has been asked, and its own window is waiting for a yes. */
function WaitingPage({ wide }: { wide: boolean }) {
  const { connectingKind, session, dismissPairing } = useWallet()
  // The page slides away with the answer still on it.
  const [kind] = useState(connectingKind)
  const name = walletName(kind ?? 'freighter-extension')
  const varial = kind === 'freighter-extension'
  return (
    <WalletPage
      title={`Say yes in ${name}.`}
      help={varial ? undefined : `${name} opens in a window of its own. Choose Testnet, then ${wide ? 'click' : 'tap'} Connect.`}
      picture={varial ? undefined : 'globe'}
      bare={!varial}
      actions={<Button label="Cancel" tone="quiet" large disabled={session !== null} onClick={dismissPairing} />}
    >
      {varial && <Guide shots={SAY_YES_IN_BROWSER} device="window" label="How to say yes in Varial" />}
      <Waiting late={`Nothing there? Look for ${name}’s window behind this one, and unlock it.`}>{session ? 'Connected. Looking at what it holds.' : `Waiting for your yes in ${name}.`}</Waiting>
    </WalletPage>
  )
}

/** Connected, but where the money is real. The page sees the change by itself when it's Varial in this browser. */
function SwitchPage({ go }: Turn) {
  const wallet = useWallet()
  const { session, recheck } = wallet
  const [tries, setTries] = useState(0)
  const [checking, setChecking] = useState(false)
  const kind = session?.kind ?? 'freighter-extension'
  const name = walletName(kind)
  const next = async () => {
    // Only Varial's extension can be looked at again without asking anybody.
    if (kind !== 'freighter-extension') { wallet.connect(kind); return }
    setChecking(true)
    const done = await recheck().catch(() => false)
    setChecking(false)
    if (!done) setTries((count) => count + 1)
  }
  return (
    <WalletPage
      title={`Switch ${name} to Test Net.`}
      help={`Your ${name} is on ${session?.network === 'PUBLIC' ? 'Main Net, where money is real' : 'another network'}. Sweldo uses free test money.`}
      picture={kind === 'xbull' ? 'switch' : undefined}
      warning={tries > 0 && <Trouble trigger={tries} title={`${name} isn’t on Test Net yet.`} text={`Do the steps above, then ${isMobileBrowser() ? 'tap' : 'click'} Next.`} />}
      actions={<Button label="Next" large loading={checking} onClick={() => { void next() }} />}
    >
      {kind === 'xbull'
        ? <ol className="wallet-list"><li>Open <b>xBull</b>.</li><li>In its settings, change the network to <b>Testnet</b>.</li><li>Come back here.</li></ol>
        : <Guide shots={kind === 'freighter-extension' ? TO_TEST_NET_IN_BROWSER : TO_TEST_NET} device={kind === 'freighter-extension' ? 'window' : 'phone'} label={`How to switch ${name} to Test Net`} />}
      <div className="wallet-others"><button type="button" className="sw-link" onClick={() => go('ask')}><span>Use another wallet</span></button></div>
    </WalletPage>
  )
}

/** It worked, and there's nothing to do but wait: what's in the wallet decides what comes next. */
function ConnectedPage() {
  const { connectingKind, session } = useWallet()
  // The page slides away saying what it said.
  const [switched] = useState(connectingKind === null)
  return (
    <WalletPage title={switched ? `${walletName(session?.kind ?? 'freighter-extension')} is on Test Net.` : 'You’re connected.'} help="Nothing to do here. It goes on by itself." picture="done" bare>
      <Waiting>Looking at what your wallet holds.</Waiting>
    </WalletPage>
  )
}
