import { testUsdcHandlers } from '../server/test-usdc.mjs'

const refill = testUsdcHandlers()

export function GET(request) {
  return refill.GET(request)
}

export function POST(request) {
  return refill.POST(request)
}
