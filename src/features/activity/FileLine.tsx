import type { ExportState } from '../../state/activity'
import { plural } from '../../ui/format'
import { Trouble } from '../../ui/Trouble'

/** Right above the button: what the file will be, how far the check has got, then what came of it. */
export function FileLine({ file, payments }: { file: ExportState; payments: boolean }) {
  return <span className="log-file" role="status">{file.step === 'failed' ? <Trouble trigger={file} text="Stellar can’t be reached right now, so nothing was saved. Try again in a moment." /> : <span>{words(file, payments)}</span>}</span>
}

function words(file: Exclude<ExportState, { step: 'failed' }>, payments: boolean) {
  if (file.step === 'checking' && file.of) return `Checked ${file.checked} of ${file.of} ${plural(file.of, 'payment')} with Stellar.`
  if (file.step !== 'saved') return `Opens in Excel or Google Sheets.${payments ? ' Stellar checks every payment again first.' : ''}`
  const left = file.unconfirmed.length
  const missing = `${left} ${plural(left, 'payment isn’t', 'payments aren’t')} on Stellar, so ${plural(left, 'it was', 'they were')} left out.`
  if (!file.records) return `${missing} There was nothing else to save.`
  return (
    <>
      <strong>Saved {file.records} {plural(file.records, 'record')}.</strong>
      {left ? ` ${missing}` : file.payments > 0 && ` Stellar confirmed ${file.payments === 1 ? 'the payment' : `all ${file.payments} payments`}.`}
    </>
  )
}
