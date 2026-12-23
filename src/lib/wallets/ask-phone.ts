import { pendingWallet } from './pending.ts'

// A computer can't open an app on a phone, and Varial doesn't show notifications.
// But a phone that connected before still listens to this browser: whatever it's
// asked is there the moment somebody opens Varial. So coming back is one question
// on that phone, instead of another code to scan.

type Question = {
  topic: string
  /** Once it's out. From then on it waits in Varial. */
  sent: Promise<void>
  /** False when the phone doesn't know this browser any more. */
  answer: Promise<boolean>
  end: () => void
}

/**
 * Why a phone didn't say yes. "declined": somebody said no. "logged out": Varial has no wallet open. "elsewhere": it
 * has another account or network open. "unreached": the question never got there.
 */
export type PhoneTrouble = 'declined' | 'logged out' | 'elsewhere' | 'unreached'

function trouble(message: string): PhoneTrouble {
  if (/reject/i.test(message)) return 'declined'
  if (/authenticated/i.test(message)) return 'logged out'
  return /not found|switch to/i.test(message) ? 'elsewhere' : 'unreached'
}

export function phoneQuestions(send: (topic: string, onSent: () => void) => Promise<boolean>) {
  let out: Question | null = null

  /** Varial shows every question it gets, one after another. So one that's still out there isn't put twice. */
  function ask(topic: string): Question {
    if (out?.topic === topic) return out
    let onSent = () => {}
    let end = () => {}
    const sent = new Promise<void>((resolve) => { onSent = resolve })
    const ended = new Promise<false>((resolve) => { end = () => resolve(false) })
    const question: Question = { topic, sent, answer: Promise.race([send(topic, onSent), ended]), end }
    const over = () => { if (out === question) out = null }
    question.answer.then(over, over)
    out = question
    return question
  }

  return {
    /** Waits for that phone's answer for as long as somebody is there to give it. "gone": it doesn't know this browser any more. */
    async confirm(topic: string, onSent: () => void, signal: AbortSignal): Promise<'yes' | 'gone' | PhoneTrouble> {
      for (;;) {
        const question = ask(topic)
        let waiting = true
        question.sent.then(() => { if (waiting) onSent() })
        try {
          return await pendingWallet(question.answer, signal) ? 'yes' : 'gone'
        } catch (error) {
          if (signal.aborted) throw error
          const message = (error as { message?: string })?.message ?? ''
          // Somebody ended the connection in Varial instead.
          if (/disconnected/i.test(message)) return 'gone'
          // A question runs out after 5 minutes. Finding the phone can take longer.
          if (!/expired/i.test(message)) return trouble(message)
        } finally {
          waiting = false
        }
      }
    },
    /** The connection to that phone is over, so no answer will come. */
    lost(topic: string) {
      if (out?.topic === topic) out.end()
    },
  }
}
