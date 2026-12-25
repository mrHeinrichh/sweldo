import { useCallback, useEffect, useRef, useState } from 'react'
import { goBack } from '../../app/router'
import { activityLog, useActivityExport, useActivityLog } from '../../state/activity'
import { testSharing } from '../../state/sharing'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { AlertDialog } from '../../ui/Dialog'
import { plural } from '../../ui/format'
import { ActivityView } from './ActivityView'

/** Turns the activity log on or off, shows what it holds, saves it as a file, and clears it. */
export function ActivityPage() {
  const state = useActivityLog()
  const wallet = useWallet()
  const toast = useToast()
  const [blocked, setBlocked] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [cleared, setCleared] = useState(0)
  const file = useActivityExport()
  const on = state.consentedAt !== null

  // Someone is looking, so ask Stellar again about anything it hadn't confirmed.
  useEffect(() => { void activityLog.resume() }, [])

  // The answer changes the buttons under the finger, so the new state takes the focus and is read out.
  const answer = `${on} ${cleared}`
  const answered = useRef(answer)
  useEffect(() => {
    if (answered.current === answer) return
    answered.current = answer
    document.getElementById('question-title')?.focus({ preventScroll: true })
  }, [answer])

  const records = state.events.length
  const count = `${records} ${plural(records, 'record')}`
  const them = plural(records, 'it', 'them')
  const keep = useCallback(() => setClearing(false), [])
  // Another tab may have cleared them while the question was up.
  if (clearing && !records) setClearing(false)
  const clear = () => {
    activityLog.clear()
    file.reset()
    setClearing(false)
    setCleared((times) => times + 1)
    toast(`${count} cleared.`)
  }

  return (
    <>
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
        onClear={() => setClearing(true)}
        onLeave={() => goBack('/')}
      />
      {clearing && records > 0 && (
        <AlertDialog
          title={`Clear ${count}?`}
          body={`This can’t be undone, so download ${them} first if you need ${them}. Your payrolls and your pay stay on Stellar as they are.`}
          onClose={keep}
          actions={(
            <>
              <Button label={`Clear ${count}`} tone="danger" className="is-filled" large onClick={clear} />
              <Button label={`Keep ${them}`} tone="quiet" large onClick={keep} />
            </>
          )}
        />
      )}
    </>
  )
}
