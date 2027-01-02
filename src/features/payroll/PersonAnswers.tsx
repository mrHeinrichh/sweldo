import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, CirclePlay, ClipboardPaste, Plus, ScanLine, X } from 'lucide-react'
import { ADDRESS_LENGTH, readPasted } from '../../lib/wallet-address'
import { useAccount } from '../../state/account'
import { formatAmount, tryUnits } from '../../state/amount'
import { conversionPair, payrollAssets } from '../../state/config'
import { hasValidAddress, usePayrollForm, type PayrollRecipient } from '../../state/payroll-form'
import { useToast } from '../../state/toast'
import { useWallet } from '../../state/wallet'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { shortKey } from '../../ui/format'
import { useGrowingBox } from '../../ui/hooks'
import { PayrollPaper } from '../../ui/Paper'
import { Segmented } from '../../ui/Segmented'
import { Trouble } from '../../ui/Trouble'
import { AddressGuideSheet, type AddressGuidePage } from '../wallet/AddressGuideSheet'
import { ScanWalletSheet } from '../wallet/ScanWalletSheet'
import { Note } from './AnswerNote'
import { usePersonProblems, type Problem } from './person'

type AnswerProps = {
  person: PayrollRecipient
  /** Times someone tried to move on without a usable answer. Above 0 the reason shows, and shakes again each time. */
  attempts: number
}

/** What was pasted and never kept. */
type Refused = 'key' | 'words' | 'several'
const REFUSED: Record<Refused, Problem> = {
  key: { title: 'Stop! That is a secret key.', text: 'Never show it to anyone. Whoever has it can take the money. We didn’t keep it. The wallet address starts with G.' },
  words: { title: 'Stop! Those are secret words.', text: 'Never show them to anyone. Whoever has them can take the money. We didn’t keep them. The wallet address starts with G.' },
  several: { title: 'There is more than one address in that.', text: 'Copy only one, then paste it again.' },
}

/**
 * Where the pay goes. It is checked while it's typed, and every rule is ticked off as it's met. Whatever is pasted is read
 * first: an address is picked out of the message it came in, and a secret never reaches the page.
 */
export function WalletAnswer({ person, attempts }: AnswerProps) {
  const form = usePayrollForm()
  const toast = useToast()
  const input = useRef<HTMLTextAreaElement>(null)
  useGrowingBox(input, person.employee)
  const [scanning, setScanning] = useState(false)
  const [guide, setGuide] = useState<AddressGuidePage | null>(null)
  const [left, setLeft] = useState(false)
  const [refused, setRefused] = useState<{ what: Refused } | null>(null)
  const { check, own, twin, wallet: problem } = usePersonProblems(person)
  const empty = check.state === 'empty'
  // A wrong letter is told at once. One that isn't finished may still be on its way.
  const wrong = problem !== null && (own || check.state === 'bad' || attempts > 0 || (left && !empty))
  const box = useShake<HTMLDivElement>(wrong || refused !== null, refused ?? `${own}:${attempts}`)
  // Somebody who presses Next again with nothing in the box doesn't know where to get an address.
  useEffect(() => { if (attempts > 1 && empty) setGuide('ask') }, [attempts]) // eslint-disable-line react-hooks/exhaustive-deps

  const take = (text: string, whole = false) => {
    const read = readPasted(text)
    if (read.kind === 'secret' || read.kind === 'several') {
      setRefused({ what: read.kind === 'secret' ? read.what : 'several' })
      // The start of a secret that was typed by hand goes, too.
      if (/^S/i.test(person.employee)) form.changeRecipient(person.id, { employee: '' })
      return
    }
    setRefused(null)
    if (whole) setLeft(true)
    form.changeRecipient(person.id, { employee: read.kind === 'address' ? read.address : read.text })
  }
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) take(text, true)
      else toast('Nothing is copied yet. Copy the address first.')
    } catch {
      // The browser keeps the clipboard to itself; the box still takes a normal paste.
      input.current?.focus()
      toast('Press and hold the box, then choose Paste.')
    }
  }
  const has = (ok: boolean, label: string) => <li className={ok ? 'is-ok' : ''}><i aria-hidden>{ok && <Check />}</i>{label}</li>
  const length = person.employee.length
  const stop = refused !== null && refused.what !== 'several'

  return (
    <div className="answer">
      <Field
        label="Wallet address"
        boxRef={box}
        state={wrong || refused ? 'bad' : check.state === 'good' ? 'good' : null}
        end={empty
          ? <button type="button" className="answer-button" onClick={() => { void paste() }}><ClipboardPaste aria-hidden />Paste</button>
          : <button type="button" className="answer-button is-clear" aria-label="Clear the address" title="Clear" onClick={() => { take(''); input.current?.focus() }}><X /></button>}
      >
        {(id) => (
          <textarea
            id={id}
            ref={input}
            data-answer
            data-address
            className="answer-wallet"
            aria-invalid={wrong}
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
            onPaste={(event) => { event.preventDefault(); take(event.clipboardData.getData('text'), true) }}
            onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.getData('text'), true) }}
            onChange={(event) => take(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }}
          />
        )}
      </Field>
      <div id="answer-note" className="answer-note">
        {refused ? <Trouble trigger={refused} stop={stop} {...REFUSED[refused.what]} />
          : wrong && problem ? <Trouble trigger={attempts} {...problem}>{own && <button type="button" className="sw-link" onClick={() => setGuide('make')}><span>Make a second wallet</span></button>}</Trouble>
            : twin ? <Trouble trigger={twin} title={`${twin} has this address too.`} text="If that’s right, go on." />
              : (
                <ul className="answer-checks">
                  {has(/^G/.test(person.employee), 'Starts with G')}
                  {has(length === ADDRESS_LENGTH, length > 0 && length < ADDRESS_LENGTH ? `${length} of ${ADDRESS_LENGTH} characters` : `${ADDRESS_LENGTH} characters`)}
                  {has(check.state === 'good', 'Real address')}
                </ul>
              )}
      </div>
      <p className="sr-only" role="status">{check.state === 'good' && !own ? 'This is a real Stellar address.' : ''}</p>
      <div className="answer-tools">
        <Button label="Show me how" icon={<CirclePlay />} tone="secondary" large onClick={() => setGuide('ask')} />
        <Button label="Scan a code" icon={<ScanLine />} tone="secondary" large onClick={() => setScanning(true)} />
      </div>
      <AddressGuideSheet start={guide} onClose={() => setGuide(null)} onPaste={() => { void paste().then(() => setGuide(null)) }} />
      <ScanWalletSheet
        open={scanning}
        onClose={() => setScanning(false)}
        onAddress={(address) => take(address, true)}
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
  const wrong = problem !== null && (attempts > 0 || left)
  const box = useShake<HTMLDivElement>(wrong, attempts)
  const note = account.assetId === 'native' ? 'XLM here is free test money.'
    : conversionPair ? 'Workers can claim this test-USDC as PHPT.' : 'This is free test money.'
  return (
    <div className="answer pay-answer">
      <Field label="Total pay" boxRef={box} state={wrong ? 'bad' : null} end={<span className="answer-unit">{form.assetLabel}</span>}>
        {(id) => (
          <input
            id={id}
            data-answer
            className="answer-amount"
            style={{ ['--digits' as string]: Math.max(1, person.total.length) }}
            aria-describedby="answer-note"
            aria-invalid={wrong}
            value={person.total}
            placeholder="0"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            onBlur={() => setLeft(true)}
            onChange={(event) => form.changeRecipient(person.id, { total: event.target.value.replace(/[^0-9.,]/g, '').slice(0, 16) })}
          />
        )}
      </Field>
      <Note problem={wrong ? problem : null} trigger={attempts}>{note}</Note>
      {payrollAssets.length > 1 && (
        <div className="answer-asset">
          <span className="answer-label" aria-hidden>Pay in</span>
          <Segmented
            label="Pay everyone in"
            options={payrollAssets.map((option) => ({ value: option.id, label: option.id === 'native' ? 'XLM' : option.label }))}
            value={account.assetId}
            disabled={account.funding || account.enabling || account.fundingAsset}
            onChange={form.selectAsset}
          />
        </div>
      )}
    </div>
  )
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
