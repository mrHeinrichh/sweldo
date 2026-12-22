import { useEffect, useRef, useState } from 'react'
import { goBack } from '../../app/router'
import { activityLog, useActivityExport, useActivityLog } from '../../state/activity'
import { testSharing } from '../../state/sharing'
import { useWallet } from '../../state/wallet'
import { ActivityView } from './ActivityView'

/** Turns the activity log on or off, shows what it holds, and saves it as a file. */
export function ActivityPage() {
  const state = useActivityLog()
  const wallet = useWallet()
  const [blocked, setBlocked] = useState(false)
  const file = useActivityExport()
  const on = state.consentedAt !== null

  // Someone is looking, so ask Stellar again about anything it hadn't confirmed.
  useEffect(() => { void activityLog.resume() }, [])

  // The answer changes the buttons under the finger, so the new state takes the focus and is read out.
  const answered = useRef(on)
  useEffect(() => {
    if (answered.current === on) return
    answered.current = on
    document.getElementById('question-title')?.focus({ preventScroll: true })
  }, [on])

  return (
    <ActivityView
      state={state}
      connected={wallet.session !== null}
      connecting={wallet.isBusy}
      blocked={blocked}
      shared={testSharing.required}
      file={file.state}
      onTurnOn={() => setBlocked(!activityLog.optIn())}
      onTurnOff={activityLog.optOut}
      onConnect={wallet.openSheet}
      onDownload={file.save}
      onLeave={() => goBack('/')}
    />
  )
}
