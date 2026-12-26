// Runs the notes of Usagewise over real chats: every message saved, then given back as after a shortening. Prints counts only.
// Input, one line a chat: {"l": language, "m": [what the person typed]}. The chats: https://huggingface.co/datasets/allenai/WildChat-4.8M
//   python3 bench/scale-feed.py allenai/WildChat-4.8M data/train-00000-of-00086.parquet | node bench/scale.mjs   # needs pyarrow
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { messages, recall, rules, saveMessage } from '../src/notes.mjs'

const root = mkdtempSync(join(tmpdir(), 'scale-'))
const dir = join(root, 'c')
const t = {
  chats: 0,
  several: 0,
  messages: 0,
  chars: 0,
  nothing: 0,
  errors: 0,
  tooLong: 0,
  whole: 0,
  notWhole: 0,
  lastMissing: 0,
  firstMissing: 0,
  rules: 0,
  rulesBack: 0,
  ownRules: 0, // from messages of up to 1,500 characters: longer ones are mostly a pasted log or document
  ownRulesBack: 0,
  longChats: 0,
  longRules: 0,
  longRulesBack: 0,
  longOwnRules: 0,
  longOwnRulesBack: 0,
  longChars: 0,
  longBack: 0,
  languages: {},
  slowest: 0,
  errorTexts: {}
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let chat
  try {
    chat = JSON.parse(line)
  } catch {
    continue
  }
  t.chats++
  if (chat.m.length < 2) continue
  t.several++
  t.languages[chat.l] = (t.languages[chat.l] ?? 0) + 1
  try {
    rmSync(dir, { recursive: true, force: true })
    const when = new Date('2026-01-01T00:00:00Z')
    for (const m of chat.m) saveMessage(dir, m, when)
    const said = messages(dir).map((m) => m.text)
    const start = performance.now()
    const text = recall(dir)
    t.slowest = Math.max(t.slowest, performance.now() - start)
    if (text === null) {
      t.nothing++
      continue
    }
    const total = said.reduce((n, m) => n + m.length, 0)
    t.messages += said.length
    t.chars += total
    if (text.length > 8000) t.tooLong++
    const whole = said.every((m) => text.includes(m))
    whole ? t.whole++ : t.notWhole++
    if (!text.includes(said.at(-1).slice(0, 800))) t.lastMissing++
    if (!text.includes(said[0].slice(0, 800))) t.firstMissing++
    const all = [...new Set(said.flatMap(rules))]
    const got = all.filter((r) => text.includes(r)).length
    t.rules += all.length
    t.rulesBack += got
    const own = [...new Set(said.filter((m) => m.length <= 1500).flatMap(rules))]
    const ownGot = own.filter((r) => text.includes(r)).length
    t.ownRules += own.length
    t.ownRulesBack += ownGot
    if (total > 8000) {
      t.longChats++
      t.longRules += all.length
      t.longRulesBack += got
      t.longOwnRules += own.length
      t.longOwnRulesBack += ownGot
      t.longChars += total
      t.longBack += text.length
    }
  } catch (e) {
    t.errors++
    const k = String(e.message).slice(0, 80)
    t.errorTexts[k] = (t.errorTexts[k] ?? 0) + 1
  }
}
rmSync(root, { recursive: true, force: true })
console.log(JSON.stringify(t))
