// Reads real Claude Code logs the way both tests of real chats need them.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { logs, rows } from '../src/logs.mjs'
import { typedIn } from '../src/look-back.mjs'
import { ownWords, recall, rules, saveMessage } from '../src/notes.mjs'
import { number } from './marks.mjs'

const LONGEST = 3_000 // characters of one message; the rest is mostly pasted text
const FEWEST = 5 // messages before the shortening
const NEXT = 6 // messages after it

export const textOf = ({ message }) => {
  const content = message?.content ?? ''
  return Array.isArray(content) ? content.flatMap(({ type, text }) => (type === 'text' ? text : [])).join('\n') : content
}

/** The rows of a chat, without those of its helpers. */
export async function* chat(path) {
  for await (const row of rows(path, /"uuid"/)) {
    if (!row.isSidechain) {
      yield row
    }
  }
}

/** The instructions in one row, if a person typed it. */
export function typed(row) {
  const { text, mail } = ownWords(typedIn(row))
  return text && !mail && !text.startsWith('=== TASK') && !/^\/(?:compact|clear)\b/.test(text)
    ? { text, asked: rules(text) }
    : null
}

// Lists of tools and skills. None of it is about what the user asked for.
const LISTS = /^(?:skill_listing|invoked_skills|deferred_tools_delta|agent_listing_delta|mcp_instructions_delta)$/

/** Every piece of text in a value, however deep; pictures and signatures are left out. */
function strings(value) {
  if (typeof value === 'string') {
    return [value]
  }
  if (!value || typeof value !== 'object' || value.type === 'image') {
    return []
  }
  return Object.entries(value).flatMap(([key, part]) =>
    /^(?:id|uuid|type|signature|tool_use_id)$/.test(key) ? [] : strings(part)
  )
}

/** What Claude Code itself keeps word for word: the last messages, with their tool calls and results. */
export function kept({ compactMetadata = {} }, before) {
  const { preservedSegment: segment, preservedMessages: messages } = compactMetadata
  const ids = new Set(messages?.uuids ?? [messages ?? []].flat())
  const from = before.findIndex(({ uuid }) => uuid === segment?.headUuid)
  const to = before.findIndex(({ uuid }) => uuid === segment?.tailUuid)
  return before
    .filter(({ uuid }, i) => ids.has(uuid) || (from >= 0 && i >= from && i <= to))
    .map(({ message, attachment }) => strings(message?.content ?? attachment?.prompt).join('\n'))
}

/** What it adds after a shortening: the summary, and again CLAUDE.md, memory, the plan and such. Else null. */
export function added(row) {
  if (row.isCompactSummary || (row.type === 'user' && row.isMeta)) {
    return textOf(row)
  }
  // Messages typed while Claude worked are added by the caller; our own hook would count for both sides.
  if (row.type !== 'attachment' || LISTS.test(row.attachment?.type) || row.attachment?.type === 'queued_command') {
    return null
  }
  return strings(row.attachment)
    .filter((text) => !text.includes('[Usagewise]')) // other hooks' text can be in the same row
    .join('\n')
}

/** The logs of the last days, without those of helpers. */
export const chatLogs = async (days) => (await logs('claude', days)).filter((path) => !path.includes(`${sep}subagents${sep}`))

/** The chat right after one of its shortenings, or null when little was typed before it: the messages, what is left, and Usagewise's text. */
export async function afterShortening(path, { pick: which = '1', name = path, skip = () => false, tail = 0 } = {}) {
  let boundaries = 0
  let open = 0
  for await (const row of chat(path)) {
    if (row.subtype === 'compact_boundary') {
      open += 1
    } else if (row.type === 'assistant') {
      boundaries += open // one that nothing followed is not a chat anyone carried on with
      open = 0
    }
  }
  if (boundaries === 0) {
    return null
  }
  // Picks 1, 2, 3 ... go through the shortenings of a chat in a fixed random order, each once.
  const order = [...Array(boundaries).keys()].toSorted((a, b) => number(name + a) - number(name + b))
  const pick = which === 'last' ? boundaries - 1 : order[Number(which) - 1]
  if (pick === undefined || skip(pick + 1)) {
    return null
  }
  const notes = mkdtempSync(join(tmpdir(), 'quiz-'))
  const said = []
  const before = []
  let after = null
  const end = [] // of the chat before the shortening
  let seen = 0
  let answered = false
  const next = [] // what the person really wrote after it
  for await (const row of chat(path)) {
    const mine = typed(row)
    if (answered) {
      if (row.subtype === 'compact_boundary' || next.length === NEXT) {
        break
      }
      if (mine && !mine.text.startsWith('/')) {
        next.push(mine.text)
      }
      continue
    }
    // Up to the first reply: after a typed /compact the standing rules come back only with the next message.
    if (after && row.subtype === 'compact_boundary') {
      break
    }
    if (after && row.type === 'assistant') {
      answered = true
      continue
    }
    if (row.subtype === 'compact_boundary' && seen++ === pick) {
      after = kept(row, before)
      // A chat shortened with /compact keeps next to nothing. In the middle of work Claude Code keeps the end of the chat as well.
      let room = tail - after.join('').length
      for (const one of tail ? before.toReversed() : []) {
        const text = strings(one.message?.content ?? one.attachment?.prompt).join('\n')
        if (room <= 0) {
          break
        }
        end.unshift(text.slice(-room))
        room -= text.length
      }
      after.push(...end)
    } else if (after) {
      after.push(mine ? '' : (added(row) ?? ''))
      if (mine && !mine.text.startsWith('/')) {
        next.push(mine.text)
      }
    } else if (mine) {
      saveMessage(notes, mine.text, new Date(row.timestamp))
      said.push(mine.text.length > LONGEST ? `${mine.text.slice(0, LONGEST)} [...]` : mine.text)
    }
    before.push(row)
  }
  const words = recall(notes) ?? ''
  rmSync(notes, { recursive: true })
  return after && said.length >= FEWEST
    ? { shortening: pick + 1, of: boundaries, said, after: after.filter(Boolean).join('\n\n'), words, next, end: end.join('\n') }
    : null
}
