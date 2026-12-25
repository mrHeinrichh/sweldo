import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, SquareArrowOutUpRight } from 'lucide-react'
import { isMobileBrowser, openFreighter } from '../../lib/wallets'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { PictureChoice } from '../../ui/Picture'
import { Sheet } from '../../ui/Sheet'
import { Guide } from './Guide'
import { ASK_FOR_ADDRESS, COPY_SECOND_WALLET, COPY_SECOND_WALLET_IN_BROWSER, MAKE_SECOND_WALLET, MAKE_SECOND_WALLET_IN_BROWSER } from './shots'
import { WalletBar, WalletPage } from './WalletPage'
import './wallet.css'

export type AddressGuidePage = 'ask' | 'them' | 'make' | 'copy'

/**
 * Where an address to pay comes from, for somebody who has never seen one. From the person, or, for whoever tries Sweldo
 * alone, from a second wallet of their own. Either way it ends with the address in the field.
 */
export function AddressGuideSheet({ start, onClose, onPaste }: {
  /** The page it opens on, or `null` while it's closed. */
  start: AddressGuidePage | null
  onClose: () => void
  /** Takes the copied address over into the field. Called right from the tap, which is when a browser allows it. */
  onPaste: () => void
}) {
  const { session, phone } = useWallet()
  const open = start !== null
  const [page, setPage] = useState<AddressGuidePage>('ask')
  const [opened, setOpened] = useState<AddressGuidePage | null>(null)
  if (opened !== start) { setOpened(start); if (start) setPage(start) }
  const content = useRef<HTMLDivElement>(null)
  const turned = useRef(page)
  useEffect(() => {
    if (turned.current === page) return
    turned.current = page
    content.current?.focus({ preventScroll: true })
    content.current?.closest('.sw-sheet')?.scrollTo(0, 0)
  }, [page])

  const onDevice = isMobileBrowser()
  const inBrowser = !onDevice && (session ? session.kind === 'freighter-extension' : !phone)
  const xbull = session?.kind === 'xbull'
  const device = inBrowser ? 'window' as const : 'phone' as const
  const back = page === 'copy' ? () => setPage('make') : page === start ? undefined : () => setPage('ask')
  const openVarial = onDevice && !xbull && <Button label="Open Varial" icon={<SquareArrowOutUpRight />} tone="secondary" large onClick={() => openFreighter()} />
  const paste = <Button label="Paste" icon={<ClipboardPaste />} large onClick={onPaste} />
  return (
    <Sheet
      open={open} onClose={onClose} label="How to get a wallet address" maxWidth={780}
      bar={<WalletBar step={page === 'make' ? 1 : page === 'copy' ? 2 : undefined} of={2} onBack={back} onClose={onClose} />}
    >
      <div className="wallet-pages" ref={content} tabIndex={-1} key={page}>
        {page === 'ask' && (
          <WalletPage title="How do I get an address?" help={`${onDevice ? 'Tap' : 'Click'} the one that fits you.`}>
            <div className="picture-choices">
              <PictureChoice picture="talk" label="Ask them for it" note="They copy it and send it to you." onClick={() => setPage('them')} />
              <PictureChoice picture="wallet" label="I’m testing alone" note="Make a second wallet, and pay that one." onClick={() => setPage('make')} />
            </div>
          </WalletPage>
        )}
        {page === 'them' && (
          <WalletPage title="Ask for their address." actions={paste}>
            <Guide shots={ASK_FOR_ADDRESS} label="How to ask somebody for their wallet address" />
          </WalletPage>
        )}
        {page === 'make' && (
          <WalletPage title="Make a second wallet." actions={<>{openVarial}<Button label="Next" large onClick={() => setPage('copy')} /></>}>
            {xbull
              ? <ol className="wallet-list"><li>Open <b>xBull</b>.</li><li>Open its list of accounts.</li><li>Add a new account.</li></ol>
              : <Guide shots={inBrowser ? MAKE_SECOND_WALLET_IN_BROWSER : MAKE_SECOND_WALLET} device={device} label="How to make a second wallet in Varial" />}
          </WalletPage>
        )}
        {page === 'copy' && (
          <WalletPage title="Copy its address." actions={<>{openVarial}{paste}</>}>
            {xbull
              ? <ol className="wallet-list"><li>Copy the address of the new account.</li><li>Switch back to your first account.</li><li>Come back here. Tap <b>Paste</b>.</li></ol>
              : <Guide shots={inBrowser ? COPY_SECOND_WALLET_IN_BROWSER : COPY_SECOND_WALLET} device={device} label="How to copy the address of the second wallet" />}
          </WalletPage>
        )}
      </div>
    </Sheet>
  )
}
