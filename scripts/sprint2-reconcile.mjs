#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { activityCsv, CSV_COLUMNS } from '../src/lib/activity/csv.ts'
import { isActivityEvent } from '../src/lib/activity/events.ts'
import { checkOnLedger } from '../src/lib/activity/ledger.ts'
import { summarize } from '../src/lib/activity/summary.ts'
import { explorer } from '../src/lib/explorer.ts'
import { horizonReader, mapLimited } from '../src/lib/payroll-ledger.ts'

// Holds a file saved with "Download as CSV" against Stellar Testnet, away from
// the browser that made it. It only reads: it needs no wallet and sends nothing.

/** The records in the file. Throws on a line Sweldo would not have written, so nothing extra can hide in it. */
export function readActivityCsv(text) {
  const [header, ...lines] = text.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n')
  if (header !== CSV_COLUMNS.join(',')) throw new Error('This is not an activity file from Sweldo: its columns are different.')
  return lines.map((line, index) => {
    const cells = line.split(',')
    const cell = (name) => cells[CSV_COLUMNS.indexOf(name)]
    const event = {
      schemaVersion: Number(cell('schema_version')), eventId: cell('event_id'), type: cell('event_type'), time: cell('time_utc'),
      sessionId: cell('session_id'), wallet: cell('wallet'), network: cell('network'),
      ...(cell('transaction_hash') && { transactionHash: cell('transaction_hash') }),
    }
    if (!isActivityEvent(event) || activityCsv([event]).split('\r\n')[1] !== line) throw new Error(`Line ${index + 2} is not a record Sweldo writes.`)
    return event
  })
}

const REASONS = { failed: 'it failed on Stellar', mismatch: 'on Stellar it is something else' }

/** Every record, with what is wrong with it, or null. Payments are checked by the rules they were recorded with. */
export async function reconcileFile(text, read) {
  const events = readActivityCsv(text)
  const seen = new Set()
  const repeated = events.map(({ eventId, transactionHash }) => {
    const again = seen.has(eventId) || seen.has(transactionHash)
    seen.add(eventId)
    if (transactionHash) seen.add(transactionHash)
    return again
  })
  const problems = await mapLimited(events, async (event) => {
    if (repeated[events.indexOf(event)]) return 'it is in the file twice'
    if (!event.transactionHash) return null
    const answer = await checkOnLedger(event.type, event.transactionHash, read)
    if (answer.status === 'pending') return 'Stellar does not list it'
    if (answer.status === 'rejected') return REASONS[answer.reason]
    return answer.time === event.time ? null : `its ledger closed at ${answer.time}`
  })
  return { events, problems }
}

export function report({ events, problems }) {
  const { payrolls, claims, connections, sessions } = summarize(events)
  const wrong = problems.filter(Boolean).length
  const payments = payrolls + claims
  return [
    ...events.map((event, index) => [
      problems[index] ? 'WRONG' : 'ok   ', event.time, event.type.padEnd(26),
      event.transactionHash ? explorer.transaction(event.transactionHash) : 'approved in the wallet, so not on Stellar',
      ...(problems[index] ? [`<- ${problems[index]}`] : []),
    ].join('  ')),
    '',
    `Payrolls locked     ${payrolls}`,
    `Claims              ${claims}`,
    `Wallet connections  ${connections}`,
    `Sessions            ${sessions}`,
    '',
    wrong
      ? `${wrong} of ${events.length} records ${wrong === 1 ? 'does' : 'do'} not hold up.`
      : payments
        ? `${payments === 1 ? 'The one payment matches' : `All ${payments} payments match`} Stellar Testnet. None is repeated. Connections and sessions don't count people.`
        : 'It holds no payment, so there is nothing to compare with Stellar.',
  ].join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [file] = process.argv.slice(2)
    if (!file) throw new Error('Use: npm run sprint2:reconcile -- sweldo-activity-YYYY-MM-DD.csv')
    const result = await reconcileFile(await readFile(file, 'utf8'), horizonReader())
    console.log(`${basename(file)}\n\n${report(result)}`)
    if (result.problems.some(Boolean)) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
