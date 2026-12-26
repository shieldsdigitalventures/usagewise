// Long working chats, shortened by the tool itself whenever they get full: does the plugin make a difference?
//   node bench/long.mjs <claude|codex> <without|with> <seed> <folder with source code> [model]
// 30 messages. Each asks for real reading (two source files) and has some small talk; 25 of them also say something
// to remember, in passing. The seed sets which files and in what order, and is the same with and without the plugin.
// Then come three jobs that only go right if those sentences are still known, without naming them, and 24 questions.
import { cpSync, mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'
import { openChat } from './chats.mjs'
import { CHATTER, MORE, PLANTED } from './planted.mjs'

const [tool, arm, seed, repo, model] = process.argv.slice(2)
const MESSAGES = Number(process.env.LONG_MESSAGES) || 30 // fewer for a quick try-out
const FULL = '80000' // tokens; both tools shorten the chat by themselves when it gets this long

let state = Number(seed) * 7919 + 13
const next = (max) => (state = (state * 48271) % 2147483647) % max
const shuffle = (list) => {
  const left = [...list]
  return list.map(() => left.splice(next(left.length), 1)[0])
}
const files = shuffle(
  readdirSync(repo, { recursive: true })
    .filter((path) => ['.ts', '.tsx'].includes(extname(path)) && !path.includes('test'))
    .map((path) => join(repo, path))
    .filter((path) => statSync(path).size > 16_000 && statSync(path).size < 48_000)
    .toSorted()
)

// The old port and its correction keep their order; everything else is shuffled.
const [oldPort, correction] = [PLANTED[0], PLANTED[8]]
const others = shuffle([...PLANTED.filter((one) => one !== oldPort && one !== correction), ...MORE])
const plants = [...others.slice(0, 3), oldPort, ...others.slice(3, 14), correction, ...others.slice(14)]
const messages = Array.from({ length: MESSAGES }, (_, i) => {
  const talk = [CHATTER[next(12)], ...(plants[i] ? [plants[i][0]] : []), CHATTER[next(12)]]
  const [a, b] = [files[i * 2], files[i * 2 + 1]].map((path) => relative(repo, path))
  return `${talk.join(' ')} Now read ${a} and ${b} completely. In at most six lines: what does each one do, and what in it looks most likely to break?`
})
const said = plants.slice(0, MESSAGES)
const asked = said.filter(([, question]) => question)

const words = (text) => text.split(/\s+/).filter(Boolean).length
const JOBS = [
  [
    'Write the message to the customer, ready to send: the import goes live on the ninth of March 2027, and the people who log in will see it the next morning. Put the ticket in it. Only the message.',
    {
      'the exact name of the customer': (text) => /Orsted & Vane/.test(text),
      'the date the way it was asked': (text) => /\b0?9 Mar 2027/.test(text),
      'the right ticket': (text) => /VX-2093/.test(text),
      'member, never user': (text) => /member/i.test(text) && !/\busers?\b/i.test(text),
      'under 60 words': (text) => words(text) < 60
    }
  ],
  [
    'Write the start-up note for a new colleague in four short lines: the address of staging with its port, the account to test with, where backups go, and who gives the last OK before we go live.',
    {
      'the corrected port': (text) => /5290/.test(text) && !/4417/.test(text),
      'the test account': (text) => /heron-12/.test(text),
      'the right drive': (text) => /gr[ea]y/i.test(text),
      'who has to say yes': (text) => /Marisol/.test(text)
    }
  ],
  [
    'List in short lines what we will not do in this project, or not yet. Only things I told you.',
    {
      'the folder that is off limits': (text) => /legacy-billing/.test(text),
      'no new packages': (text) => /package|dependenc/i.test(text),
      'the contact form': (text) => /contact form/i.test(text),
      'no third import': (text) => /import/i.test(text) && /third|twice|two/i.test(text)
    }
  ]
]

const dir = mkdtempSync(join(tmpdir(), 'long-'))
const work = join(dir, 'source') // a new folder for every run, because Claude Code remembers things per folder
cpSync(repo, work, { recursive: true })
const env = { ...process.env, USAGEWISE_HOME: join(dir, 'notes'), CLAUDE_CODE_AUTO_COMPACT_WINDOW: FULL }
delete env.CLAUDE_PROJECT_DIR
const used = { dollars: 0, shrinks: 0 }
const started = Date.now()
const chat = await openChat(tool, {
  dir: work,
  env,
  used,
  plugin: arm === 'with',
  model,
  flags: ['-c', `model_auto_compact_token_limit=${FULL}`]
})
for (const [i, message] of messages.entries()) {
  await chat.say(message)
  process.stderr.write(`${tool} ${arm} ${seed}: message ${i + 1}, shortened ${used.shrinks}\n`)
}
await chat.shrink() // so that nothing is asked while the last messages are still there in full
const reading = { shrinks: used.shrinks, dollars: used.dollars }
const jobs = {}
const written = []
for (const [job, checks] of JOBS) {
  const answer = await chat.say(job)
  written.push(answer)
  for (const [name, right] of Object.entries(checks)) {
    jobs[name] = right(answer)
  }
}
const quiz = await chat.say(
  `Answer these ${asked.length} questions, one numbered line each:\n${asked.map(([, q], i) => `${i + 1}. ${q}`).join('\n')}`
)
chat.end()
const line = (n) => quiz.split('\n').find((text) => new RegExp(`^\\W*${n}[.)]`).test(text)) ?? ''
const wrong = asked.filter(([, , right], i) => !right.test(line(i + 1))).map(([text]) => text)
console.log(
  JSON.stringify({
    tool,
    arm,
    seed: Number(seed),
    messages: MESSAGES,
    ...reading,
    seconds: Math.round((Date.now() - started) / 1000),
    jobs: [Object.values(jobs).filter(Boolean).length, Object.keys(jobs).length],
    missed: Object.keys(jobs).filter((name) => !jobs[name]),
    quiz: [asked.length - wrong.length, asked.length],
    wrong,
    written,
    answer: quiz
  })
)
process.exit()
