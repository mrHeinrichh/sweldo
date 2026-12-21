/** Emitted only when the corresponding transaction work actually starts. */
export type TransactionPhase =
  | 'preparing'
  | 'approval'
  | 'submitting'
  /** Stellar's answer got lost on the way back, so the transaction is being looked up by its hash. */
  | 'checking'
  | 'receipt'
export type TransactionProgress = (phase: TransactionPhase) => void
