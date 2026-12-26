// Fills in notes from the logs Claude Code keeps itself: what was typed before Usagewise was installed, before a
// chat was forked, or with only the skill. Codex needs none of this: it never drops what you typed.
import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { claudeHome } from './logs.mjs'
import { addMissing, answerTo, EDITOR_NOTE, chatNotes, chats, messages, saveSummary } from './notes.mjs'

const CHATS = 10 // how many a folder is searched for
const LOGS = 60 // how many it may open for that; most logs in a busy folder are from helpers
const SEEN = 'log-size' // the size of the log when these notes were last compared with it

// The question box has a button for this. Then Claude Code sends a text of its own, with the answers so far.
const CLARIFY = /^The user wants to clarify these questions\./
const SO_FAR = /^- "([^]*?)"\n {2}(?:Answer: ([^\n]*)|\(No answer provided\))(?:\n {2}User notes: ([^]*?))?(?=\n- "|$(?![^]))/gm
const TIP = /\n\nNote: The user's next message may contain a correction or preference\.[^]*$/ // the program's own ending

const REFUSED = /^The user doesn't want to proceed with this tool use\.[^\n]*the user said:\n([\s\S]+)/

/** What the user picked or typed when Claude asked something, or wrote when they said no to a step. The prompt hook never sees these. */
function answered({ type, isSidechain, message, toolUseResult: result }) {
  if (type !== 'user' || isSidechain) {
    return []
  }
  if (Array.isArray(result?.questions) && result.answers) {
    const { answers, annotations = {}, response } = result
    const words = Object.entries(answers).flatMap(([question, answer]) => {
      const note = annotations[question]?.notes
      const all = [answer === '(notes only)' ? '' : answer, note && note !== answer ? note : ''].filter(Boolean)
      return all.length ? answerTo(question, all.join('\n')) : []
    })
    return typeof response === 'string' && response.trim() ? [...words, response.trim()] : words
  }
  const parts = Array.isArray(message?.content) ? message.content : []
  return parts.flatMap((part) => {
    const said = part?.type === 'tool_result' && part.is_error && typeof part.content === 'string' && REFUSED.exec(part.content)
    const words = said?.[1].replace(TIP, '').trim()
    if (words && CLARIFY.test(words)) {
      return [...words.matchAll(SO_FAR)].flatMap(([, question, answer, note]) =>
        answer || note ? answerTo(question, [answer, note?.trim()].filter(Boolean).join('\n')) : []
      )
    }
    return words ? answerTo('May I do this step?', `No. ${words}`) : []
  })
}

/** What the user typed in one row of a log, as the prompt hook would have got it; '' for everything else. */
export function typedIn({ type, attachment, message, isSidechain, isMeta, isCompactSummary, origin }) {
  const from = origin ?? attachment?.origin // a schedule, another chat or a plan Claude wrote; none for a person
  if (isSidechain || isMeta || isCompactSummary || (from && from.kind !== 'human')) {
    return ''
  }
  // Typed while Claude was working: such a message is only logged as an attachment.
  const waited = type === 'attachment' && attachment?.type === 'queued_command' && attachment.commandMode === 'prompt'
  const content = type === 'user' ? message?.content : waited && !attachment.isMeta ? attachment.prompt : ''
  const text = (
    Array.isArray(content)
      ? content.flatMap((part) => (part?.type === 'text' ? part.text : [])).join('\n')
      : typeof content === 'string'
        ? content
        : ''
  ).replace(EDITOR_NOTE, '')
  if (/^\s*<command-/.test(text)) {
    const [, name] = text.match(/<command-name>\/?([^<]*)</) ?? []
    const [, args] = text.match(/<command-args>([\s\S]*?)<\/command-args>/) ?? []
    return name && args?.trim() ? `/${name} ${args.trim()}` : ''
  }
  return /^\s*(?:\[Request interrupted|<bash-)/.test(text) ? '' : text // <bash-: a "!" command and its output
}

function readLog(path) {
  const found = { list: [], summary: null, cwd: null }
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!/"type":"user"|"queued_command"/.test(line)) {
      continue
    }
    try {
      const row = JSON.parse(line)
      const when = new Date(row.timestamp)
      if (Number.isNaN(when.getTime())) {
        continue
      }
      found.cwd ??= row.cwd
      if (row.isCompactSummary) {
        found.summary = { text: String(row.message.content), when }
      }
      const typed = typedIn(row)
      found.list.push(...(typed ? [typed] : answered(row)).map((prompt) => ({ prompt, when })))
    } catch {} // the last line of a running chat can be half written
  }
  return found
}

const real = (path) => {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/** Adds to one chat's notes what only its log has. `folder`: leave the log alone if the chat began elsewhere. */
export function complete(dir, path, { folder, limit = Infinity } = {}) {
  const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0
  const seen = join(dir, SEEN)
  if (size === 0 || size > limit || (statSync(seen, { throwIfNoEntry: false }) && readFileSync(seen, 'utf8') === String(size))) {
    return
  }
  const { list, summary, cwd } = readLog(path)
  if (folder && cwd && real(cwd) !== real(folder)) {
    return // two folders can share a log folder: a/b and a-b
  }
  mkdirSync(dir, { recursive: true })
  const complete = addMissing(dir, list)
  if (summary) {
    saveSummary(dir, summary.text, summary.when)
  }
  if (complete) {
    writeFileSync(seen, String(size))
  }
}

/** Does that for this folder's newest chats; without any, looks one folder up. */
export function lookBack(cwd) {
  const before = process.umask(0o077) // notes are readable by their owner only
  try {
    let found = 0
    for (const path of newestLogs(cwd).slice(0, LOGS)) {
      const dir = chatNotes(cwd, basename(path, '.jsonl'))
      try {
        complete(dir, path, { folder: cwd })
      } catch {} // a log too big to read, or not ours to read
      found += chats(cwd, { only: basename(dir) }).length
      if (found >= CHATS) {
        break
      }
    }
  } finally {
    process.umask(before)
  }
  if (chats(cwd, { most: 1 }).length === 0 && dirname(cwd) !== cwd) {
    lookBack(dirname(cwd))
  }
}

function newestLogs(cwd) {
  const folder = join(
    claudeHome(),
    'projects',
    real(cwd)
      .normalize('NFC')
      .replace(/[^a-zA-Z0-9]/g, '-')
  )
  let names = []
  try {
    names = readdirSync(folder).filter((name) => name.endsWith('.jsonl'))
  } catch {}
  return names
    .map((name) => ({ path: join(folder, name), at: statSync(join(folder, name), { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .toSorted((a, b) => b.at - a.at)
    .map(({ path }) => path)
}
