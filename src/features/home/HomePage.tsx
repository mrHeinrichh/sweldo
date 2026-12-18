import { CirclePlay } from 'lucide-react'
import { PageFrame } from '../../app/Shell'
import { navigate } from '../../app/router'
import { assetLabel, conversionPair } from '../../state/config'
import { Button } from '../../ui/Button'
import { PayrollPaper } from '../../ui/Paper'
import { useSmoothScroll } from '../../ui/scroll-progress'
import { StoryPlayer } from '../story/StoryPlayer'
import { PAYROLL_PATH } from '../payroll/steps'
import { HeroWheel } from './HeroWheel'
import { LedgerPulse } from './LedgerPulse'
import { ProcessExplorer } from './ProcessExplorer'
import './home.css'

/** One message to a screen: what it is, how it runs, the story, and where the money sits. */
export function HomePage() {
  // Momentum scrolling belongs to this page only.
  useSmoothScroll()
  return (
    <PageFrame bleed>
      <section className="hero">
        <div className="hero-words">
          <h1 className="headline">Every payday, locked&nbsp;in.</h1>
          <p className="lede">Sign once to lock a team’s pay on Stellar. Everyone claims their own the moment payday comes.</p>
          <div className="hero-actions" data-tour="hero-actions">
            <Button label="Set up payroll" large onClick={() => navigate(PAYROLL_PATH)} />
            <Button label="See my pay" tone="quiet" large onClick={() => navigate('/pay')} />
          </div>
          <div className="hero-pulse"><LedgerPulse /></div>
        </div>
        <HeroWheel assetLabel={assetLabel} />
      </section>

      <section className="chapter">
        <h2 className="headline chapter-title">Sign once, paid on&nbsp;time.</h2>
        <ProcessExplorer />
      </section>

      <section className="chapter">
        <h2 className="headline chapter-title">Watch Ana get&nbsp;paid.</h2>
        <div className="chapter-body">
          <StoryPlayer finishedLabel="Set up payroll" onFinishedAction={() => navigate(PAYROLL_PATH)} />
          <div className="story-more"><Button label="Open it full size" icon={<CirclePlay />} tone="quiet" onClick={() => navigate('/story')} /></div>
        </div>
      </section>

      <section className="chapter">
        <h2 className="headline chapter-title">Your pay waits on&nbsp;Stellar.</h2>
        <div className="chapter-body"><MoneyFacts /></div>
      </section>

      <section className="chapter last">
        <h2 className="headline chapter-title">Payday is coming.</h2>
        <div className="chapter-body hero-actions">
          <Button label="Set up payroll" large onClick={() => navigate(PAYROLL_PATH)} />
          <Button label="See my pay" tone="quiet" large onClick={() => navigate('/pay')} />
        </div>
        <p className="last-note">Sweldo runs on Stellar Testnet, with test money.</p>
      </section>
    </PageFrame>
  )
}

/** Plain answers to the four things people ask about the money. */
function MoneyFacts() {
  const facts: [string, string][] = [
    ['Who holds it?', 'The Stellar ledger does, not Sweldo. Only the worker can claim a payday, and only once it arrives.'],
    ['Can it be cancelled?', 'The employer can take a payday back until it arrives. After that it belongs to the worker.'],
    ['What does it cost?', 'A fraction of a cent in network fees. Each payday also holds 1 XLM, returned to the employer once it’s claimed or cancelled.'],
    ['Can I take it in pesos?', conversionPair
      ? 'Yes. Test-USDC pay can be claimed as PHPT in the same transaction.'
      : 'When payroll is in test-USDC, it can be claimed as PHPT in the same transaction.'],
  ]
  return (
    <PayrollPaper>
      {facts.map(([question, answer]) => (
        <div key={question} className="fact">
          <h3>{question}</h3>
          <p>{answer}</p>
        </div>
      ))}
    </PayrollPaper>
  )
}
