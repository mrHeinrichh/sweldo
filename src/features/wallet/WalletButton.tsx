import { useState } from 'react'
import { Wallet } from 'lucide-react'
import { ACTIVITY_PATH, navigate } from '../../app/router'
import { useAccount } from '../../state/account'
import { useActivityLog } from '../../state/activity'
import { explorer } from '../../state/config'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { WALLET_KINDS } from '../../lib/wallets'
import { Button } from '../../ui/Button'
import { shortKey } from '../../ui/format'
import { useWide } from '../../ui/hooks'
import { Menu } from '../../ui/Menu'
import { WalletRefillSheet } from '../account/WalletRefillSheet'
import { WalletAddressQr } from './WalletAddressQr'
import './wallet.css'

/** Connect / connected-account control in the top bar. */
export function WalletButton() {
  const wallet = useWallet()
  const toast = useToast()
  const compact = !useWide()
  const recording = useActivityLog().consentedAt !== null
  const [qrOpen, setQrOpen] = useState(false)
  const [refillAddress, setRefillAddress] = useState<string | null>(null)
  const { refresh } = useAccount()
  const session = wallet.session
  if (refillAddress && (!session?.onTestnet || session.address !== refillAddress)) setRefillAddress(null)

  if (!session) {
    return (
      <div className="wallet-button-swap" key="connect">
        <Button
          label={wallet.status === 'restoring' ? 'Checking…' : compact ? 'Connect' : 'Connect wallet'}
          icon={<Wallet />}
          tone="secondary"
          loading={wallet.isBusy}
          onClick={wallet.openSheet}
        />
      </div>
    )
  }

  const standing = session.onTestnet ? '' : 'is-wrong'
  const copy = async () => {
    try { await navigator.clipboard.writeText(session.address); toast('Address copied.') } catch { toast('Copy is unavailable here. Select the text instead.') }
  }
  return (
    <div className="wallet-button-swap" key={session.address}>
      <Menu
        label="Wallet options"
        className={`wallet-chip ${standing}`}
        heading={(
          <div className={`wallet-heading ${standing}`}>
            <span className="wallet-dot" />
            <span className="wallet-heading-address">{shortKey(session.address, 8)}</span>
            <span className="wallet-heading-note">{WALLET_KINDS[session.kind].title}, on {session.onTestnet ? 'Testnet' : session.network}</span>
          </div>
        )}
        items={[
          { label: 'Copy address', onSelect: () => { void copy() }, atOnce: true },
          { label: 'Show my wallet code', onSelect: () => setQrOpen(true) },
          ...(session.onTestnet ? [{ label: 'Refill test wallet', onSelect: () => setRefillAddress(session.address) }] : []),
          { label: 'See it on Stellar', href: explorer.account(session.address) },
          { label: recording ? 'Activity log is on' : 'Activity log', onSelect: () => navigate(ACTIVITY_PATH) },
          { label: 'Disconnect', onSelect: wallet.disconnect },
          ...(session.kind === 'freighter-mobile' && wallet.phone ? [{ label: 'Forget this phone', onSelect: () => wallet.disconnect({ forget: true }) }] : []),
        ]}
      >
        <span className="wallet-dot" />
        <span className="wallet-chip-address">{shortKey(session.address, 4)}</span>
      </Menu>
      <WalletAddressQr address={session.address} open={qrOpen} onClose={() => setQrOpen(false)} />
      {session.onTestnet && refillAddress === session.address &&
        <WalletRefillSheet onClose={() => setRefillAddress(null)} onUpdated={refresh} />}
    </div>
  )
}
