import type { MouseEvent } from 'react'
import { ACTIVITY_PATH, navigate } from '../../app/router'
import { useActivityLog } from '../../state/activity'
import { testSharing } from '../../state/sharing'
import { useWallet } from '../../state/wallet'

/** In the footer. A real link, opened in place so Done can return to this page. */
export function ActivityLogLink() {
  const on = useActivityLog().consentedAt !== null
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(ACTIVITY_PATH)
  }
  return <a href={`#${ACTIVITY_PATH}`} className="sw-link footer-link" onClick={open}><span>{on ? 'Activity log is on' : 'Activity log'}</span></a>
}

/**
 * Under the wallet choices. Connecting is the first thing that can be recorded
 * and can't be added later, so the question is offered here and asked on its
 * own page: the picker only ever asks which wallet.
 */
export function ConnectActivityNote() {
  const on = useActivityLog().consentedAt !== null
  const wallet = useWallet()
  if (wallet.status === 'connecting') return null
  if (testSharing.required) return <p className="t-body-sm m0 connect-activity">Your test is shared with the Sweldo team, as you agreed.</p>
  if (on) return <p className="t-body-sm m0 connect-activity">Your activity log is on, so this connection will be recorded.</p>
  return (
    <p className="t-body-sm m0 connect-activity">
      Testing Sweldo?{' '}
      <button type="button" className="sw-link" onClick={() => { wallet.closeSheet(); navigate(ACTIVITY_PATH) }}><span>Keep a record first</span></button>
    </p>
  )
}
