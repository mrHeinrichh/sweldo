import type { ReceiptKind } from '../../lib/sharing/share'
import { formWith, testSharing } from '../../state/sharing'
import { ExternalLink } from '../../ui/ExternalLink'

/** Where answers aren't sent from the app, the Google Form opens with this receipt already in it. */
export function FeedbackFormLink({ hash, kind, className }: { hash: string; kind: ReceiptKind; className?: string }) {
  const link = testSharing.required ? null : formWith([{ hash, kind }])
  return link ? <ExternalLink href={link} label="Tell us how it went" small={!className} className={className} /> : null
}
