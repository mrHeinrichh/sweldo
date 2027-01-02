import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// Dark mode is switched on and off in the wallet menu. What can be read on every page, in both, was measured in a browser.

const root = new URL('../', import.meta.url)
const read = (file) => readFileSync(new URL(file, root), 'utf8')
const tokens = read('src/styles/tokens.css')
const block = (selector) => {
  const rule = tokens.slice(tokens.indexOf(`\n${selector} {`)).match(/\{([^}]*)\}/)[1]
  return Object.fromEntries([...rule.matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]))
}
const light = block(':root, .on-paper')
const dark = { ...light, ...block(":root[data-theme='dark']") }
const MODES = { light, dark }

const channels = (hex) => (hex.length === 4 ? [...hex.slice(1)].map((digit) => digit + digit) : hex.slice(1).match(/../g)).map((pair) => parseInt(pair, 16))
const brightness = (hex) => channels(hex).map((value) => value / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
const contrast = (one, other) => { const [less, more] = [brightness(one), brightness(other)].sort((a, b) => a - b); return (more + 0.05) / (less + 0.05) }
const apart = (mode, front, behind, least) => {
  const colours = MODES[mode], has = contrast(colours[front] ?? front, colours[behind])
  assert.ok(has >= least, `${mode}: ${front} on ${behind} is ${has.toFixed(2)} to 1, and has to be ${least}`)
}

test('words can be read on everything they stand on, in the light and in the dark', () => {
  const GROUND = ['--paper', '--sheet', '--card', '--greenbar']
  for (const mode of ['light', 'dark']) {
    for (const ground of GROUND) for (const word of ['--ink', '--ink-muted', '--stamp', '--payday', '--danger']) apart(mode, word, ground, 4.5)
    apart(mode, '--stamp', '--stamp-wash', 4.5)
    apart(mode, '--payday', '--payday-wash', 4.5)
    apart(mode, '--danger', '--danger-wash', 4.5)
    for (const wash of ['--caution-wash', '--sun-wash', '--danger-wash', '--stamp-wash']) apart(mode, '--ink', wash, 7)
    for (const ground of ['--paper', '--sheet', '--card', '--caution-wash']) apart(mode, '--caution', ground, 4.5)
    // The open wallet button, the chosen half of a switch, the small message.
    apart(mode, '--on-ink', '--ink', 7)
    apart(mode, '--on-ink-stamp', '--ink', 4.5)
    // The edge of a box to type in, and of the dark mode switch while it's off.
    for (const ground of GROUND.slice(0, 3)) apart(mode, '--field-edge', ground, 3)
  }
})

test('white words on a filled button can be read, with a pointer on it as well', () => {
  for (const mode of ['light', 'dark']) for (const name of ['stamp', 'payday', 'danger']) for (const fill of [`--${name}-fill`, `--${name}-fill-deep`]) apart(mode, '#FFFFFF', fill, 4.5)
})

test('a tint is made of the colour it’s named after', () => {
  for (const [mode, colours] of Object.entries(MODES)) for (const name of ['ink', 'stamp', 'payday', 'danger']) assert.equal(colours[`--${name}-rgb`], channels(colours[`--${name}`]).join(' '), `${mode}: --${name}-rgb`)
  assert.equal(dark['--shade'], '0 0 0', 'a shadow in the dark is dark, not a light round everything')
})

test('dark mode names no colour that light mode hasn’t got, and leaves out only what is the same in both', () => {
  const inDark = Object.keys(block(":root[data-theme='dark']"))
  assert.deepEqual(inDark.filter((name) => !(name in light) && name !== '--guide-wall'), [])
  assert.deepEqual(Object.keys(light).filter((name) => !inDark.includes(name)), ['--sun', '--violet-light', '--violet-dark'])
})

test('no page brings a colour of its own, or it would stay light in the dark', () => {
  const sheets = readdirSync(new URL('src/', root), { recursive: true }).filter((file) => file.endsWith('.css') && !/tokens\.css|story\.css/.test(file))
  assert.ok(sheets.length > 20)
  const own = []
  for (const sheet of sheets) for (const [, selector, body] of read(`src/${sheet}`).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // Varial's own screens are drawn as Varial shows them, and the button that stops the film lies on them.
    if (/\.vs\b|\.vs-|\.guide-hold/.test(selector)) continue
    for (const line of body.split(';')) {
      const [name, value = ''] = line.split(/:(.*)/s).map((part) => part.trim())
      const literal = value.match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(\s*[\d.]+[^)]*\)|(?<![-\w])(?:white|black)(?![-\w])/gi) ?? []
      for (const colour of literal) {
        if (/mask/.test(name)) continue // only how much shows
        if (/^rgba\(0, 0, 0,/.test(colour)) continue // a shadow, or what dims the page behind a sheet
        if (colour === '#fff' && /^(color|--fg|stroke)$/.test(name)) continue // words and lines on a filled colour
        if (/menu-switch\.is-on > i|\.is-live|wallet-scan-line|wallet-scan-beam/.test(selector)) continue // the knob on violet, and what's drawn over the camera
        own.push(`${sheet} ${selector.trim()} { ${name}: ${value} }`)
      }
    }
  }
  assert.deepEqual(own, [])
})

test('what is light by nature stays on light paper: the film, logos, codes, recordings, Varial’s screens', () => {
  const files = { 'features/home/TutorialVideo.tsx': 'tutorial-screen', 'features/home/PartnerStrip.tsx': 'partners-band', 'features/wallet/WalletAddressQr.tsx': 'wallet-address-card', 'features/wallet/PairingView.tsx': 'connect-qr', 'features/sharing/ReplayPage.tsx': 'replay-stage', 'features/wallet/Guide.tsx': 'guide-picture', 'features/story/StoryPlayer.tsx': 'story-player' }
  for (const [file, name] of Object.entries(files)) assert.match(read(`src/${file}`), new RegExp(`className=["{\`]+${name} on-paper\\b`), `${file}: .${name}`)
  // A camera reads dark on light.
  for (const file of ['WalletAddressQr', 'PairingView']) assert.match(read(`src/features/wallet/${file}.tsx`), /color: \{ dark: '#14213A', light: '#FFFFFF' \}/)
  // And its words are dark again, or they'd be light on light.
  assert.match(tokens, /\n\.on-paper \{ color: var\(--ink\); \}/)
})

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
const { MenuList } = await server.ssrLoadModule('/src/ui/Menu.tsx')
// Only now: Node cleans up as soon as the tests above are done, even in the middle of loading.
after(() => server.close())

test('the wallet menu has a switch that says what it is now', () => {
  const list = (on) => renderToStaticMarkup(createElement(MenuList, { label: 'Wallet options', items: [{ label: 'Copy address' }, { label: 'Dark mode', on }, { label: 'Disconnect' }], onChoose() {} }))
  for (const [on, word] of [[false, 'Off'], [true, 'On']]) {
    const html = list(on), row = html.match(/<button[^>]*role="menuitemcheckbox"[^>]*>.*?<\/button>/)[0]
    assert.match(row, new RegExp(`aria-checked="${on}"`))
    assert.match(row, new RegExp(`^<button[^>]*><span>Dark mode</span><span class="menu-switch ${on ? 'is-on' : ''}" aria-hidden="true"><i></i>${word}</span></button>$`))
    // The others are what they were, and every row has its place on a small screen.
    assert.equal(html.match(/role="menuitem"/g).length, 2)
    assert.doesNotMatch(html.replace(row, ''), /aria-checked|menu-switch/)
    assert.match(html, /--rows:3/)
  }
  const button = read('src/features/wallet/WalletButton.tsx')
  assert.ok(button.indexOf("label: 'Dark mode', on: dark") < button.indexOf("label: 'Disconnect'") && button.includes("label: 'Dark mode', on: dark"), 'in the wallet’s own menu')
  // The menu goes with the wallet, and there has to be a way out of the dark without one.
  assert.match(read('src/app/Shell.tsx'), /\{dark && !session && <button [^>]*onClick=\{\(\) => setDarkMode\(false\)\}><span>Turn off dark mode<\/span><\/button>\}/)
})

/** As much of a browser as dark mode touches. */
function browser(kept = {}, { full = false } = {}) {
  const store = { ...kept }, listeners = {}, classes = new Set(), meta = { content: light['--paper'], setAttribute(name, value) { meta[name] = value } }
  const documentElement = { dataset: {}, classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } }
  const refuse = () => { throw new Error('QuotaExceededError') }
  return {
    store, meta, classes, documentElement,
    document: { documentElement, querySelector: (selector) => { assert.match(selector, /^meta\[name="?theme-color"?\]$/); return meta } },
    localStorage: full ? { getItem: refuse, setItem: refuse, removeItem: refuse } : { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = String(value) }, removeItem: (key) => { delete store[key] } },
    window: { addEventListener: (type, listener) => { listeners[type] = listener }, setTimeout },
    getComputedStyle: () => ({ getPropertyValue: (name) => ` ${MODES[documentElement.dataset.theme ?? 'light'][name]}` }),
    elsewhere: (key, newValue) => listeners.storage({ key, newValue }),
  }
}
const within = async (t, page, run) => {
  const names = ['document', 'localStorage', 'window', 'getComputedStyle'], before = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, value: page[name] })
  t.after(() => before.forEach(([name, was]) => { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name] }))
  server.moduleGraph.invalidateAll()
  return run(await server.ssrLoadModule('/src/state/theme.ts'))
}

test('the switch turns the whole page, and is kept in this browser', async (t) => {
  const page = browser()
  await within(t, page, ({ DARK_KEY, setDarkMode }) => {
    setDarkMode(true)
    assert.deepEqual([page.documentElement.dataset.theme, page.meta.content, page.store], ['dark', dark['--paper'], { [DARK_KEY]: 'on' }])
    setDarkMode(false)
    assert.deepEqual([page.documentElement.dataset.theme, page.meta.content, page.store], [undefined, light['--paper'], {}])
  })
})

test('Sweldo open in another tab turns along', async (t) => {
  const page = browser()
  await within(t, page, ({ DARK_KEY }) => {
    const theme = () => page.documentElement.dataset.theme ?? 'light'
    page.elsewhere(DARK_KEY, 'on'); assert.equal(theme(), 'dark')
    page.elsewhere('something-else', null); assert.equal(theme(), 'dark')
    page.elsewhere(DARK_KEY, null); assert.equal(theme(), 'light')
    // Everything cleared comes without a name.
    page.elsewhere(DARK_KEY, 'on'); page.elsewhere(null, null); assert.equal(theme(), 'light')
  })
})

test('it still turns where nothing can be kept', async (t) => {
  const page = browser({}, { full: true })
  await within(t, page, ({ setDarkMode }) => { setDarkMode(true); assert.equal(page.documentElement.dataset.theme, 'dark'); setDarkMode(false); assert.equal(page.documentElement.dataset.theme, undefined) })
})

test('a page that was left dark opens dark, before anything is drawn', async (t) => {
  const html = read('index.html'), early = html.slice(0, html.indexOf('<body>')).match(/<script>([\s\S]*?)<\/script>/)[1]
  const open = (page) => { runInNewContext(early, { document: page.document, localStorage: page.localStorage }); return [page.documentElement.dataset.theme, page.meta.content] }
  // What the switch keeps is what the page looks for.
  const before = browser()
  await within(t, before, ({ setDarkMode }) => setDarkMode(true))
  assert.deepEqual(open(browser(before.store)), ['dark', dark['--paper']])
  assert.deepEqual(open(browser()), [undefined, light['--paper']])
  assert.deepEqual(open(browser({}, { full: true })), [undefined, light['--paper']])
  // "Opening Sweldo" comes before the stylesheet does, so its colours are written out. They're the page's own.
  const opening = html.match(/<style>([\s\S]*?)<\/style>/)[1]
  for (const [start, colours] of [['\n      #root > [role=status]', light], ['[data-theme=dark] #root > [role=status]', dark]]) {
    const [words, mark] = ['', ' svg'].map((part) => opening.slice(opening.indexOf(`${start}${part} {`)).match(/\{([^}]*)\}/)[1])
    assert.ok(words.includes(`background: ${colours['--paper']}; color: ${colours['--ink']}`), words)
    assert.ok(mark.includes(`color: ${colours['--stamp']}`), mark)
  }
  assert.match(html, new RegExp(`<meta name="theme-color" content="${light['--paper']}" />`))
})
