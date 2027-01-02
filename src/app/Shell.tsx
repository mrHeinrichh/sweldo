import { useEffect, useRef, type ReactNode } from 'react'
import { Compass } from 'lucide-react'
import { RefillSheet } from '../features/account/RefillSheet'
import { ActivityLogLink } from '../features/activity/ActivityLinks'
import { isFeedbackFlow, isReplayPath } from '../features/sharing/steps'
import { useTour } from '../features/tour/tour'
import { ConnectWalletSheet } from '../features/wallet/ConnectWalletSheet'
import { WalletButton } from '../features/wallet/WalletButton'
import { config, explorer, hasRegistry } from '../state/config'
import { setDarkMode, useDarkMode } from '../state/theme'
import { useWallet } from '../state/wallet'
import { Button } from '../ui/Button'
import { ExternalLink } from '../ui/ExternalLink'
import { shortKey } from '../ui/format'
import { useUp, useWide } from '../ui/hooks'
import { ContentWidth } from '../ui/Layout'
import { SweldoLogo } from '../ui/Logo'
import { PingDot } from '../ui/Motion'
import { Collapse } from '../ui/Notice'
import { Picture } from '../ui/Picture'
import { ACTIVITY_PATH, isPayrollFlow, navigate, routeFor, ROUTES, useLocation } from './router'
import './shell.css'

/** Frame shared by every destination: top bar, network warning, navigation. */
export function Shell({ children }: { children: ReactNode }) {
  const path = useLocation()
  const wide = useWide()
  const sm = useUp('sm')
  // The activity log and the feedback belong to none of the three destinations.
  const current = path === ACTIVITY_PATH || isFeedbackFlow(path) || isReplayPath(path) ? null : routeFor(path)
  const scroller = useRef<HTMLElement>(null)
  // A set of questions is one page, full screen on phones.
  const flow = isPayrollFlow(path) ? 'payroll' : isFeedbackFlow(path) ? 'feedback' : null

  // Each destination starts at its top, as each Flutter page has its own scroll.
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [path])

  return (
    <div className={`shell ${flow && !wide ? 'is-asking' : ''}`}>
      <header className="top-bar">
        <ContentWidth className="top-bar-row">
          <SweldoLogo compact={!sm} onClick={() => navigate('/')} />
          {wide && (
            <nav className="top-nav" aria-label="Main">
              {ROUTES.map((route) => {
                const Icon = route.icon
                const selected = route === current
                return (
                  <a
                    key={route.path}
                    href={`#${route.path}`}
                    className={`top-nav-item ${selected ? 'selected' : ''}`}
                    aria-current={selected ? 'page' : undefined}
                  >
                    <span className="top-nav-pill"><Icon size={17} /><span>{route.label}</span></span>
                    <span className="top-nav-underline" aria-hidden />
                  </a>
                )
              })}
            </nav>
          )}
          <span className="top-bar-spacer" />
          <NetworkChip compact={!sm} />
          <GuideButton compact={!wide} />
          <span data-tour="connect" className="top-bar-wallet"><WalletButton /></span>
        </ContentWidth>
      </header>
      <WrongNetworkBanner />
      <main className="shell-main" ref={scroller}>
        {/* The wheel keeps turning between the questions of one set. */}
        <div className="page-transition" key={flow ?? path}>{children}</div>
      </main>
      {!wide && !flow && <BottomNav currentPath={current?.path} />}
      <ConnectWalletSheet />
      <RefillSheet />
    </div>
  )
}

/** "Testnet" with a live dot; just the dot on phones, where the bar is tight. */
function NetworkChip({ compact }: { compact: boolean }) {
  return (
    <span className={`network-chip ${compact ? 'compact' : ''}`} title="Sweldo uses Stellar Testnet. Test money has no real value." aria-label={compact ? 'Testnet' : undefined}>
      <PingDot size={7} />
      {!compact && 'Testnet'}
    </span>
  )
}

function GuideButton({ compact }: { compact: boolean }) {
  const tour = useTour()
  return (
    <button type="button" className={`guide-button sw-interactive ${compact ? 'compact' : ''}`} onClick={tour.start} title="Show me around" aria-label="Open the guide">
      <Compass size={16} />
      {!compact && <span>Guide</span>}
    </button>
  )
}

/** On every page while the wallet is on real money's network, with the way to put it right. */
function WrongNetworkBanner() {
  const { session, openSheet } = useWallet()
  const show = !!session && !session.onTestnet
  return (
    <Collapse open={show}>
      <div className="wrong-network">
        <ContentWidth className="wrong-network-row">
          <Picture name="warning" size={36} />
          <p><strong>Your wallet is on {session?.network === 'PUBLIC' ? 'Main Net' : 'another network'}.</strong> Switch it to Test Net.</p>
          <Button label="Show me how" tone="secondary" onClick={openSheet} />
        </ContentWidth>
      </div>
    </Collapse>
  )
}

function BottomNav({ currentPath }: { currentPath?: string }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {ROUTES.map((route) => {
        const Icon = route.icon
        const selected = route.path === currentPath
        return (
          <a key={route.path} href={`#${route.path}`} className={`bottom-nav-item ${selected ? 'selected' : ''}`} aria-current={selected ? 'page' : undefined}>
            <span className="bottom-nav-indicator"><Icon size={24} /></span>
            <span className="bottom-nav-label">{route.label}</span>
          </a>
        )
      })}
    </nav>
  )
}

/** A scrolling destination with an optional page title and the footer. `bleed` lets the page reach both edges. */
export function PageFrame({ title, description, bleed, children }: { title?: string; description?: string; bleed?: boolean; children: ReactNode }) {
  return (
    <div className={`page-frame ${bleed ? 'is-bleed' : ''}`}>
      <ContentWidth className="page-frame-body" flush={bleed}>
        {title && (
          <header className="page-frame-header">
            <h1 className="page-title m0">{title}</h1>
            {description && <p className="t-body t-muted m0 page-description">{description}</p>}
          </header>
        )}
        {children}
      </ContentWidth>
      <Footer />
    </div>
  )
}

function Footer() {
  const { session } = useWallet()
  const dark = useDarkMode()
  return (
    <footer className="footer">
      <ContentWidth className="footer-row">
        <SweldoLogo compact />
        <span className="t-body-sm">Payroll that keeps its promise. Built on Stellar Testnet.</span>
        <ExternalLink href={explorer.home} label="Stellar Expert" className="footer-link" />
        {hasRegistry && (
          <ExternalLink href={explorer.contract(config.registryContractId)} label={`Payroll registry ${shortKey(config.registryContractId, 4)}`} className="footer-link" />
        )}
        <ActivityLogLink />
        {/* The switch is in the wallet menu, which goes with the wallet. Nobody is left in the dark without a way out. */}
        {dark && !session && <button type="button" className="sw-link footer-link" onClick={() => setDarkMode(false)}><span>Turn off dark mode</span></button>}
      </ContentWidth>
      {/* Required wherever Stellar's name or logo is used: stellar.org/brand-policy */}
      <ContentWidth className="footer-legal">
        <p>“Stellar” is a trademark of the Stellar Development Foundation. All rights reserved.</p>
        <p>This is independent software, not affiliated with, sponsored or endorsed by the Stellar Development Foundation. Other names and logos belong to their owners.</p>
      </ContentWidth>
    </footer>
  )
}
