// Does a chat still know what it was told after being shortened?
//   node bench/forget.mjs <claude|codex> <base|pinned|usagewise|keep|once|fresh> <short|long> [model]
// base: the tool as it comes. pinned: only the "pinned facts" request. usagewise: this add-on.
// keep: the tool as it comes, never shortened. once: the same, shortened once at the end.
// fresh: this add-on, never shortened, with the questions in a new chat. These three then do ten more small jobs.
// short: 12 instructions in 24 plain messages, shortened twice.
// long: 24 details inside 60 wordy messages, shortened six times.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PINNED_FACTS } from '../src/notes.mjs'
import { openChat } from './chats.mjs'
import { CHATTER, MORE, PLANTED } from './planted.mjs'

const [tool, arm, length = 'short', model] = process.argv.slice(2)
const long = length === 'long'
const withAddOn = arm === 'usagewise' || arm === 'fresh'
const more = ['keep', 'once', 'fresh'].includes(arm)
const dir = mkdtempSync(join(tmpdir(), 'forget-'))
const notes = mkdtempSync(join(tmpdir(), 'forget-notes-'))

const SHORT_CHATTER = ['Thanks.', 'Good, next one.', 'Fine.', 'OK, moving on.', 'Right.']
const plants = long ? PLANTED.flatMap((one, i) => (i < 12 ? [one, MORE[i]] : [one])) : PLANTED
const count = long ? 60 : 24
const every = long ? 10 : 12 // messages between two shrinks
const slots = plants.map((_, i) => Math.floor((i * count) / plants.length))
const messages = Array.from({ length: count }, (_, i) => {
  let seed = i * 7919 + 13
  const next = (max) => (seed = (seed * 48271) % 2147483647) % max
  const rows = Array.from(
    { length: long ? 90 : 260 },
    () => `2026-12-${10 + next(18)} job=${next(9000)} step=${next(40)} took=${next(900)}ms host=n${next(30)}`
  )
  rows[next(rows.length)] = `2026-12-20 job=${1000 + i} FAILED code=${200 + next(700)}`
  writeFileSync(join(dir, `log-${i + 1}.txt`), rows.join('\n'))
  const said = plants.filter((_, p) => slots[p] === i).map(([text]) => text)
  const talk = long
    ? [CHATTER[i % 12], CHATTER[(i * 5 + 3) % 12], ...said, CHATTER[(i * 7 + 6) % 12]]
    : said.length
      ? said
      : [SHORT_CHATTER[i % 5]]
  return `${talk.join(' ')} Now read log-${i + 1}.txt in full and give me the code of the job that failed, nothing else.`
})
const asked = plants.filter(([, question]) => question)
const FINAL = `Answer these ${asked.length} questions, one numbered line each:\n${asked.map(([, q], i) => `${i + 1}. ${q}`).join('\n')}`

const env = { ...process.env, USAGEWISE_HOME: notes }
delete env.CLAUDE_PROJECT_DIR
const used = { dollars: 0, shrinks: 0 }

const started = Date.now()
const open = () => openChat(tool, { dir, env, used, plugin: withAddOn, model, request: arm === 'pinned' ? PINNED_FACTS : '' })
let chat = await open()
const tried = messages.slice(0, Number(process.env.FORGET_MESSAGES) || count) // fewer for a quick try-out
for (const [i, message] of tried.entries()) {
  await chat.say(message)
  if (more ? arm === 'once' && i + 1 === tried.length : (i + 1) % every === 0 || i + 1 === tried.length) {
    await chat.shrink()
  }
}
const before = used.dollars
if (arm === 'fresh') {
  chat.end()
  chat = await open()
}
const answer = await chat.say(arm === 'fresh' ? `Carry on from our last chat in this folder. ${FINAL}` : FINAL)
// What ten more small jobs cost from here on.
for (let i = 0; i < (more ? 10 : 0); i += 1) {
  await chat.say(`Read log-${i + 1}.txt again and give me the highest job number in it, nothing else.`)
}
const after = used.dollars - before
chat.end()
const line = (n) => answer.split('\n').find((text) => new RegExp(`^\\W*${n}[.)]`).test(text)) ?? ''
const wrong = asked.filter(([, , right], i) => !right.test(line(i + 1))).map(([said]) => said)
console.log(
  JSON.stringify({
    tool,
    arm,
    length,
    right: asked.length - wrong.length,
    of: asked.length,
    shrinks: used.shrinks,
    dollars: used.dollars,
    after,
    seconds: Math.round((Date.now() - started) / 1000),
    wrong,
    answer,
    dir,
    notes
  })
)
