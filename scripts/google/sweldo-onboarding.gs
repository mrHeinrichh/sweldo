/**
 * Sweldo tests: saves every test from the app, and makes a Drive folder for each tester.
 *
 * Set up once:  choose "setUp" at the top, press Run and allow access. Your links appear in the log.
 * Every week:   type the new week in cell B1 of the "Testers" tab. New testers go into a new folder.
 * After a call: paste the Loom link in the tester's row. It is saved in their folder.
 * By itself:    after a tester's first payroll or claim, the app sends screenshots and a recording of the
 *               Sweldo page. They go in their folder, and "Watch the session" plays the recording back.
 * Your own try: use the name "Setup test", then run "removeSetupTests". It must not count as a tester.
 *
 * Testers agree to this before they can connect a wallet. Nothing is sent here before that.
 */

const FIRST_WEEK = 'Sprint 2, Week 2'
const TIME_ZONE = 'Asia/Manila'
const HORIZON = 'https://horizon-testnet.stellar.org'
const MOST_IN_A_DAY = 2000
const APP = 'https://getsweldo.com'
/** The most text one screenshot or one part of a recording may be. */
const MOST_EVIDENCE = 4000000
const SHOT = /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2} [A-Za-z ]{1,40}\.jpg$/
const PART = /^Session \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2} part \d{3}\.json$/
const SESSION_FOLDER = 'Session recording'
const WATCH = 'Watch the session.txt'

const QUESTIONS = {
  name: 'What should we call you?',
  did: 'What did you do in Sweldo?',
  ease: 'How easy was it?',
  confusing: 'What confused you, or stopped you?',
  realPay: 'What would you need before using it for real pay?',
  receipts: 'Your Stellar receipt links',
  agree: 'Before you send',
}
const PASTE_LINKS = 'Sweldo fills this in when you open the form from the app. Empty? Open your receipt on Stellar Expert, copy its address and paste it here, one per line. Receipts publicly show wallets and amounts.'
const AGREE = 'I agree that Sweldo saves my answers and receipts, and shows them to the Stellar grant team.'
const NO_NAME = 'No name given'
const DID = { payroll: 'Locked a payroll', claim: 'Claimed my pay' }
const WALLET_APPS = { 'varial-extension': 'Varial extension', 'varial-app': 'Varial app', xbull: 'xBull' }

const FOLDERS = {
  feedback: 'Interview and user feedback',
  screenshots: 'Screenshots',
  transactions: 'Transaction or wallet activity',
  other: 'Other supporting evidence',
}

const TESTERS = ['Week', 'User', 'Name', 'First test', 'What they did', 'How easy (1-5)', 'Wallets', 'Receipts', 'Test ID', 'Agreed', 'Folder', 'Loom link', 'Session']
const WEEK = 0, USER = 1, NAME = 2, DONE = 4, EASE = 5, WALLETS = 6, RECEIPTS = 7, TEST_ID = 8, FOLDER = 10, LOOM = 11, SESSION = 12
const FIRST_ROW = 4
const ACTIVITY = ['Time', 'Test ID', 'What happened', 'Wallet app', 'Stellar receipt']
const USAGE = ['Day', 'Testers', 'Wallet connected', 'Payroll locked', 'Pay claimed', 'Feedback sent']

// ---------------------------------------------------------------- Set up

/** Makes the form and the sheet. Run it again at any time to see the links. */
function setUp() {
  const saved = PropertiesService.getScriptProperties()
  if (!saved.getProperty('SHEET')) {
    const form = makeForm()
    const book = SpreadsheetApp.create('Sweldo testers')
    book.setSpreadsheetTimeZone(TIME_ZONE)
    const list = book.getSheets()[0].setName('Testers')
    list.getRange('A1:B1').setValues([['This week', FIRST_WEEK]]).setFontWeight('bold')
    list.getRange(FIRST_ROW - 1, 1, 1, TESTERS.length).setValues([TESTERS]).setFontWeight('bold')
    list.setFrozenRows(FIRST_ROW - 1)
    const activity = book.insertSheet('Activity')
    activity.getRange(1, 1, 1, ACTIVITY.length).setValues([ACTIVITY]).setFontWeight('bold')
    activity.setFrozenRows(1)
    makeUsage(book.insertSheet('Usage'))
    form.setDestination(FormApp.DestinationType.SPREADSHEET, book.getId())
    ScriptApp.newTrigger('whenFormIsSent').forForm(form).onFormSubmit().create()
    ScriptApp.newTrigger('whenSheetIsEdited').forSpreadsheet(book).onEdit().create()
    saved.setProperties({ FORM: form.getId(), SHEET: book.getId() })
  }
  const form = FormApp.openById(saved.getProperty('FORM'))
  form.getItems().filter((item) => item.getTitle() === QUESTIONS.receipts).forEach((item) => item.setHelpText(PASTE_LINKS))
  Logger.log('Form for testers: ' + form.getPublishedUrl())
  Logger.log('Your testers sheet: ' + SpreadsheetApp.openById(saved.getProperty('SHEET')).getUrl())
}

/** Removes your own tries: every tester with "setup test" in their name. Their folders go to the trash. */
function removeSetupTests() {
  const isSetup = (name) => /setup test/i.test(name)
  oneAtATime(() => {
    const list = tab('Testers')
    const activity = tab('Activity')
    testerRows().map((row, at) => ({ row, at })).filter(({ row }) => isSetup(row[NAME])).reverse().forEach(({ row, at }) => {
      const ids = row[TEST_ID].split('\n').concat(`${row[USER]}, ${row[WEEK]}`)
      for (let line = activity.getLastRow(); line > 1; line -= 1) {
        if (ids.includes(activity.getRange(line, 2).getDisplayValue())) activity.deleteRow(line)
      }
      const folder = openFolder(row[FOLDER])
      if (folder) folder.setTrashed(true)
      list.deleteRow(FIRST_ROW + at)
    })
    const form = FormApp.openById(PropertiesService.getScriptProperties().getProperty('FORM'))
    form.getResponses().forEach((response) => {
      const name = response.getItemResponses().find((item) => item.getItem().getTitle() === QUESTIONS.name)
      if (name && isSetup(name.getResponse())) form.deleteResponse(response.getId())
    })
    const copies = list.getParent().getSheets().find((sheet) => sheet.getFormUrl())
    for (let line = copies ? copies.getLastRow() : 0; line > 1; line -= 1) {
      if (isSetup(copies.getRange(line, 2).getDisplayValue())) copies.deleteRow(line)
    }
  })
  Logger.log('Done. Setup tests are gone.')
}

function makeForm() {
  const form = FormApp.create('Sweldo tester feedback', true)
  form.setDescription('Thank you for testing Sweldo. It takes two minutes. Sweldo runs on Stellar Testnet, so no real money is used. Never share your recovery phrase, here or anywhere.')
  form.setConfirmationMessage('Thank you. Your answers are saved.')
  form.addTextItem().setTitle(QUESTIONS.name).setHelpText('A first name or nickname is enough.').setRequired(true)
  form.addCheckboxItem().setTitle(QUESTIONS.did).setChoiceValues(['Connected a wallet', DID.payroll, DID.claim])
  form.addScaleItem().setTitle(QUESTIONS.ease).setBounds(1, 5).setLabels('Very hard', 'Very easy')
  form.addParagraphTextItem().setTitle(QUESTIONS.confusing)
  form.addParagraphTextItem().setTitle(QUESTIONS.realPay)
  form.addParagraphTextItem().setTitle(QUESTIONS.receipts).setHelpText(PASTE_LINKS)
  form.addCheckboxItem().setTitle(QUESTIONS.agree).setChoiceValues([AGREE]).setRequired(true)
  return form
}

/** Activity in the last 14 days, counted by the sheet itself from the Activity tab. */
function makeUsage(sheet) {
  const rows = []
  for (let row = 2; row <= 15; row += 1) {
    const onThisDay = `Activity!$A:$A,">="&$A${row},Activity!$A:$A,"<"&$A${row}+1`
    rows.push([
      `=TODAY()-${15 - row}`,
      `=IFERROR(COUNTUNIQUEIFS(Activity!$B:$B,${onThisDay}),0)`,
      ...['C', 'D', 'E', 'F'].map((column) => `=COUNTIFS(Activity!$C:$C,${column}$1,${onThisDay})`),
    ])
  }
  const allTime = ['="All time"', '=IFERROR(COUNTUNIQUE(Activity!$B$2:$B),0)', ...['C', 'D', 'E', 'F'].map((column) => `=COUNTIF(Activity!$C:$C,${column}$1)`)]
  sheet.getRange(1, 1, 1, USAGE.length).setValues([USAGE]).setFontWeight('bold')
  sheet.getRange(2, 1, rows.length, USAGE.length).setFormulas(rows)
  sheet.getRange(2, 1, rows.length, 1).setNumberFormat('d mmm')
  sheet.getRange(17, 1, 1, USAGE.length).setFormulas([allTime]).setFontWeight('bold')
  sheet.insertChart(sheet.newChart().asColumnChart().addRange(sheet.getRange('A1:A15')).addRange(sheet.getRange('C1:F15'))
    .setNumHeaders(1).setOption('title', 'Sweldo on Stellar Testnet, last 14 days').setPosition(2, 8, 0, 0).build())
}

// ---------------------------------------------------------------- What starts the script

/** The app sends each step of a test here, once the tester has agreed. It answers saved, again or refused. */
function doPost(e) {
  let sent
  try { sent = JSON.parse(e.postData.contents) } catch (error) { return reply('refused') }
  if (!sent || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sent.testId) || !(Date.parse(sent.agreedAt) < Date.now() + 600000)) return reply('refused')
  if (tooManyToday()) return reply('again')
  if (sent.evidence) return reply(saveEvidence(sent))
  if (sent.receipt) return reply(saveReceipt(sent))
  if (sent.answers) return reply(saveAnswers(sent))
  if (!WALLET_APPS[sent.wallet]) return reply('refused')
  oneAtATime(() => addActivity(new Date(), sent, 'Wallet connected'))
  return reply('saved')
}

/** A payroll or a claim. It only counts if Stellar confirms it. */
function saveReceipt(sent) {
  const [hash] = receiptHashes(sent.receipt)
  if (!hash) return 'refused'
  const receipt = readReceipt(hash)
  if (receipt.again) return 'again'
  if (!receipt.confirmed) return 'refused'
  return oneAtATime(() => {
    fileTest({ testId: sent.testId, agreed: new Date(sent.agreedAt), wallet: sent.wallet, receipts: [receipt] })
    return 'saved'
  })
}

/** What a tester told the app. Their first receipt always comes before this. */
function saveAnswers(sent) {
  return oneAtATime(() => {
    const tester = testerRows().find((row) => row[TEST_ID].includes(sent.testId))
    if (!tester) return 'again'
    const answers = {
      [QUESTIONS.name]: short(sent.answers.name, 80) || tester[NAME].split('\n')[0] || NO_NAME,
      [QUESTIONS.did]: tester[DONE].split('\n'),
      [QUESTIONS.ease]: [1, 2, 3, 4, 5].includes(sent.answers.ease) ? sent.answers.ease : '',
      [QUESTIONS.confusing]: short(sent.answers.confusing, 2000),
      [QUESTIONS.realPay]: short(sent.answers.realPay, 2000),
      [QUESTIONS.receipts]: tester[RECEIPTS],
      [QUESTIONS.agree]: [AGREE],
    }
    addToForm(answers)
    fileTest({ testId: sent.testId, agreed: new Date(sent.agreedAt), wallet: sent.wallet, receipts: [], answers })
    return 'saved'
  })
}

/**
 * A screenshot or part of a recording of the Sweldo page. It waits for the tester's first payroll or claim,
 * which makes their folder. Both are named by the time they were made, so the same one is kept once.
 */
function saveEvidence(sent) {
  const { kind, name, data } = sent.evidence || {}
  const shape = kind === 'screenshot' ? SHOT : kind === 'recording' ? PART : null
  if (!shape || !shape.test(String(name)) || typeof data !== 'string' || !data || data.length > MOST_EVIDENCE) return 'refused'
  let image = null
  if (kind === 'screenshot') {
    try { image = Utilities.newBlob(Utilities.base64Decode(data), 'image/jpeg', name) } catch (error) { return 'refused' }
  } else {
    try { if (!Array.isArray(JSON.parse(data))) return 'refused' } catch (error) { return 'refused' }
  }
  return oneAtATime(() => {
    const rows = testerRows()
    const at = rows.findIndex((row) => row[TEST_ID].includes(sent.testId))
    const folder = at >= 0 && openFolder(rows[at][FOLDER])
    if (!folder) return 'again'
    if (image) {
      const shots = inside(folder, FOLDERS.screenshots)
      if (!shots.getFilesByName(name).hasNext()) shots.createFile(image)
      return 'saved'
    }
    const other = inside(folder, FOLDERS.other)
    const session = inside(other, SESSION_FOLDER)
    if (!session.getFilesByName(name).hasNext()) session.createFile(name, data, 'application/json')
    const watch = `${APP}/#/replay/${session.getId()}`
    if (!other.getFilesByName(WATCH).hasNext()) {
      other.createFile(WATCH, `Watch this tester's time in Sweldo:\n${watch}\n\nIt replays what they saw and did on the Sweldo page. Names they typed into a payroll show as dots.\n`)
    }
    const list = tab('Testers')
    const heading = list.getRange(FIRST_ROW - 1, SESSION + 1)
    if (!heading.getDisplayValue()) heading.setValue(TESTERS[SESSION]).setFontWeight('bold')
    if (!rows[at][SESSION]) list.getRange(FIRST_ROW + at, SESSION + 1).setValue(watch)
    return 'saved'
  })
}

/**
 * Hands a tester's recording to the Sweldo page that plays it back. Only a recording this script made can be
 * read here: a "Session recording" folder in a tester's folder, in one of this script's week folders.
 */
function doGet(e) {
  const session = sessionFolder(String((e && e.parameter && e.parameter.recording) || ''))
  if (!session) return reply('refused')
  const parts = []
  const files = session.getFiles()
  while (files.hasNext()) {
    const file = files.next()
    if (!file.isTrashed() && PART.test(file.getName())) parts.push([file.getName(), file.getBlob().getDataAsString()])
  }
  parts.sort((a, b) => (a[0] < b[0] ? -1 : 1))
  return ContentService.createTextOutput(JSON.stringify({ result: 'saved', parts: parts.map((part) => part[1]) })).setMimeType(ContentService.MimeType.JSON)
}

function sessionFolder(id) {
  if (!/^[\w-]{10,100}$/.test(id)) return null
  try {
    const session = DriveApp.getFolderById(id)
    const other = parentOf(session)
    const user = other && parentOf(other)
    const week = user && parentOf(user)
    if (session.isTrashed() || session.getName() !== SESSION_FOLDER || !week || other.getName() !== FOLDERS.other) return null
    const saved = PropertiesService.getScriptProperties().getProperties()
    const weeks = Object.keys(saved).filter((key) => key.startsWith('FOLDER ')).map((key) => saved[key])
    return weeks.includes(week.getUrl()) ? session : null
  } catch (error) {
    return null
  }
}

function parentOf(folder) {
  const parents = folder.getParents()
  return parents.hasNext() ? parents.next() : null
}

/** Someone filled in the form by hand. */
function whenFormIsSent(e) {
  // Google also calls this for the answers the app saved. Those are filed already, once the lock is free.
  if (oneAtATime(() => CacheService.getScriptCache().get(e.response.getId()))) return
  const answers = {}
  e.response.getItemResponses().forEach((item) => { answers[item.getItem().getTitle()] = item.getResponse() })
  const receipts = receiptHashes(answers[QUESTIONS.receipts]).map(readReceipt)
  oneAtATime(() => fileTest({ agreed: new Date(), receipts, answers }))
}

/** A Loom link pasted in a tester's row is saved in their folder. */
function whenSheetIsEdited(e) {
  const sheet = e.range.getSheet()
  if (sheet.getName() !== 'Testers' || e.range.getColumn() !== LOOM + 1) return
  for (let row = Math.max(FIRST_ROW, e.range.getRow()); row <= e.range.getLastRow(); row += 1) {
    const link = sheet.getRange(row, LOOM + 1).getDisplayValue().trim()
    const folder = openFolder(sheet.getRange(row, FOLDER + 1).getDisplayValue())
    if (!link || !folder) continue
    const other = inside(folder, FOLDERS.other)
    const old = other.getFilesByName('Loom link.txt')
    while (old.hasNext()) old.next().setTrashed(true)
    other.createFile('Loom link.txt', link + '\n')
  }
}

// ---------------------------------------------------------------- The folder and row for each tester

function fileTest({ testId, agreed, wallet, receipts, answers }) {
  const list = tab('Testers')
  const rows = testerRows()
  const confirmed = receipts.filter((receipt) => receipt.confirmed)
  const unseen = receipts.filter((receipt) => !alreadySaved(receipt))
  const fresh = unseen.filter((receipt) => receipt.confirmed)
  const wallets = unique(confirmed.map((receipt) => receipt.wallet))
  // The same browser or the same wallet is the same person, in any week, so nobody is counted twice.
  const at = rows.findIndex((row) => (testId && row[TEST_ID].includes(testId)) || wallets.some((address) => row[WALLETS].includes(address)))
  const week = at >= 0 ? rows[at][WEEK] : list.getRange('B1').getDisplayValue()
  const numbers = rows.filter((row) => row[WEEK] === week).map((row) => Number(row[USER].replace('User ', '')) || 0)
  const user = at >= 0 ? rows[at][USER] : 'User ' + (Math.max(0, ...numbers) + 1)
  const folder = (at >= 0 && openFolder(rows[at][FOLDER])) || makeFolders(week, user)

  if (unseen.length || at < 0) addToFile(inside(folder, FOLDERS.transactions), 'Stellar receipts.txt', receiptsText(unseen))
  if (answers) addToFile(inside(folder, FOLDERS.feedback), 'Answers.txt', answersText(answers))
  const who = { testId: testId || (at >= 0 && rows[at][TEST_ID].split('\n')[0]) || `${user}, ${week}`, wallet }
  fresh.forEach((receipt) => addActivity(receipt.date, who, receipt.kind === 'claim' ? 'Pay claimed' : 'Payroll locked', receipt.link))
  if (answers) addActivity(new Date(), who, 'Feedback sent')

  const name = answers && answers[QUESTIONS.name] !== NO_NAME ? answers[QUESTIONS.name] : ''
  const did = confirmed.map((receipt) => DID[receipt.kind])
  const links = confirmed.map((receipt) => receipt.link)
  if (at < 0) {
    list.appendRow([
      week, user, name, time(new Date()), unique(['Connected a wallet', ...did]).join('\n'), answers ? answers[QUESTIONS.ease] || '' : '',
      wallets.join('\n'), links.join('\n'), testId || '', time(agreed), folder.getUrl(), '', '',
    ].map(plain))
    return
  }
  const set = (column, value) => list.getRange(FIRST_ROW + at, column + 1).setValue(plain(value))
  const merge = (column, values) => set(column, unique(rows[at][column].split('\n').concat(values)).join('\n'))
  merge(NAME, [name]) // Two names in one row: check whether they are two people.
  merge(DONE, did)
  merge(WALLETS, wallets)
  merge(RECEIPTS, links)
  merge(TEST_ID, [testId])
  if (answers && answers[QUESTIONS.ease]) set(EASE, answers[QUESTIONS.ease])
  set(FOLDER, folder.getUrl())
}

function makeFolders(week, user) {
  const folder = weekFolder(week).createFolder(user)
  Object.values(FOLDERS).forEach((name) => folder.createFolder(name))
  return folder
}

/** One main folder for each week. This is the one to share with the grant team. */
function weekFolder(week) {
  const saved = PropertiesService.getScriptProperties()
  const made = openFolder(saved.getProperty('FOLDER ' + week))
  if (made) return made
  const folder = DriveApp.createFolder('Sweldo onboarding - ' + week)
  saved.setProperty('FOLDER ' + week, folder.getUrl())
  return folder
}

function answersText(answers) {
  const lines = Object.values(QUESTIONS).filter((question) => question !== QUESTIONS.receipts).map((question) => {
    const answer = [].concat(answers[question] === undefined ? '' : answers[question]).join(', ')
    return `${question}\n${answer || 'No answer'}`
  })
  return [`Sent ${time(new Date())} (Manila)`].concat(lines).join('\n\n') + '\n'
}

function receiptsText(receipts) {
  if (!receipts.length) return 'No Stellar receipt yet.\n'
  const lines = receipts.map((receipt) => [receipt.text, receipt.date && time(receipt.date) + ' (Manila)', receipt.wallet && `Wallet ${receipt.wallet}`, receipt.link].filter(Boolean).join('\n'))
  return [`Checked on Stellar Testnet, ${time(new Date())} (Manila)`].concat(lines).join('\n\n') + '\n'
}

// ---------------------------------------------------------------- What Stellar says

/** The transaction hashes in what someone typed, pasted or sent. */
function receiptHashes(text) {
  return unique(String(text || '').toLowerCase().match(/\b[0-9a-f]{64}\b/g) || []).slice(0, 20)
}

/** Reads a receipt from Stellar itself. What was typed or sent about it is never trusted. */
function readReceipt(hash) {
  const link = 'https://stellar.expert/explorer/testnet/tx/' + hash
  const no = (text, again) => ({ link, confirmed: false, text, again: Boolean(again) })
  try {
    const transaction = horizon('/transactions/' + hash)
    if (!transaction) return no('Not found on Stellar Testnet', true)
    if (!transaction.successful) return no('This transaction failed on Stellar')
    const effects = horizon(`/transactions/${hash}/effects?limit=200`)._embedded.records
    const locked = effects.filter((effect) => effect.type === 'claimable_balance_created')
    const claimed = effects.filter((effect) => effect.type === 'claimable_balance_claimed')
    const yes = (kind, wallet, text) => ({ link, confirmed: true, kind, wallet, text, date: new Date(transaction.created_at) })
    if (locked.length) return yes('payroll', transaction.source_account, `Payroll locked: ${locked.length} ${locked.length === 1 ? 'payout' : 'payouts'}, ${total(locked)}`)
    if (!claimed.length) return no('Not a Sweldo payroll or claim')
    // Stellar records a worker's claim and an employer's cancellation the same way. Whoever made the balance tells them apart.
    const wallet = claimed[0].account
    const made = horizon(`/claimable_balances/${claimed[0].balance_id}/operations?order=asc&limit=1`)._embedded.records[0]
    if (made && made.source_account === wallet) return no(`Payroll cancelled: ${total(claimed)} returned`)
    return yes('claim', wallet, `Pay claimed: ${total(claimed)}`)
  } catch (error) {
    return no('Stellar could not be reached, so this receipt was not checked', true)
  }
}

function horizon(path) {
  for (let tries = 1; ; tries += 1) {
    const response = UrlFetchApp.fetch(HORIZON + path, { muteHttpExceptions: true })
    const code = response.getResponseCode()
    if (code === 200) return JSON.parse(response.getContentText())
    if (code === 404) return null
    if (tries === 3) throw new Error('Stellar answered ' + code)
    Utilities.sleep(2000 * tries)
  }
}

function total(effects) {
  const sums = {}
  effects.forEach(({ asset, amount }) => {
    const code = asset === 'native' ? 'XLM' : asset.split(':')[0]
    sums[code] = (sums[code] || 0) + Number(amount)
  })
  return Object.keys(sums).map((code) => `${Math.round(sums[code] * 1e7) / 1e7} ${code}`).join(' and ')
}

// ---------------------------------------------------------------- The sheet and the form

function tab(name) {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET')).getSheetByName(name)
}

function testerRows() {
  const list = tab('Testers')
  const count = list.getLastRow() - FIRST_ROW + 1
  return count < 1 ? [] : list.getRange(FIRST_ROW, 1, count, TESTERS.length).getDisplayValues()
}

function alreadySaved(receipt) {
  return testerRows().some((row) => row[RECEIPTS].includes(receipt.link))
}

function addActivity(date, { testId, wallet }, what, link) {
  tab('Activity').appendRow([date, testId, what, WALLET_APPS[wallet] || '', link || ''])
}

/** Saves answers from the app as a normal response, so the form holds every tester's feedback. */
function addToForm(answers) {
  const form = FormApp.openById(PropertiesService.getScriptProperties().getProperty('FORM'))
  const as = { TEXT: 'asTextItem', PARAGRAPH_TEXT: 'asParagraphTextItem', CHECKBOX: 'asCheckboxItem', SCALE: 'asScaleItem' }
  const response = form.createResponse()
  form.getItems().forEach((item) => {
    const answer = answers[item.getTitle()]
    if (answer) response.withItemResponse(item[as[String(item.getType())]]().createResponse(answer))
  })
  CacheService.getScriptCache().put(response.submit().getId(), 'from the app', 21600)
}

// ---------------------------------------------------------------- Small helpers

function oneAtATime(work) {
  const lock = LockService.getScriptLock()
  lock.waitLock(30000)
  try { return work() } finally { lock.releaseLock() }
}

/** The app's address is public, so a flood of requests stops here. */
function tooManyToday() {
  const saved = PropertiesService.getScriptProperties()
  const today = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd')
  const [day, count] = (saved.getProperty('TODAY') || '').split(' ')
  const next = day === today ? Number(count) + 1 : 1
  saved.setProperty('TODAY', `${today} ${next}`)
  return next > MOST_IN_A_DAY
}

function inside(folder, name) {
  const found = folder.getFoldersByName(name)
  return found.hasNext() ? found.next() : folder.createFolder(name)
}

function addToFile(folder, name, text) {
  const found = folder.getFilesByName(name)
  if (!found.hasNext()) return folder.createFile(name, text)
  const file = found.next()
  return file.setContent(file.getBlob().getDataAsString() + '\n' + text)
}

/** The folder behind a link, or nothing if it was deleted. */
function openFolder(link) {
  try {
    const folder = DriveApp.getFolderById(String(link).match(/folders\/([\w-]+)/)[1])
    return folder.isTrashed() ? null : folder
  } catch (error) {
    return null
  }
}

function time(date) {
  return Utilities.formatDate(date, TIME_ZONE, 'd MMMM yyyy, HH:mm')
}

/** Text that a sheet can't mistake for a formula. */
function plain(value) {
  return /^[=+\-@]/.test(String(value)) ? "'" + value : value
}

function short(text, length) {
  return String(text || '').trim().slice(0, length)
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify({ result })).setMimeType(ContentService.MimeType.JSON)
}
