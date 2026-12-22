import type { useAccount } from '../../state/account'

/**
 * What a wallet still needs before it can pay or be paid, one thing at a time:
 * free test XLM to exist on Testnet at all, a trustline to hold the asset, or
 * some of the asset itself when a local faucet can give it.
 */
export function setupNeeded(account: ReturnType<typeof useAccount>, testUsdc = true): 'fund' | 'trustline' | 'test-usdc' | null {
  if (account.needsFunding) return 'fund'
  if (account.needsTrustline) return 'trustline'
  return testUsdc && account.assetCode === 'USDC' && account.faucet && account.balances?.asset === 0 ? 'test-usdc' : null
}
