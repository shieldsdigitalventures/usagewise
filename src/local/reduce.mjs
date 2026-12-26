// Ported from Orca (MIT, see LICENSE).
// CSI sequences (colours, cursor moves) and OSC sequences (titles, links).
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
export const stripAnsi = (text) => text.replace(ANSI, '')
export function numberLines(text) {
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === '') {
    lines.pop()
  }
  return lines.map((line, i) => ({ n: i + 1, text: line }))
}
/** A run of identical lines becomes its first line with ` xN`; line numbers stay the source's. */
export function collapseRepeats(lines) {
  const out = []
  for (let i = 0; i < lines.length;) {
    let end = i + 1
    while (end < lines.length && lines[end].text === lines[i].text) {
      end += 1
    }
    const count = end - i
    out.push(count > 1 ? { n: lines[i].n, text: `${lines[i].text} x${count}` } : lines[i])
    i = end
  }
  return out
}
/** `source` is the ANSI-stripped output, indexed by line number - 1, for quote verification. */
export function reduceOutput(raw) {
  const clean = stripAnsi(raw)
  const source = numberLines(clean).map(({ text }) => text)
  const lines = collapseRepeats(numberLines(clean))
  return {
    source,
    lines,
    bytesBefore: Buffer.byteLength(raw),
    bytesAfter: Buffer.byteLength(lines.map(({ text }) => text).join('\n'))
  }
}
