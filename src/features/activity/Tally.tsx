import { summarize } from '../../lib/activity/summary'
import type { ActivityEvent } from '../../lib/activity/events'

/** The log added up at the top of its paper, by the same records the file is made of. */
export function Tally({ events }: { events: ActivityEvent[] }) {
  const { payrolls, claims, connections, sessions } = summarize(events)
  const lines: [string, number][] = [['Payrolls locked', payrolls], ['Claims', claims], ['Wallet connections', connections], ['Sessions', sessions]]
  return (
    <section className="log-tally" aria-label="Summary">
      <dl>{lines.map(([what, count]) => <div key={what}><dt>{what}</dt><dd>{count}</dd></div>)}</dl>
      <p className="t-body-sm m0">{payrolls + claims > 0 && 'Stellar confirmed the payrolls and claims. '}Connections and sessions don’t count people.</p>
    </section>
  )
}
