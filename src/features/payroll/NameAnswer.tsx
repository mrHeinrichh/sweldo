import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { isNamed } from '../../lib/schedule'
import type { PayrollRecipient } from '../../state/payroll-form'
import { Note } from './AnswerNote'

/** The sample name waits in gray. Typing takes its place, clearing the line brings it back, and left alone it's the name that is used. */
export function NameAnswer({ person, onName }: { person: PayrollRecipient; onName: (name: string) => void }) {
  const { sampleName = '' } = person
  // Kept here as it was typed, because somebody may type the very name the sample has.
  const [typed, setTyped] = useState(isNamed(person) ? person.name : '')
  const waiting = sampleName || 'Their name'
  return (
    <div className="answer">
      <input
        data-answer
        data-private
        className="answer-line answer-name"
        aria-labelledby="question-title"
        aria-describedby="answer-note"
        style={{ ['--letters' as string]: (typed || waiting).length }}
        value={typed}
        placeholder={waiting}
        maxLength={80}
        autoCapitalize="words"
        autoComplete="off"
        enterKeyHint="next"
        onChange={({ target: { value } }) => { setTyped(value); onName(value.trim() ? value : sampleName) }}
      />
      <Note>
        {sampleName && !typed.trim()
          ? <><Pencil size={18} /><span>Sample name, editable. <span className="answer-note-more">Type a real one, or keep it for a test.</span></span></>
          : 'Only you see this name. It isn’t written to Stellar.'}
      </Note>
    </div>
  )
}
