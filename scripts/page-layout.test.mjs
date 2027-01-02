import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

// Words and buttons that ran into each other on somebody's screen once. What fits was measured in a browser.

const src = new URL('../src/', import.meta.url)
const css = (file) => readFileSync(new URL(file, src), 'utf8')
/** What a length in CSS comes to, in pixels, in a window this wide. */
const px = (length, width, vars = {}) => runInNewContext(
  length.replace(/var\((--[\w-]+)\)/g, (_, name) => `(${px(vars[name], width, vars)})`).replace(/([\d.]+)vw/g, (_, part) => `(${part} * ${width} / 100)`).replace(/([\d.]+)px/g, '$1'),
  { min: Math.min, max: Math.max, calc: (sum) => sum, clamp: (least, sum, most) => Math.min(Math.max(least, sum), most) },
)
/** A rule's declarations, as the last one in this piece of CSS to match has them. */
const declared = (sheet, selector) => Object.fromEntries(
  sheet.slice(sheet.lastIndexOf(`${selector} {`)).match(/\{([^}]*)\}/)[1].split(';').map((line) => line.split(/:(.*)/).slice(0, 2).map((part) => part?.trim())).filter(([name]) => name),
)

test('the first page has room for its words on every computer screen, up to the widest', () => {
  const margins = css('styles/tokens.css').match(/@media \(min-width: 1024px\) \{\s*:root \{([^}]*)\}/)[1]
  const vars = { '--gutter': margins.match(/--page-left: ([^;]*);/)[1] }
  const words = declared(css('features/home/home.css').split('@media (min-width: 1024px) {')[1], '.hero-words')
  for (let width = 1024; width <= 3840; width += 32) {
    const room = px(words.width, width, vars) - px('var(--gutter)', width, vars) - px(words['padding-right'] ?? 'var(--gutter)', width, vars)
    // "locked in." and both buttons beside each other. The wheel's dates begin 517 from the right, and further in a wider window.
    assert.ok(room >= 380, `${Math.round(room)}px for the words in a window of ${width}`)
    assert.ok(px(words.width, width, vars) <= width - 530, `the words reach the wheel in a window of ${width}`)
  }
})

test('no line of a title touches the one under it', () => {
  // In Archivo the tail of a "y" is .197 of the letter size, and a "d" stands .724 high.
  const sheets = readdirSync(src, { recursive: true }).filter((file) => file.endsWith('.css'))
  assert.ok(sheets.length > 10)
  for (const file of sheets) {
    for (const [, height] of css(file).matchAll(/(?:line-height: |font: [^;]*\/)(\d*\.?\d+)(?=[; ])/g)) assert.ok(Number(height) >= 0.93, `${file} has lines ${height} apart`)
  }
})

test('nothing lies over the payroll: the numbers and the message at the top have room of their own', () => {
  assert.match(css('features/payroll/funds.css'), /\.question-foot:has\(\.funds-line\[aria-expanded='true'\]\) \{ position: static;/)
  assert.doesNotMatch(css('features/payroll/funds.css'), /position: sticky/)
  // Measured from 320 x 568 up: the message is never lower than the bar it stands in, nor than the paper under it.
  assert.match(css('styles/ui.css'), /body:has\(\.shell\.is-asking\) \.sw-toast-host \{ min-height: 60px;/)
  assert.match(css('styles/ui.css'), /min-width: 1024px\) \{\n {2}\.sw-toast-host \{ top: 69px;/)
})

test('a button never lies over the payday: in a low window the page moves as one piece', () => {
  assert.match(css('ui/question.css'), /@media \(max-width: 1023px\) and \(max-height: 620px\) \{\n {2}\.shell:not\(\.is-asking\) \.question-foot \{ position: static;/)
})
