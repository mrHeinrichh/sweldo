import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { ChevronRight, Copy, Globe, LoaderCircle, Puzzle, Smartphone, SquareArrowOutUpRight, X } from 'lucide-react'
import { freighterStoreName, freighterStoreUrl, isMobileBrowser, openFreighter, unavailableReason, WALLET_KINDS, walletName, type WalletKind } from '../../lib/wallets'
import { testSharing, useSharedTest } from '../../state/sharing'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { Sheet } from '../../ui/Sheet'
import { ActivityProgress } from '../../ui/ActivityProgress'
import { ConnectActivityNote } from '../activity/ActivityLinks'
import { AgreeView } from '../sharing/AgreeView'
import './wallet.css'

/** The wallet picker. Closes itself once a wallet connects. On Testnet builds that share tests, people agree first. */
export function ConnectWalletSheet() {
  const wallet = useWallet()
  const asking = useSharedTest() === null && testSharing.required
  const [blocked, setBlocked] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  const agree = () => {
    const agreed = testSharing.agree()
    setBlocked(!agreed)
    // The button that was pressed is gone, so the wallet choices take the focus.
    if (agreed) content.current?.focus({ preventScroll: true })
  }
  return (
    <Sheet open={wallet.sheetOpen} onClose={wallet.closeSheet} label={asking ? 'Share your test' : 'Connect wallet'}>
      <div className="connect-content" ref={content} tabIndex={-1}>
        {asking
          ? <AgreeView key="agree" blocked={blocked} onAgree={agree} onLeave={wallet.closeSheet} />
          : wallet.pairingUri
            ? <PairingView key={wallet.pairingUri} uri={wallet.pairingUri} />
            : <WalletChoices key="choices" />}
      </div>
    </Sheet>
  )
}

function WalletChoices() {
  const wallet = useWallet()
  const kinds: WalletKind[] = isMobileBrowser()
    ? ['freighter-mobile', 'xbull']
    : ['freighter-extension', 'freighter-mobile', 'xbull']
  return (
    <div className="connect-view">
      <h2 className="t-title m0">Connect wallet</h2>
      <p className="t-body-sm m0 connect-lede">Your wallet signs each transaction after you review it. Sweldo never sees your keys.</p>
      <div className="connect-options">
        {kinds.map((kind) => {
          const reason = unavailableReason(kind)
          const busy = wallet.connectingKind === kind
          const enabled = reason === null && wallet.status !== 'connecting'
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
                <span className="t-body-sm">{reason ?? WALLET_KINDS[kind].description}</span>
              </span>
              {busy
                ? <LoaderCircle size={18} className="spin connect-option-spinner" />
                : reason === null && <ChevronRight size={24} className="connect-option-chevron" />}
            </button>
          )
        })}
      </div>
      {wallet.status === 'restoring' && <ActivityProgress title="Restoring your wallet connection" steps={['Find your wallet', 'Connected']} current={0} detail="Checking the wallet you used last time. You can also choose one here." />}
      {wallet.status === 'connecting' && <ActivityProgress title="Connecting your wallet" steps={['Wallet chosen', `Approve it in ${wallet.connectingKind ? walletName(wallet.connectingKind) : 'your wallet'}`, 'Connected']} current={1} detail="Your wallet is opening. Approve the connection, then come back here." approval />}
      {wallet.status === 'connecting' && <Button label="Cancel connection" icon={<X />} tone="secondary" onClick={wallet.dismissPairing} />}
      <p className="t-body-sm m0 connect-get">
        <ExternalLink href={freighterStoreUrl()} label={`Get Varial on ${freighterStoreName()}`} className="connect-get-link" />
        <ExternalLink href="https://xbull.app" label="Get xBull" className="connect-get-link" />
      </p>
      <ConnectActivityNote />
    </div>
  )
}

/** WalletConnect pairing: a QR code for Varial on another device, plus a direct link on phones. */
function PairingView({ uri }: { uri: string }) {
  const wallet = useWallet()
  const toast = useToast()
  const onPhone = isMobileBrowser()
  const [svg, setSvg] = useState('')

  // On a phone, hand straight over to Varial (or its store page if it isn't installed).
  useEffect(() => { if (onPhone) openFreighter(uri) }, [onPhone, uri])

  useEffect(() => {
    QRCode.toString(uri, { type: 'svg', margin: 0, errorCorrectionLevel: 'L', color: { dark: '#14213A', light: '#FFFFFF' } })
      .then(setSvg)
      .catch(() => setSvg(''))
  }, [uri])

  return (
    <div className="connect-view">
      <h2 className="t-title m0">Approve in Varial</h2>
      <p className="t-body-sm m0 connect-lede">
        {onPhone
          ? `Varial should open with a connection request. If it isn't installed, you'll go to ${freighterStoreName()} to get it.`
          : 'Open Varial on your phone, tap the scanner, and point it at this code. Then approve the connection on Testnet.'}
      </p>
      {/* On a phone the link opens Varial directly; the code is for scanning from another device. */}
      {!onPhone && <div className="connect-qr" role="img" aria-label="WalletConnect pairing code" dangerouslySetInnerHTML={{ __html: svg }} />}
      <ActivityProgress title="Connecting to Varial" steps={['Link ready', 'Approve it in Varial', 'Connected']} current={1} detail={onPhone ? 'Varial is opening. Approve the connection, then return to this page. We will check for your approval automatically.' : 'Connection link created. Scan the code in Varial and approve the connection.'} approval />
      <div className="connect-actions">
        <Button
          label="Copy link"
          icon={<Copy />}
          tone="quiet"
          onClick={async () => {
            try { await navigator.clipboard.writeText(uri); toast('Pairing link copied.') } catch { toast('Copy is unavailable here. Select the text instead.') }
          }}
        />
        {onPhone && <Button label="Open Varial" icon={<SquareArrowOutUpRight />} onClick={() => openFreighter(uri)} />}
        <Button label="Back" tone="secondary" onClick={wallet.dismissPairing} />
      </div>
    </div>
  )
}
