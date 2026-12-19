import { navigate } from '../../app/router'
import type { ReceiptKind } from '../../lib/sharing/share'
import { formWith, testSharing, useSharedTest } from '../../state/sharing'
import { Button } from '../../ui/Button'
import { ExternalLink } from '../../ui/ExternalLink'
import { FEEDBACK_PATH } from './steps'

/** True after someone's first payroll or claim, until they have said how it went. */
export function useAskForFeedback() {
  const test = useSharedTest()
  return testSharing.required && test !== null && test.answeredAt === null
}

export const FeedbackButton = () => <Button label="Tell us how it went" large onClick={() => navigate(FEEDBACK_PATH)} />

/** Where answers aren't sent from the app, the Google Form opens with this receipt already in it. */
export function FeedbackFormLink({ hash, kind, className }: { hash: string; kind: ReceiptKind; className?: string }) {
  const link = testSharing.required ? null : formWith([{ hash, kind }])
  return link ? <ExternalLink href={link} label="Tell us how it went" small={!className} className={className} /> : null
}
