// Ported from Orca (MIT, see LICENSE).
import { footnote } from '../look.mjs'

// Small local models invent figures, so a digest may only repeat numbers that are in its source.
// A minus counts, but not the line in 1-7 or in a date.
const NUMBER = /(?:(?<![\w)\]])-)?(?:\d[\d,.:]*\d|\d)/g
export const RAW_TAIL_LINES = 40
const RAW_TAIL_CHARS = 8_000 // one line can be megabytes
function appearsVerbatim(source, value) {
  // Digit boundaries keep `12` from matching inside `123`, and `1234` from matching `1,234`.
  // And -7 is a number of its own only where it is not the end of a name such as ABC-7.
  return new RegExp(
    `${value.startsWith('-') ? '(?<![\\w)\\]])' : '(?<!\\d|(?<![\\w)\\]])-)'}${value.replace(/\./g, '\\.')}(?!\\d)`
  ).test(source)
}
/** Why the digest cannot be trusted, or null when every number in it is copied from the source. */
export function digestRejection(summary, source) {
  if (!summary.trim()) {
    return 'the model gave none'
  }
  const invented = [...new Set(summary.match(NUMBER) ?? [])].filter((value) => !appearsVerbatim(source, value))
  return invented.length > 0 ? `the model made up numbers (${invented.join(', ')})` : null
}
export function rawTail(source) {
  return source.replace(/\s+$/, '').split(/\r?\n/).slice(-RAW_TAIL_LINES).join('\n')
}
/** `status` says why there is no summary, such as `the model made up numbers (9)`. */
export function rawTailWithNotice(source, status, rawPath) {
  const tail = rawTail(source)
  const part = tail.length > RAW_TAIL_CHARS ? `${RAW_TAIL_CHARS.toLocaleString('en-US')} characters` : `${RAW_TAIL_LINES} lines`
  return `No summary: ${status}. The last ${part}:\n${tail.slice(-RAW_TAIL_CHARS)}\n${footnote('digest', [`Full output: ${rawPath}`])}`
}
