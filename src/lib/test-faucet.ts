export const TEST_FAUCET_PATH = '/__sweldo_local/test-usdc'
const PUBLIC_FAUCET_PATH = '/api/test-usdc'
export const TEST_USDC_AMOUNT = '25'
const UNCONFIRMED = 'Test funding was not confirmed. Check your wallet before trying again.'

type FaucetAsset = { network: 'Stellar Testnet'; code: 'USDC'; issuer: string; amount: typeof TEST_USDC_AMOUNT }
type LocalTestFaucet = FaucetAsset & { token: string }
export type TestFaucet = LocalTestFaucet | (FaucetAsset & { source: 'live' })
export type TestFundingReceipt = { status: 'funded' | 'already-funded' | 'pending'; amount: string; hash?: string; expiresAt?: number }

async function localTestFaucet(issuer: string): Promise<LocalTestFaucet | null> {
  if (!import.meta.env.DEV || import.meta.env.MODE !== 'week4') return null
  try {
    const response = await fetch(TEST_FAUCET_PATH, { cache: 'no-store' })
    const result = await response.json()
    return response.ok && result.network === 'Stellar Testnet' && result.code === 'USDC' && result.issuer === issuer
      && result.amount === TEST_USDC_AMOUNT && typeof result.token === 'string' ? result : null
  } catch { return null }
}

export async function testUsdcFaucet(issuer: string): Promise<TestFaucet | null> {
  if (!import.meta.env.PROD) return localTestFaucet(issuer)
  try {
    const response = await fetch(PUBLIC_FAUCET_PATH, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    const result = await response.json()
    return response.ok && result?.available === true
      ? { source: 'live', network: 'Stellar Testnet', code: 'USDC', issuer, amount: TEST_USDC_AMOUNT }
      : null
  } catch { return null }
}

export async function requestTestUsdc(faucet: TestFaucet, address: string): Promise<TestFundingReceipt> {
  const local = 'token' in faucet
  const response = await fetch(local ? TEST_FAUCET_PATH : PUBLIC_FAUCET_PATH, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(local && { 'X-Sweldo-Test-Faucet-Token': faucet.token }),
    },
    body: JSON.stringify({ address }),
    signal: AbortSignal.timeout(35_000),
  }).catch(() => { throw new Error(UNCONFIRMED) })
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    const message = local ? result?.error : result?.message
    throw new Error(typeof message === 'string' ? message : UNCONFIRMED)
  }
  if (!local) {
    const match = result?.amount === TEST_USDC_AMOUNT && typeof result.hash === 'string' && /^[a-f0-9]{64}$/.test(result.hash)
    if (match && response.status === 202 && result.status === 'pending') {
      const expiresAt = Number.isSafeInteger(result.expiresAt) ? result.expiresAt : undefined
      return { status: 'pending', amount: result.amount, hash: result.hash, expiresAt }
    }
    if (match && response.status === 200) return { status: 'funded', amount: result.amount, hash: result.hash }
    throw new Error(UNCONFIRMED)
  }
  if (!result) throw new Error(UNCONFIRMED)
  if (!['funded', 'already-funded', 'pending'].includes(result.status) || result.address !== address
    || result.network !== 'Stellar Testnet' || result.issuer !== faucet.issuer
    || (result.status !== 'already-funded' && !/^[a-f0-9]{64}$/.test(result.hash ?? ''))) {
    throw new Error('Invalid Testnet funding receipt. Check the wallet before retrying.')
  }
  return result
}
