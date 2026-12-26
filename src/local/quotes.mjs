// Ported from Orca (MIT, see LICENSE).
import { accent, dim, footnote, person, wrap } from '../look.mjs'
import { digestRejection } from './guard.mjs'
import { terminalSafeLine } from './safe.mjs'

export const ASK_CHUNK_CHARS = 24_000 // ~6k tokens
// shortcut: lines past 16 chunks are not read (~380 KB, or 16 times what the worker was measured to
// read); reduce or split bigger inputs first.
export const ASK_MAX_CHUNKS = 16
export const ASK_MAX_QUESTION_LENGTH = 1_000
// A server that is down or asleep costs up to 60 s a chunk, so stop early and say what was not read.
const MAX_WORKER_ERRORS = 2
const MIN_QUOTE_CHARS = 3
const WRONG = /\b(?:errors?|fail(?:ed|ure|ures|s)?|fatal|panic|exception|traceback|not ok)\b|[✖✗✘]/i
const MAX_WRAPPED_LINES = 4
const HEAD_TAIL_LINES = 20
// Minified files and JSON blobs are one line. The worker gets it in pieces with the same number; a screen shows a part of it.
const PIECE = /[^]{1,2000}/gu
const MAX_SHOWN_CHARS = 400
const capLine = (text) => (text.length > MAX_SHOWN_CHARS ? `${text.slice(0, MAX_SHOWN_CHARS)}...` : text)
export const askInstruction = (question) =>
  [
    'Answer the question using only exact quotes from the numbered lines. Reply with JSON only:',
    '{"quotes":[{"line":<line number>,"quote":"<text copied character for character from that one line>"}],"answer":"<one sentence using only facts in the quotes>"}',
    'Quote at most 8 lines, most relevant first. Never include the "N: " prefix in a quote. Never paraphrase, fix or shorten words inside a quote. If nothing is relevant, reply {"quotes":[]}.',
    `Question: ${question}`
  ].join('\n')
const JSON_STRING = '"(?:[^"\\\\]|\\\\.)*"'
const LINE = '"line"\\s*:\\s*"?(\\d+)"?'
const QUOTE = `"quote"\\s*:\\s*(${JSON_STRING})`
const QUOTE_ENTRY = new RegExp(`${LINE}\\s*,\\s*${QUOTE}|${QUOTE}\\s*,\\s*${LINE}`, 'g')
const NOTHING = /"quotes"\s*:\s*\[\s*\]/
const ANSWER = new RegExp(`"answer"\\s*:\\s*(${JSON_STRING})`)
// Models copy a tab as a raw tab, which JSON.parse refuses; one would cost the whole reply.
const parseJsonString = (text) => {
  try {
    return JSON.parse(text.replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`))
  } catch {
    return text.slice(1, -1).replaceAll('\\"', '"') // a Windows path copied as it is, without escapes
  }
}
/** Reads every complete quote entry, so fenced, prefixed or truncated JSON still yields quotes. */
export function parseAskReply(reply) {
  const quotes = [...reply.matchAll(QUOTE_ENTRY)].map(([, line, quote, quoteFirst, lineLast]) => ({
    line: Number(line ?? lineLast),
    quote: parseJsonString(quote ?? quoteFirst)
  }))
  const answer = ANSWER.exec(reply)?.[1]
  const text = answer ? parseJsonString(answer).split('\n')[0].trim() : ''
  return text ? { quotes, answer: text } : { quotes }
}
/** Whether the quote is verbatim on the 1-based line, or starts there and runs on over a wrapped sentence. */
function isVerbatim(line, text, source) {
  const first = source[line - 1]
  if (first === undefined || first.includes(text)) {
    return first !== undefined
  }
  const rows = source.slice(line - 1, line - 1 + MAX_WRAPPED_LINES).map((row) => row.trim())
  const start = rows.join(' ').indexOf(text)
  return start >= 0 && start < rows[0].length
}
/** The source around a quote. "all tests passed" says something else when its line begins with "It is false that". */
function shown({ line, quote }, source) {
  const first = source[line - 1].trim()
  if (!first.includes(quote)) {
    return { line, quote } // runs on over a wrapped sentence
  }
  const from = first.length > MAX_SHOWN_CHARS ? Math.max(0, first.indexOf(quote) - 150) : 0
  const to = first.length > MAX_SHOWN_CHARS ? from + Math.max(MAX_SHOWN_CHARS, quote.length + 300) : first.length
  return { line, quote: `${from ? '...' : ''}${first.slice(from, to)}${to < first.length ? '...' : ''}` }
}
/** Quotes that are verbatim (after trimming) from their cited 1-based line on; everything else is dropped. */
export function verifyQuotes(quotes, source) {
  const seen = new Set()
  return quotes.flatMap(({ line, quote }) => {
    const copied = quote
      .replace(new RegExp(`^\\s*L?${line}[:|]\\s`), '')
      .trim()
      .replace(/\s*\n\s*/g, ' ')
    // A repeated line was sent once, with " x3" behind it.
    const text = [copied, copied.replace(/ x\d+$/, '')].find((one) => isVerbatim(line, one, source)) ?? ''
    const key = `${line}\n${text}`
    if (text.length < MIN_QUOTE_CHARS || seen.has(key)) {
      return []
    }
    seen.add(key)
    return [{ line, quote: text }]
  })
}
export function chunkLines(lines, maxChars = ASK_CHUNK_CHARS) {
  const chunks = []
  let current = ''
  for (const row of lines.flatMap(({ n, text }) => (text.match(PIECE) ?? ['']).map((piece) => `${n}: ${piece}`))) {
    if (current && current.length + 1 + row.length > maxChars) {
      chunks.push(current)
      current = ''
    }
    current = current ? `${current}\n${row}` : row
  }
  return current ? [...chunks, current] : chunks
}
export async function askSource(lines, source, question, worker, readChars = ASK_CHUNK_CHARS) {
  // Chunks grow past the usual size only when the source would not fit otherwise.
  const total = lines.reduce((sum, { text }) => sum + text.length + 8 * Math.ceil((text.length + 1) / 2_000), 0)
  const wanted = Math.max(ASK_CHUNK_CHARS, Math.ceil((total * 1.1) / ASK_MAX_CHUNKS))
  const size = Math.min(readChars, wanted)
  let chunks = chunkLines(lines, size)
  if (chunks.length > ASK_MAX_CHUNKS) {
    // Not all of it can be read, so what went wrong comes first.
    const [bad, good] = [true, false].map((wrong) => lines.filter(({ text }) => WRONG.test(text) === wrong))
    chunks = [...chunkLines(bad, size), ...chunkLines(good, size)]
  }
  const read = chunks.slice(0, ASK_MAX_CHUNKS)
  const instruction = askInstruction(question)
  const parsed = []
  const answers = []
  const errors = []
  let tried = 0
  let down = 0
  for (const chunk of read) {
    if (down === MAX_WORKER_ERRORS) {
      break
    }
    tried += 1
    try {
      let cut = false
      const reply = await worker(chunk, instruction, () => (cut = true))
      const { quotes, answer } = parseAskReply(reply)
      if (cut || (quotes.length === 0 && !NOTHING.test(reply))) {
        errors.push('its reply was cut off or not in the form we asked for')
      }
      parsed.push(...quotes)
      if (answer) {
        answers.push(answer)
      }
    } catch (error) {
      down += 1
      errors.push(error instanceof Error ? error.message : String(error))
    }
  }
  const unique = new Map(parsed.map((quote) => [`${quote.line}\n${quote.quote.trim()}`, quote]))
  const found = verifyQuotes([...unique.values()], source)
  const verified = [
    ...new Map(found.map((one) => shown(one, source)).map((one) => [`${one.line}\n${one.quote}`, one])).values()
  ].sort((a, b) => a.line - b.line)
  // The answer is prose, so it is held to the digest rule: every number must be in a verified quote.
  const evidence = verified.map(({ quote }) => quote).join('\n')
  const answer = verified.length ? answers.find((text) => digestRejection(text, evidence) === null) : undefined
  const result = {
    verified,
    total: unique.size - (found.length - verified.length), // two quotes from one line are one line
    chunks: tried,
    unread: chunks.length - tried,
    errors
  }
  return answer ? { ...result, answer } : result
}
function headTail(source) {
  return source.length <= HEAD_TAIL_LINES * 2
    ? source
    : [...source.slice(0, HEAD_TAIL_LINES), '...', ...source.slice(-HEAD_TAIL_LINES)]
}
export function formatAsk(result, source, rawPath, notes = []) {
  const { verified, total, chunks, unread, errors } = result
  const facts = [
    ...(chunks > 1 ? [`Read in ${chunks} parts`] : []),
    ...(unread > 0 ? [`${unread} parts not read`] : []),
    ...(errors.length && verified.length ? [`${errors.length} parts failed: ${terminalSafeLine(errors[0])}`] : []),
    ...notes,
    `Full text: ${terminalSafeLine(rawPath)}`
  ]
  if (verified.length === 0) {
    const why = errors.length
      ? `The model could not answer: ${terminalSafeLine(errors[0])}`
      : total
        ? 'The model gave only lines that are not in the text.'
        : unread > 0
          ? `The model found no line that answers this in what it read, and ${unread} parts were not read.`
          : 'The model found no line that answers this.'
    const body = headTail(source).map((line) => terminalSafeLine(capLine(line)))
    return [`${why} The first and last ${HEAD_TAIL_LINES} lines:`, ...body, footnote('ask', facts)].join('\n')
  }
  const checked =
    total === verified.length
      ? `${total === 1 ? 'This line is' : `All ${total} lines are`} really in the text`
      : `${verified.length} of the model's ${total} lines are really in the text, the rest was dropped`
  const wide = person ? String(verified.at(-1).line).length : 0
  return [
    ...verified.map(({ line, quote }) =>
      wrap(terminalSafeLine(quote), `${accent(`L${line}:`)}${' '.repeat(Math.max(0, wide - String(line).length))} `)
    ),
    ...(result.answer
      ? [wrap(`${person ? '\n' : ''}${dim("The model's own words, not checked:")} ${terminalSafeLine(result.answer)}`)]
      : []),
    footnote('ask', [checked, ...facts])
  ].join('\n')
}
