import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, CircleAlert, ClipboardPaste, Plus, ScanLine, X } from 'lucide-react'
import { SAMPLE_NAMES } from '../../lib/schedule'
import { useAccount } from '../../state/account'
import { formatAmount, tryUnits } from '../../state/amount'
import { payrollAssets } from '../../state/config'
import { hasValidAddress, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { shortKey } from '../../ui/format'
import { PayrollPaper } from '../../ui/Paper'
import { Segmented } from '../../ui/Segmented'
import { ScanWalletSheet } from '../wallet/ScanWalletSheet'
import { usePersonProblems } from './person'

type AnswerProps = {
  person: PayrollRecipient
  /** Times someone tried to move on without a usable answer. Above 0 the reason shows, and shakes again each time. */
  attempts: number
}

export function NameAnswer({ person }: { person: PayrollRecipient }) {
  const form = usePayrollForm()
  return (
    <div className="answer">
      <input
        data-answer
        data-private
        className="answer-line answer-name"
        aria-labelledby="question-title"
        aria-describedby="answer-note"
        style={{ ['--letters' as string]: person.name.length || 1 }}
        value={person.name}
        placeholder="Their name"
        maxLength={80}
        autoCapitalize="words"
        autoComplete="off"
        enterKeyHint="next"
        onChange={(event) => form.changeRecipient(person.id, { name: event.target.value })}
      />
      <Note>{SAMPLE_NAMES.includes(person.name) ? 'A sample name. Tap it to use a real one.' : 'Only you see this name. It isn’t written to Stellar.'}</Note>
    </div>
  )
}

export function WalletAnswer({ person, attempts }: AnswerProps) {
  const form = usePayrollForm()
  const toast = useToast()
  const input = useRef<HTMLTextAreaElement>(null)
  const [scanning, setScanning] = useState(false)
  const [left, setLeft] = useState(false)
  const { wallet: problem, own } = usePersonProblems(person)
  const error = own || attempts > 0 || (left && person.employee.length > 0) ? problem : null
  const box = useShake<HTMLDivElement>(!!error, `${own}:${attempts}`)

  const set = (value: string) => form.changeRecipient(person.id, { employee: value.replace(/\s/g, '').toUpperCase() })
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) { set(text); setLeft(true) }
    } catch {
      // The browser keeps the clipboard to itself; the field still takes a normal paste.
      input.current?.focus()
      toast('Press and hold the line, then choose Paste.')
    }
  }

  return (
    <div className="answer">
      <div ref={box} className={`answer-wallet ${error ? 'is-bad' : problem === null ? 'is-good' : ''}`}>
        <textarea
          ref={input}
          data-answer
          aria-labelledby="question-title"
          aria-invalid={!!error}
          aria-describedby="answer-note"
          rows={1}
          value={person.employee}
          placeholder="G…"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="next"
          onBlur={() => setLeft(true)}
          onChange={(event) => set(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }}
        />
      </div>
      <Note error={error}>{problem === null ? <><Check size={18} className="good" />That’s a valid Stellar address.</> : 'Their Stellar wallet address. It starts with G.'}</Note>
      <div className="answer-tools">
        <Button label="Paste" icon={<ClipboardPaste />} tone="secondary" onClick={() => { void paste() }} />
        <Button label="Scan a code" icon={<ScanLine />} tone="secondary" onClick={() => setScanning(true)} />
      </div>
      <ScanWalletSheet
        open={scanning}
        onClose={() => setScanning(false)}
        onAddress={(address) => { set(address); setLeft(true) }}
        onManual={() => window.setTimeout(() => input.current?.focus(), 240)}
      />
    </div>
  )
}

export function PayAnswer({ person, attempts }: AnswerProps) {
  const form = usePayrollForm()
  const account = useAccount()
  const [left, setLeft] = useState(false)
  const { pay: problem } = usePersonProblems(person)
  const error = attempts > 0 || left ? problem : null
  const box = useShake<HTMLLabelElement>(!!error, attempts)
  const digits = Math.max(1, person.total.length)
  return (
    <div className="answer">
      <label ref={box} className={`answer-line answer-amount ${error ? 'is-bad' : ''}`} style={{ ['--digits' as string]: digits }}>
        <input
          data-answer
          aria-labelledby="question-title"
          aria-describedby="answer-note"
          aria-invalid={!!error}
          value={person.total}
          placeholder="0"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          onBlur={() => setLeft(true)}
          onChange={(event) => form.changeRecipient(person.id, { total: event.target.value.replace(/[^0-9.,]/g, '').slice(0, 16) })}
        />
        <span className="answer-unit">{form.assetLabel}</span>
      </label>
      <Note error={error}>The total. Next you’ll split it into paydays.</Note>
      {payrollAssets.length > 1 && (
        <Segmented
          label="Pay everyone in"
          options={payrollAssets.map((option) => ({ value: option.id, label: option.asset.getCode() }))}
          value={account.assetId}
          disabled={account.funding || account.enabling || account.fundingAsset}
          onChange={form.selectAsset}
        />
      )}
    </div>
  )
}

/** One line under the answer: what it is for, then what is wrong with it. It keeps its place, so the button never moves. */
function Note({ error, children }: { error?: string | null; children: ReactNode }) {
  return <p id="answer-note" className={`answer-note ${error ? 'is-bad' : ''}`} role={error ? 'alert' : undefined}>{error ? <><CircleAlert size={18} />{error}</> : children}</p>
}

/** Everyone so far, on payroll paper. Tap someone to change them. */
export function TeamAnswer({ onEdit, onAdd }: { onEdit: (person: PayrollRecipient) => void; onAdd: () => void }) {
  const form = usePayrollForm()
  const { session } = useWallet()
  const people = form.state.recipients
  const [arrived] = useState(() => new Set(people.map((person) => person.id)))
  return (
    <div className="answer team-answer" data-tour="employees">
      <PayrollPaper>
        {people.map((person, index) => {
          const name = person.name.trim() || `Person ${index + 1}`
          const missing = !hasValidAddress(person)
            ? 'Needs a wallet address'
            : person.employee === session?.address ? 'This is your own wallet'
              : (tryUnits(form.amountPerPayout(person.total)) ?? 0n) <= 0n ? 'Needs an amount' : null
          return (
            <div key={person.id} className={`team-row ${arrived.has(person.id) ? '' : 'is-new'}`}>
              <button type="button" className="team-person" onClick={() => onEdit(person)} aria-label={`Change ${name}`}>
                <span className="team-person-text">
                  <span className="t-subtitle">{name}</span>
                  {missing ? <span className="team-missing">{missing}</span> : <span className="t-mono">{shortKey(person.employee, 5)}</span>}
                </span>
                <span className="t-figures team-pay">{formatAmount(person.total || '0')} {form.assetLabel}</span>
                {people.length === 1 && <ChevronRight size={18} className="team-chevron" />}
              </button>
              {people.length > 1 && (
                <button type="button" className="team-remove" onClick={() => form.removeRecipient(person.id)} aria-label={`Remove ${name}`} title={`Remove ${name}`}><X size={18} /></button>
              )}
            </div>
          )
        })}
        <button type="button" className="team-add" onClick={onAdd}><Plus size={20} />Add another person</button>
      </PayrollPaper>
    </div>
  )
}

/** Shakes the answer each time `trigger` changes while something is wrong with it. */
function useShake<T extends HTMLElement>(active: boolean, trigger: unknown) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || !active) return
    node.classList.remove('shake')
    void node.offsetWidth // restart the animation
    node.classList.add('shake')
  }, [active, trigger])
  return ref
}
