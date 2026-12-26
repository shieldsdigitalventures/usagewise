// Draws what a terminal showed as a picture for the README, light and dark.
//   script -q screen.txt usagewise check     # saves the screen; take out what is private
//   node bench/screen.mjs screen.txt check "usagewise check"      # writes docs/check-light.svg and docs/check-dark.svg
import { readFileSync, writeFileSync } from 'node:fs'

const [from, name, command] = process.argv.slice(2)
const LOOKS = {
  light: { back: '#f6f8fa', edge: '#d8dee4', ink: '#1f2328', quiet: '#656d76', bar: '#257de0' },
  dark: { back: '#11151d', edge: '#2a313c', ink: '#e6e9ef', quiet: '#8b93a3', bar: '#338ced' }
}
const WIDE = 8.4
const HIGH = 21
const EDGE = 24
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const screen = readFileSync(from, 'utf8')
  .replaceAll('\r\n', '\n')
  .replace(/[^\n]*\r\x1b\[2K/g, '') // the line that says what is going on
  .trimEnd()
const lines = `\x1b[2m$\x1b[0m \x1b[1m${command}\x1b[0m\n\n${screen}`.split('\n')
const width = 2 * EDGE + 100 * WIDE
const height = 2 * EDGE + lines.length * HIGH

for (const [mode, look] of Object.entries(LOOKS)) {
  const parts = []
  let style = new Set()
  for (const [row, line] of lines.entries()) {
    let column = 0
    for (const part of line.split(/(\x1b\[\d+m)/)) {
      const code = /^\x1b\[(\d+)m$/.exec(part)?.[1]
      if (code) {
        style = code === '0' ? new Set() : style.add(code)
        continue
      }
      // Each word has its own place, so that columns stay straight in any font.
      for (const { 0: word, index } of part.matchAll(/\S+(?: \S+)*/g)) {
        const x = EDGE + (column + index) * WIDE
        const y = EDGE + row * HIGH
        if (/^[█▌]+$/.test(word)) {
          const cells = word.length - (word.endsWith('▌') ? 0.5 : 0)
          parts.push(`<rect x="${x}" y="${y + 3}" width="${cells * WIDE}" height="14" rx="2" fill="${look.bar}"/>`)
        } else {
          const fill = style.has('36') ? look.bar : style.has('2') ? look.quiet : look.ink
          const weight = style.has('1') ? ' font-weight="700"' : ''
          const length = `textLength="${(word.length * WIDE).toFixed(1)}" lengthAdjust="spacingAndGlyphs"`
          parts.push(`<text x="${x.toFixed(1)}" y="${y + 15}" ${length} fill="${fill}"${weight}>${escape(word)}</text>`)
        }
      }
      column += part.length
    }
  }
  writeFileSync(
    new URL(`../docs/${name}-${mode}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14">\n` +
      `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${look.back}" stroke="${look.edge}"/>\n${parts.join('\n')}\n</svg>\n`
  )
}
