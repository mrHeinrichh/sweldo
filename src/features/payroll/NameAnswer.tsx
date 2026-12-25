import { useState } from 'react'
import { isNamed } from '../../lib/schedule'
import type { PayrollRecipient } from '../../state/payroll-form'
import { Field } from '../../ui/Field'
import { Note } from './AnswerNote'

/** The sample name waits in gray. Typing takes its place, clearing the box brings it back, and left alone it's the name that is used. */
export function NameAnswer({ person, onName }: { person: PayrollRecipient; onName: (name: string) => void }) {
  const { sampleName = '' } = person
  // Kept here as it was typed, because somebody may type the very name the sample has.
  const [typed, setTyped] = useState(isNamed(person) ? person.name : '')
  const sample = sampleName !== '' && !typed.trim()
  const waiting = sampleName || 'Ana Santos'
  return (
    <div className="answer">
      <Field label="Name" end={sample && <span className="answer-tag">Sample</span>}>
        {(id) => (
          <input
            id={id}
            data-answer
            data-private
            className="answer-name"
            aria-describedby="answer-note"
            style={{ ['--letters' as string]: Math.max(8, (typed || waiting).length) }}
            value={typed}
            placeholder={waiting}
            maxLength={80}
            autoCapitalize="words"
            autoComplete="off"
            enterKeyHint="next"
            onChange={({ target: { value } }) => { setTyped(value); onName(value.trim() ? value : sampleName) }}
          />
        )}
      </Field>
      <Note>{sample ? 'This is a sample name. Type over it, or keep it for a test.' : 'Only you see this name.'}</Note>
    </div>
  )
}
