// How much of what you asked for is still in the chat after a shortening, with and without Usagewise?
// Replays your own Claude Code logs. Prints counts only; changes and sends nothing.
//   node bench/replay.mjs [--days 14]
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { recall, saveMessage } from '../src/notes.mjs'
import { added, chat, chatLogs, kept, typed } from './real-chats.mjs'

const { values } = parseArgs({ options: { days: { type: 'string', default: '14' } } })
const LEVELS = { 'nearly the same words': 0.75, 'at least half the words': 0.5 }
const PASTED = 6_000 // characters; longer messages are mostly pasted text, not instructions
const TEMPLATE = 3 // a sentence found in this many chats comes from a schedule, not from someone typing

const words = (text) => new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9'_./-]{3,}/g))

const paths = await chatLogs(Number(values.days))
const chatsWith = new Map()
for (const path of paths) {
  for await (const row of chat(path)) {
    for (const rule of typed(row)?.asked ?? []) {
      chatsWith.set(rule, (chatsWith.get(rule) ?? new Set()).add(path))
    }
  }
}

const total = { shortenings: 0, instructions: 0 }
const still = Object.fromEntries(Object.keys(LEVELS).map((level) => [level, { without: 0, with: 0 }]))

const sentences = (text) => text.split(/\n+|(?<=[.!?])\s+/).map(words)

/** An instruction counts as kept when one sentence has enough of its words; scattered words do not count. */
function count(asked, after, notes) {
  const without = sentences(after.join('\n'))
  const ours = sentences(notes)
  const best = (rule, all) => Math.max(0, ...all.map((one) => rule.filter((word) => one.has(word)).length)) / rule.length
  const long = [...asked].map((rule) => [...words(rule)]).filter((rule) => rule.length >= 3)
  total.shortenings += long.length > 0 ? 1 : 0
  total.instructions += long.length
  for (const rule of long) {
    const alone = best(rule, without)
    const both = Math.max(alone, best(rule, ours))
    for (const [level, need] of Object.entries(LEVELS)) {
      still[level].without += alone >= need ? 1 : 0
      still[level].with += both >= need ? 1 : 0
    }
  }
}

const folder = mkdtempSync(join(tmpdir(), 'replay-'))
for (const [i, path] of paths.entries()) {
  const dir = join(folder, String(i))
  const asked = new Set()
  const before = []
  let after = null // the text in the chat right after a shortening
  let next = [] // what was typed after it; the standing rules can come back with that, so count at the first reply
  let replied = false
  const remember = ({ row, said }) => {
    saveMessage(dir, said.text, new Date(row.timestamp))
    for (const rule of said.text.length <= PASTED ? said.asked : []) {
      if (chatsWith.get(rule).size < TEMPLATE) {
        asked.add(rule)
      }
    }
  }
  const close = () => {
    if (after && replied) {
      count(asked, after, recall(dir) ?? '') // one that nothing followed is not a chat anyone carried on with
    }
    next.forEach(remember)
    after = null
    next = []
    replied = false
  }
  for await (const row of chat(path)) {
    const said = typed(row)
    if (row.subtype === 'compact_boundary') {
      close()
      after = kept(row, before)
    } else if (after && row.type === 'assistant') {
      replied = true
      close()
    } else if (after && said) {
      next.push({ row, said })
    } else if (after) {
      after.push(added(row) ?? '')
    } else if (said) {
      remember({ row, said })
    }
    before.push(row)
  }
  close()
}
rmSync(folder, { recursive: true })

const percent = (part) => (total.instructions ? `${Math.round((100 * part) / total.instructions)}%` : '-')
console.log(
  `${total.shortenings} shortenings in ${paths.length} chats, with ${total.instructions} instructions typed before them`
)
console.log('| Still in the chat after a shortening | Without | With Usagewise |\n|---|---|---|')
for (const [level, { without, with: withIt }] of Object.entries(still)) {
  console.log(`| ${level} | ${percent(without)} | ${percent(withIt)} |`)
}
