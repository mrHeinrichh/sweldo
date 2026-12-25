import { Component, useState, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { siteAnswers } from '../lib/again'
import { Button } from '../ui/Button'
import { useWide } from '../ui/hooks'
import { Question } from '../ui/Question'
import { Stage } from '../ui/Stage'
import { Trouble } from '../ui/Trouble'

type Caught = {
  at?: string
  /** Around everything, where the page has no frame to stand in. */
  whole?: boolean
  children: ReactNode
}

/** Whatever goes wrong inside, there's a page that says what to do, and never an empty screen. */
export class Catch extends Component<Caught, { lost: boolean; at?: string }> {
  state = { lost: false, at: this.props.at }
  static getDerivedStateFromError() { return { lost: true } }
  /** Going somewhere else is a new start. */
  static getDerivedStateFromProps({ at }: Caught, state: { at?: string }) { return at === state.at ? null : { lost: false, at } }
  render() {
    if (!this.state.lost) return this.props.children
    return this.props.whole ? <div className="shell"><main className="shell-main"><div className="page-transition"><LostPage /></div></main></div> : <LostPage />
  }
}

/** The page for a page that isn't there. */
function LostPage() {
  const wide = useWide()
  const [trying, setTrying] = useState(false)
  const [tries, setTries] = useState(0)
  const again = async () => {
    setTrying(true)
    if (await siteAnswers()) { window.location.reload(); return }
    setTries((n) => n + 1)
    setTrying(false)
  }
  return (
    <Stage>
      <div className="stage-main">
        <Question
          id="lost"
          title="This page didn’t open."
          help={`Check your internet, then ${wide ? 'click' : 'tap'} Try again.`}
          picture="globe"
          notice={tries > 0 && <Trouble title="There’s still no internet." text="Turn on Wi-Fi or mobile data first." trigger={tries} />}
          actions={<Button label="Try again" icon={<RotateCw size={18} />} large loading={trying} onClick={() => { void again() }} />}
        />
      </div>
    </Stage>
  )
}
