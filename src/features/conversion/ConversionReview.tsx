import { useId, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRightLeft, ChevronDown, PiggyBank, RefreshCw } from 'lucide-react'
import { QUOTE_LIFETIME_MS, type ConversionPair, type ConversionQuote } from '../../lib/claim-convert'
import type { ConversionReadiness } from '../../lib/conversion-readiness'
import { formatAmount } from '../../state/amount'
import { Button, IconButton } from '../../ui/Button'
import { plural } from '../../ui/format'
import { KeyText } from '../../ui/KeyText'
import { Collapse } from '../../ui/Notice'
import { PunchSlot, type PunchState } from '../../ui/Paper'
import { Trouble } from '../../ui/Trouble'
import type { Look } from './useConversionReadiness'
import { CHECKS, checkLine, firstInTheWay, type About, type Outcome, type Remedy } from './words'
import './conversion.css'

const HOLE: Record<ConversionReadiness['state'], PunchState> = { checking: 'working', ready: 'punched', attention: 'locked' }
const BUTTON: Record<Remedy, { label: string; icon?: ReactNode }> = {
  switch: { label: 'Show me how' },
  money: { label: 'Get free money', icon: <PiggyBank /> },
  look: { label: 'Check again', icon: <RefreshCw /> },
  rate: { label: 'Get a new rate', icon: <RefreshCw /> },
  leave: { label: 'Back to my pay', icon: <ArrowLeft /> },
}

/**
 * Everything a conversion needs, before anybody is asked to approve it. Four checks on the wheel's strip, one hole to
 * each, punched once it's right. When all of them are, the strip folds up into one line and what the person gets takes its
 * place. When one isn't, it stays open, and the button does whatever comes first about it.
 */
export function ConversionReview({ readiness, shown, quote, count, now, about, pair, money, outcome, onAgain, onRemedy, onConvert }: Look & {
  now: number
  about: About
  pair: ConversionPair
  /** Free test money, on its way or refused. */
  money: { coming: boolean; error: string | null }
  outcome: Outcome | null
  onAgain: () => void
  onRemedy: (remedy: Remedy) => void
  onConvert: () => void
}) {
  const strip = useId()
  const checking = readiness.state === 'checking'
  const problem = firstInTheWay(shown, about)
  const front = shown.state === 'ready' || problem?.why === 'expired' ? 'quote' : 'checks'
  // Opened or folded by hand, it stays that way for as long as the same thing is in front.
  const [chosen, setChosen] = useState<{ open: boolean; front: string } | null>(null)
  const open = chosen?.front === front ? chosen.open : front === 'checks'

  const said = money.coming ? 'Adding your test money.'
    : checking ? (count > 1 ? 'Checking again.' : 'Checking your pay.')
      : problem ? problem.said : 'Ready to convert.'
  /** Something in the way that nobody is seeing to yet. */
  const short = problem !== null && !checking && !money.coming
  const button = money.coming ? BUTTON.money : problem ? BUTTON[problem.remedy] : checking ? { label: 'Checking' } : { label: 'Claim and convert', icon: <ArrowRightLeft /> }

  return (
    <>
      <p className="sr-only" role="status">{said}</p>
      <div className="checks-head">
        <button type="button" className={`checks-line ${short ? 'is-short' : ''}`} aria-expanded={open} aria-controls={strip} onClick={() => setChosen({ open: !open, front })}>
          <span className="checks-mark"><PunchSlot state={money.coming ? 'working' : HOLE[readiness.state]} /></span>
          <span>{said}</span>
          <ChevronDown size={20} className={open ? 'open' : ''} aria-hidden />
        </button>
        {/* Only while the big button does something else. */}
        {problem?.remedy !== 'look' && problem?.remedy !== 'rate' && <IconButton icon={<RefreshCw />} label="Check the ledger again" loading={checking || money.coming} onClick={onAgain} size={44} />}
      </div>
      <Collapse open={open}>
        <div id={strip} className="checks-fold" inert={!open}>
          <ul className="checks">
            {CHECKS.map((id) => {
              const { state } = readiness.checks[id]
              // What was found the last time stays until there is something newer to say.
              const from = state === 'checking' ? shown : readiness
              const { what, value } = checkLine(id, from.checks[id], from.receives, about)
              return (
                <li key={id} className={`is-${state}`}>
                  <span className="checks-mark"><PunchSlot state={HOLE[state]} /></span>
                  <p><span>{what}</span><span className="checks-value">{value}</span></p>
                  <span className="sr-only">{state === 'ready' ? ', ready' : state === 'checking' ? ', being checked' : ', in the way'}</span>
                </li>
              )
            })}
          </ul>
          {front === 'quote' && (
            <dl className="checks-issuers">
              {[pair.source, pair.destination].map((asset) => (
                <div key={asset.code}><dt>{asset.code} is issued by</dt><dd><KeyText value={asset.issuer ?? ''} edge={5} /></dd></div>
              ))}
            </dl>
          )}
        </div>
      </Collapse>
      <Collapse open={front === 'quote' && quote !== null}>
        {quote && <Quote quote={quote} now={now} checking={checking} />}
        {/* How the last try went says the same and more. */}
        {!outcome && <p className="quote-note">If the rate drops more than 1% before it goes through, nothing is claimed. This is test money, with no real value.</p>}
      </Collapse>
      <div className="conversion-foot">
        {money.coming
          ? <p className="conversion-detail" role="status">It takes about 5 seconds.</p>
          : problem?.remedy === 'money' ? (money.error ? <Trouble trigger={money.error} text={money.error} /> : <p className="conversion-detail">{problem.title} {problem.text}</p>)
            : problem && problem.why !== 'expired' ? <Trouble trigger={checking ? count - 1 : count} title={problem.title} text={problem.text} />
              : outcome && (outcome.declined ? <p className="conversion-detail">{outcome.text}</p> : <Trouble trigger={outcome} text={outcome.text} />)}
        <Button
          {...button}
          large
          expand
          loading={checking || money.coming}
          onClick={problem ? () => onRemedy(problem.remedy) : onConvert}
        />
      </div>
    </>
  )
}

/** What they get, and for how long that holds. */
function Quote({ quote, now, checking }: { quote: ConversionQuote; now: number; checking: boolean }) {
  // The page's clock ticks once a second, so it can be a moment behind the quote.
  const left = Math.min(QUOTE_LIFETIME_MS, Math.max(0, quote.expiresAt - now))
  const seconds = Math.ceil(left / 1000)
  const added = quote.missingTrustlines.map((asset) => asset.code).join(' and ')
  return (
    <div className={`quote ${checking || left === 0 ? 'is-old' : ''}`}>
      <div className="quote-paper">
        <p className="quote-answer"><span>You get about</span> <strong>{formatAmount(quote.expectedAmount)} PHPT</strong></p>
        <dl>
          <div><dt>At least</dt><dd>{formatAmount(quote.minimumAmount)} PHPT</dd></div>
          {added && <div><dt>New in your wallet</dt><dd>{added}</dd></div>}
          <div className={left === 0 ? 'is-over' : ''}>
            <dt>{left === 0 ? 'This rate' : 'This rate lasts'}</dt>
            <dd><Ring left={left / QUOTE_LIFETIME_MS} />{left === 0 ? 'Ran out' : `${seconds} ${plural(seconds, 'second')}`}</dd>
          </div>
        </dl>
      </div>
    </div>
  )
}

const RADIUS = 6.8, ROUND = 2 * Math.PI * RADIUS
function Ring({ left }: { left: number }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden className="quote-ring">
      <circle cx={8} cy={8} r={RADIUS} />
      <circle cx={8} cy={8} r={RADIUS} strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - left)} transform="rotate(-90 8 8)" />
    </svg>
  )
}
