import { useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { LoaderCircle, RotateCw, ScanLine, SquareArrowOutUpRight } from 'lucide-react'
import { freighterStoreName, freighterStoreUrl, insideVarial, isMobileBrowser, isPhone, openFreighter, properBrowser, type Ways } from '../../lib/wallets'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { shortKeyInWords } from '../../ui/format'
import { useOverdue } from '../../ui/hooks'
import { Trouble } from '../../ui/Trouble'
import { Guide } from './Guide'
import { SAY_YES, SAY_YES_ON_PHONE } from './shots'
import { WalletPage } from './WalletPage'

/** Past this, the line says what to do about the wait. */
const LONG_MS = 15_000

/** What is being waited for, and after a while what might be holding it up. */
export function Waiting({ children, late }: { children: string; late?: ReactNode }) {
  const long = useOverdue(children, LONG_MS)
  return <p className="wallet-waiting" role="status"><LoaderCircle className="spin" aria-hidden /><span>{(long && late) || children}</span></p>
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

/** Nothing opened. It's this app's fault, or Varial isn't there. */
function NotOpened({ trigger }: { trigger: unknown }) {
  const browser = properBrowser()
  return browser
    ? <Trouble trigger={trigger} title="Varial can’t open from inside this app." text={`Open ${window.location.host} in ${browser}, and connect there.`} />
    : <Trouble trigger={trigger} title="Varial didn’t open." text="If it isn’t on this phone yet, get it first."><ExternalLink href={freighterStoreUrl()} label={`Get Varial on ${freighterStoreName()}`} /></Trouble>
}

/** The code to scan. Its place is kept until it's there, and an old one is never shown. */
function Code({ uri }: { uri: string | null }) {
  const [drawn, setDrawn] = useState<{ uri: string; svg: string } | null>(null)
  useEffect(() => {
    if (!uri) return
    QRCode.toString(uri, { type: 'svg', margin: 0, errorCorrectionLevel: 'L', color: { dark: '#14213A', light: '#FFFFFF' } })
      .then((svg) => setDrawn({ uri, svg }))
      .catch(() => {})
  }, [uri])
  const svg = uri !== null && drawn?.uri === uri ? drawn.svg : ''
  return <div className="connect-qr on-paper" role="img" aria-label="Code for Varial to scan" aria-busy={!svg} dangerouslySetInnerHTML={{ __html: svg }} />
}

/** What went wrong with asking the phone. Whoever reads this sits at another screen than the one with the answer on it. */
function phoneSays({ address, trouble }: NonNullable<Ways['phone']>): { title: string; text: string } | null {
  switch (trouble) {
    case 'declined': return { title: 'You tapped Cancel in Varial.', text: 'If that was a mistake, ask again.' }
    case 'logged out': return { title: 'Varial is locked.', text: 'Open it on your phone and log in. Then ask again.' }
    case 'elsewhere': return { title: 'Varial has another wallet or network open.', text: `Switch it to ${shortKeyInWords(address)} on Test Net. Then ask again.` }
    case 'unreached': return { title: 'Your phone didn’t get it.', text: 'Ask again, or scan the code.' }
    case null: return null
  }
}

/** What was pressed goes away with what it did, so the sheet takes the focus. */
const keepFocus = (pressed: HTMLElement) => pressed.closest<HTMLElement>('.wallet-pages')?.focus({ preventScroll: true })

/**
 * Waiting for the Varial app. A phone that connected before is asked over that connection, and one that this page is
 * open on opens it from the tap. A code is there for every other phone: on its own on a computer, beside the button on
 * a tablet, and on a phone once somebody says theirs is another one.
 */
export function PairingView({ onNetwork }: { onNetwork: () => void }) {
  const { ways, session, forgetPhone } = useWallet()
  const phone = ways?.phone ?? null
  const link = ways?.link ?? null
  const code = ways?.code ?? null
  const onDevice = isMobileBrowser()
  const onPhone = isPhone()
  const [coded, setCoded] = useState(!onPhone)
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => { if (onPhone && coded) card.current?.scrollIntoView({ block: 'nearest' }) }, [onPhone, coded])
  // The links opened with the button. Opening the same one again is fine: Varial asks again.
  const [pressed, setPressed] = useState<string[]>([])
  const uri = link?.uri ?? null
  const opened = link !== null && (link.opened || pressed.includes(link.uri))
  const visit = useVisit(opened ? uri : null, pressed.length)
  const busy = session !== null

  const showNetwork = <button type="button" className="sw-link" onClick={onNetwork}><span>Show me how</span></button>
  const wrongNetwork = (trigger: unknown) => (
    <Trouble trigger={trigger} title="Not connected yet." text="Did Varial say Wrong Network? Switch it to Test Net first.">{showNetwork}</Trouble>
  )
  const waiting = (words: string, late?: ReactNode) => <Waiting late={busy ? undefined : late}>{busy ? 'Connected. Looking at what it holds.' : words}</Waiting>

  // The code is all there is to look at when Varial is on a phone this page has never met.
  if (!phone && !onDevice) {
    return (
      <WalletPage title="Scan this with Varial." picture="scan">
        <div className="wallet-scan">
          <Code uri={code} />
          <ol className="wallet-list">
            <li>Open <b>Varial</b> on your phone.</li>
            <li>Tap the <ScanLine aria-label="scan" /> <b>scan</b> icon at the top right.</li>
            <li>Point your phone at this code.</li>
            <li>Tap the <b>white button</b> in Varial.</li>
          </ol>
        </div>
        {waiting(code ? 'Waiting for your phone.' : 'Getting the code ready.')}
        <div className="wallet-others"><button type="button" className="sw-link" onClick={onNetwork}><span>Varial says Wrong Network</span></button></div>
      </WalletPage>
    )
  }

  const says = phone && phoneSays(phone)
  const warning = busy ? null
    : says ? <Trouble trigger={phone} title={says.title} text={says.text}>{phone?.trouble === 'elsewhere' && showNetwork}</Trouble>
      : visit === 'stayed' ? <NotOpened trigger={pressed.length} />
        : visit === 'back' ? wrongNetwork(pressed.length)
          : null
  const nothingThere = phone
    ? <>Nothing there? Open {shortKeyInWords(phone.address)} in Varial, on Test Net. {showNetwork}</>
    : <>Did Varial say Wrong Network? {showNetwork}</>
  return (
    <WalletPage
      title={onDevice ? 'Say yes in Varial.' : 'Say yes on your phone.'}
      warning={warning}
      actions={(
        <>
          {onDevice && (
            <Button
              label="Open Varial"
              icon={<SquareArrowOutUpRight />}
              tone={phone?.trouble ? 'secondary' : 'primary'}
              large
              loading={!uri && !busy}
              disabled={busy}
              onClick={() => { if (uri) { openFreighter(uri); setPressed((links) => [...links, uri]) } }}
            />
          )}
          {phone?.trouble && <Button label="Ask again" icon={<RotateCw />} large onClick={(event) => { keepFocus(event.currentTarget); ways?.askAgain() }} />}
        </>
      )}
    >
      <Guide shots={onDevice ? SAY_YES : SAY_YES_ON_PHONE} label="How to say yes in Varial" />
      {!warning && waiting(phone && !phone.sent ? 'Sending it to your phone.' : link || phone ? 'Waiting for your yes in Varial.' : 'Getting it ready.', nothingThere)}
      {coded && (
        <div className="connect-code" ref={card}>
          <Code uri={code} />
          <div className="connect-code-text">
            <span className="t-subtitle">{phone ? 'Is it another phone?' : onPhone ? 'Is Varial on another phone?' : 'Is Varial on your phone?'}</span>
            <span>Scan this code with it{phone ? ' instead' : ''}.</span>
            {phone && <button type="button" className="sw-link" disabled={busy} onClick={(event) => { keepFocus(event.currentTarget); forgetPhone() }}><span>Forget this phone</span></button>}
          </div>
        </div>
      )}
      {!coded && (
        <div className="wallet-others">
          <button type="button" className="sw-link" onClick={(event) => { keepFocus(event.currentTarget); setCoded(true); ways?.showCode() }}><span>Varial is on another phone</span></button>
        </div>
      )}
    </WalletPage>
  )
}
