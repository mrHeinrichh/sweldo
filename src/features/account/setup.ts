import { spendableXlm } from '../../lib/wallet-funds.ts'
import { TEST_USDC_AMOUNT } from '../../lib/test-faucet.ts'
import type { useAccount } from '../../state/account'

type Account = ReturnType<typeof useAccount>
/** One Stellar reserve and one operation fee for a new trustline. */
const TRUSTLINE_XLM = 0.50001

export function needsXlmForTrustline(account: Account) {
  return account.needsTrustline && account.balances !== null && spendableXlm(account.balances) < TRUSTLINE_XLM
}

export function canRefillTestUsdc(account: Account): boolean {
  const balance = account.balances?.asset
  if (account.assetCode !== 'USDC' || !account.faucet || account.needsFunding || account.needsTrustline
    || balance === undefined || !Number.isFinite(balance) || balance < 0) return false
  return 'source' in account.faucet ? balance < Number(TEST_USDC_AMOUNT) : balance === 0
}

/** The next step for a wallet that needs XLM, a trustline, or test-USDC. */
export function setupNeeded(account: Account, testUsdc = true): 'fund' | 'trustline' | 'test-usdc' | null {
  if (account.needsFunding || needsXlmForTrustline(account)) return 'fund'
  if (account.needsTrustline) return 'trustline'
  return testUsdc && canRefillTestUsdc(account) ? 'test-usdc' : null
}
