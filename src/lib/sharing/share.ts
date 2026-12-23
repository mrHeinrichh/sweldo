import { isActivityWallet, isTransactionHash, isUtcTime, isUuid, type ActivityWallet } from '../activity/events.ts'

// Sharing a test with the Sweldo team. It is required while Sweldo is on
// Testnet: people agree before they can connect a wallet, and nothing is sent
// before that. The opt-in activity log is separate and never leaves the browser.

export const SHARING_KEY = 'sweldo-test-sharing-v1'

/** What made a receipt. `pasted` is one Stellar couldn't be asked about yet. */
export type ReceiptKind = 'payroll' | 'claim' | 'pasted'
export type SharedReceipt = {
  hash: string
  kind: ReceiptKind
  at: string
  /** Pasted by hand, so it may be about something done elsewhere. */
  pasted?: true
}
export type Answers = { ease?: number; confusing?: string; name?: string }

type Step = { connected: true } | { receipt: string } | { answers: Answers }
/** One step of the test that hasn't been saved yet. */
export type WaitingStep = { id: string; at: string; wallet: ActivityWallet | null; step: Step }

export type SharedTest = {
  /** Random ID for this test. It isn't made from a wallet or a person. */
  testId: string
  agreedAt: string
  /** The wallet app used last, or null until one has connected. */
  wallet: ActivityWallet | null
  receipts: SharedReceipt[]
  waiting: WaitingStep[]
  /** When this person told us how it went. */
  answeredAt: string | null
  /** Google has filed one of their payrolls or claims, so they have a folder for screenshots and the recording. */
  filed: boolean
}

export type SharedMessage = { testId: string; agreedAt: string; wallet: ActivityWallet | null } & Step
/** Saved, worth trying again later, or never going to be accepted. */
export type SaveResult = 'saved' | 'again' | 'refused'

type Options = {
  local: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  send: (message: SharedMessage) => Promise<SaveResult>
  /** Runs one sender at a time across tabs, so nothing is sent twice. */
  alone?: <T>(work: () => Promise<T>) => Promise<T>
  now?: () => Date
  newId?: () => string
  wait?: (milliseconds: number) => Promise<unknown>
}

const RETRY_DELAYS_MS = [5_000, 20_000, 60_000]
/** A step nobody could save in three days is let go, so it can't wait in a browser forever. */
const KEEP_TRYING_MS = 3 * 24 * 60 * 60_000
const ANSWER_PATIENCE_MS = 20_000
/** Enough for any test, and short enough for a web address. */
const MOST_LINKS = 20
const KINDS: readonly unknown[] = ['payroll', 'claim', 'pasted']

/** The transaction in a Stellar link, or in a bare hash. */
export function receiptHash(text: string): string | null {
  return text.toLowerCase().match(/(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/)?.[0] ?? null
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isWallet = (value: unknown): value is ActivityWallet | null => value === null || isActivityWallet(value)
const isReceipt = (value: unknown): value is SharedReceipt => (
  isRecord(value) && isTransactionHash(value.hash) && KINDS.includes(value.kind) && isUtcTime(value.at)
)
const isWaiting = (value: unknown): value is WaitingStep => (
  isRecord(value) && isUuid(value.id) && isUtcTime(value.at) && isWallet(value.wallet) && isRecord(value.step)
  && (value.step.connected === true || isTransactionHash(value.step.receipt) || isRecord(value.step.answers))
)

function parse(text: string | null): SharedTest | null {
  try {
    const value: unknown = JSON.parse(text ?? 'null')
    if (!isRecord(value) || !isUuid(value.testId) || !isUtcTime(value.agreedAt)) return null
    return {
      testId: value.testId,
      agreedAt: value.agreedAt,
      wallet: isActivityWallet(value.wallet) ? value.wallet : null,
      receipts: Array.isArray(value.receipts) ? value.receipts.filter(isReceipt) : [],
      waiting: Array.isArray(value.waiting) ? value.waiting.filter(isWaiting) : [],
      answeredAt: isUtcTime(value.answeredAt) ? value.answeredAt : null,
      filed: value.filed === true,
    }
  } catch {
    return null
  }
}

export function createTestSharing({
  local, send,
  alone = (work) => work(),
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}: Options) {
  const listeners = new Set<() => void>()
  const read = () => parse(local.getItem(SHARING_KEY))
  const isWaitingStill = (id: string) => read()?.waiting.some((item) => item.id === id) ?? false

  let state = read()
  let sending: Promise<void> | null = null
  /** Ends the pause between two tries, when there is something new to send. */
  let wake = () => {}

  function reload() {
    state = read()
    wake()
    listeners.forEach((listener) => listener())
  }

  /** Changes the test as it stands now. Does nothing for someone who hasn't agreed. */
  function change(update: (test: SharedTest) => Partial<SharedTest>) {
    const test = read()
    if (!test) return
    local.setItem(SHARING_KEY, JSON.stringify({ ...test, ...update(test) }))
    reload()
  }

  const toSend = (wallet: ActivityWallet | null, step: Step): WaitingStep => ({ id: newId(), at: now().toISOString(), wallet, step })

  /** One try at everything that is waiting, oldest first, including what is added meanwhile. */
  async function sendOnce() {
    const tried = new Set<string>()
    for (;;) {
      // Read again each time: the person may have started over, or another tab may have sent it.
      const test = read()
      const item = test?.waiting.find((entry) => !tried.has(entry.id))
      if (!test || !item) return
      tried.add(item.id)
      const result = await send({ testId: test.testId, agreedAt: test.agreedAt, wallet: item.wallet, ...item.step }).catch((): SaveResult => 'again')
      const expired = now().getTime() - Date.parse(item.at) > KEEP_TRYING_MS
      // A payroll, claim or answers Google kept means this person has a folder now.
      const filed = result === 'saved' && !('connected' in item.step)
      if (result !== 'again' || expired) change((current) => ({ waiting: current.waiting.filter((entry) => entry.id !== item.id), ...(filed ? { filed } : {}) }))
    }
  }

  function flush() {
    wake()
    sending ??= alone(async () => {
      for (let attempt = 0; ; attempt += 1) {
        const before = read()?.waiting.length ?? 0
        await sendOnce()
        const left = read()?.waiting.length ?? 0
        if (!left) return
        // Something got through, so the connection is fine: start the pauses from the shortest again.
        if (left < before) attempt = 0
        if (attempt >= RETRY_DELAYS_MS.length) return
        const added = new Promise<void>((resolve) => { wake = resolve })
        await Promise.race([wait(RETRY_DELAYS_MS[attempt]), added])
        wake = () => {}
      }
    }).catch(() => {}).finally(() => { sending = null })
    return sending
  }

  // Sharing must never interrupt a payment, so a full or blocked storage is ignored here.
  function add(update: (test: SharedTest) => Partial<SharedTest>) {
    try { change(update) } catch { return }
    void flush()
  }

  function addReceipt({ hash, kind, pasted }: Omit<SharedReceipt, 'at'>, wallet?: ActivityWallet) {
    add((test) => test.receipts.some((item) => item.hash === hash) ? {} : {
      wallet: wallet ?? test.wallet,
      receipts: [...test.receipts, { hash, kind, at: now().toISOString(), ...(pasted && { pasted }) }],
      waiting: [...test.waiting, toSend(wallet ?? test.wallet, { receipt: hash })],
    })
  }

  return {
    /** The test being shared, or null until someone agrees. */
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** Re-reads storage after another tab changed it. */
    reload,

    /** Starts a test. False when this browser won't let Sweldo save anything. */
    agree() {
      if (read()) return true
      const test: SharedTest = { testId: newId(), agreedAt: now().toISOString(), wallet: null, receipts: [], waiting: [], answeredAt: null, filed: false }
      try { local.setItem(SHARING_KEY, JSON.stringify(test)) } catch { return false }
      reload()
      return true
    },

    /** Forgets this test, so the next person at this browser agrees for themselves. */
    startOver() {
      local.removeItem(SHARING_KEY)
      reload()
    },

    connected(wallet: ActivityWallet) {
      add((test) => ({ wallet, waiting: [...test.waiting, toSend(wallet, { connected: true })] }))
    },

    /** Call with the hash of a submitted payroll or claim. Its Stellar link is filled in from here on. */
    submitted(kind: 'payroll' | 'claim', hash: string, wallet: ActivityWallet) {
      const valid = receiptHash(hash)
      if (valid) addReceipt({ hash: valid, kind }, wallet)
    },

    /** Adds a receipt someone pasted. */
    pasted: (hash: string, kind: ReceiptKind) => addReceipt({ hash, kind, pasted: true }),

    /** Saves how it went. True once it has arrived, false while it still waits to be sent. */
    async answer(answers: Answers) {
      let id = ''
      try {
        change((test) => {
          const item = toSend(test.wallet, { answers })
          id = item.id
          return { waiting: [...test.waiting, item], answeredAt: item.at }
        })
      } catch {
        // A browser that can't keep the answers sends them once, and still doesn't ask for them again.
        if (!state) return false
        const { testId, agreedAt, wallet } = state
        state = { ...state, answeredAt: now().toISOString() }
        listeners.forEach((listener) => listener())
        return await send({ testId, agreedAt, wallet, answers }).catch(() => 'again') === 'saved'
      }
      if (!id) return false
      const arrived = new Promise<void>((resolve) => {
        const check = () => { if (!isWaitingStill(id)) { listeners.delete(check); resolve() } }
        listeners.add(check)
      })
      void flush()
      await Promise.race([arrived, wait(ANSWER_PATIENCE_MS)])
      return !isWaitingStill(id)
    },

    /** Sends anything left from an earlier visit. */
    resume() { if (read()?.waiting.length) void flush() },
  }
}

/**
 * The Google Form with this test filled in. The template is the form's own
 * link, with `{receipts}` and `{did}` where those answers go.
 */
export function filledForm(template: string, receipts: Pick<SharedReceipt, 'hash' | 'kind'>[], linkTo: (hash: string) => string): string {
  const url = new URL(template)
  const filled = new URLSearchParams()
  const did = new Set(receipts.flatMap(({ kind }) => kind === 'payroll' ? ['Locked a payroll'] : kind === 'claim' ? ['Claimed my pay'] : []))
  for (const [question, answer] of url.searchParams) {
    if (answer === '{receipts}') {
      if (receipts.length) filled.append(question, receipts.slice(-MOST_LINKS).map(({ hash }) => linkTo(hash)).join('\n'))
    } else if (answer === '{did}') {
      if (did.size) for (const item of ['Connected a wallet', ...did]) filled.append(question, item)
    } else filled.append(question, answer)
  }
  url.search = filled.toString()
  return url.toString()
}
