import { Networks, type Horizon } from '@stellar/stellar-sdk'
import type { ConversionQuote } from './claim-convert.ts'
import { approveConversion, type ApprovalOptions, type ConversionWallet } from './conversion-approval.ts'
import { quietAccount, signXdr } from './wallets'

/** Whichever wallet is connected. */
const connected: ConversionWallet = {
  account: quietAccount,
  sign: (xdr, address) => signXdr(xdr, address, Networks.TESTNET),
}

/** Claims a payday and turns it into PHPT, approved in the wallet that is connected. */
export function claimAndConvert(server: Horizon.Server, quote: ConversionQuote, options: ApprovalOptions) {
  return approveConversion(connected, server, quote, options)
}
