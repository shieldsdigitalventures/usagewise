// Real shortened chats, by meaning: can a model still answer questions about what you asked for?
// Uses your own Claude Code logs and your limits (about five Sonnet calls a chat). Prints counts; the questions and
// answers go to --out, because they are about your work.
//   node bench/quiz.mjs --out <folder> [--days 14] [--chats 30] [--skip <part of a path>] [--pick 1] [--typed 0] [--dry]
//     [--logs <folder with .jsonl chats>]   other people's chats, such as the public SWE-chat set, instead of yours
// 1. One shortening is picked at random from each chat; another --pick picks others, and
//    --pick last the last one. --typed 8000 takes only chats where that many characters were typed before it.
// 2. A model that sees only what the user typed before it writes the questions and the right answers.
// 3. Another answers them from the chat as it was right after the shortening, with and without Usagewise's text, and,
//    as a check on the questions, from everything the user typed.
// 4. A third marks the answers without being told which is which.
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parseArgs } from 'node:util'
import { mark, model, models, number } from './marks.mjs'
import { afterShortening, chatLogs } from './real-chats.mjs'

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    days: { type: 'string', default: '14' },
    chats: { type: 'string', default: '30' },
    skip: { type: 'string', default: '\n' },
    pick: { type: 'string', default: '1' },
    typed: { type: 'string', default: '0' },
    dry: { type: 'boolean' },
    logs: { type: 'string' },
    model: { type: 'string', default: 'sonnet' }, // who asks, answers and marks; a gpt-... one runs in Codex
    only: { type: 'string' }, // names of public chats, with commas
    tail: { type: 'string', default: '0' } // characters at the end of the chat that stay on every side, see many-chats-plan.md
  }
})
const MOST_TYPED = 160_000 // characters; what a question writer can read with care
const ARMS = ['without', 'newest', 'with', 'everything'] // newest: the simplest thing anyone could do, the last 8,000 characters typed

mkdirSync(values.out, { recursive: true, mode: 0o700 })
const results = join(values.out, 'quiz.jsonl')
// A public chat keeps its public name, so that others can look at the same one; ours only gets a code.
const nameOf = (path) => (values.logs ? basename(path, '.jsonl') : path)
const idOf = (path) => (values.logs ? nameOf(path) : createHash('sha256').update(path).digest('hex').slice(0, 8))

const text = { type: 'string' }
const ask = (system, prompt, item) => model(values.model, system, prompt, item, values.out)

const WRITE = `You write a quiz about what a person asked for in a long working chat. You get every message they typed, in order.
Write up to 8 questions about things a helper has to know to carry on without asking again: wishes, limits, decisions, names, numbers, preferences, and things they do not want. Rules:
- Spread them over the whole chat: beginning, middle and end.
- Only things the person said themselves, not pasted logs, reports or code.
- Only things that still hold. If a later message changes something, ask for the latest version.
- Each question has one short, clear answer that is in the messages, and the question does not give it away.
- "quote" is the exact text the answer comes from, copied character by character.
- Nothing about passwords, keys or tokens.`
const ANSWER = `You carry on a working chat that was just shortened. You get all that is left of it, then questions about what the user asked for. Answer each one briefly, using only the text you get. If the text does not say, answer exactly "not in the chat". Do not guess.`
async function test(path) {
  const found = await afterShortening(path, {
    pick: values.pick,
    name: nameOf(path),
    skip: (one) => done.has(`${idOf(path)}#${one}`),
    tail: Number(values.tail)
  })
  const typedSize = found?.said.join('').length
  if (typedSize > MOST_TYPED) {
    console.error(`${idOf(path)}: left out, ${typedSize} characters typed is too much for one question writer`)
  }
  if (!found || typedSize > MOST_TYPED || typedSize < Number(values.typed)) {
    return null
  }
  const { shortening, of, said, after, words } = found
  const id = idOf(path)
  const size = { typed: said.join('').length, after: after.length, words: words.length, messages: said.length }
  if (values.dry) {
    return { id, shortening, of, size }
  }
  const all = said.map((one, i) => `<message n="${i + 1}">\n${one}\n</message>`).join('\n')
  const quiz = await ask(WRITE, all, { question: text, answer: text, quote: text })
  let cost = quiz.cost
  const plain = (one) => one.replace(/\s+/g, ' ').trim().toLowerCase()
  const source = plain(said.join('\n'))
  const questions = quiz.items.filter(({ quote }) => source.includes(plain(quote))) // made-up quotes do not count
  if (questions.length === 0) {
    throw new Error(`${id}: no question had a real quote, so this chat does not count`)
  }
  const list = questions.map(({ question }, i) => `${i + 1}. ${question}`).join('\n')
  const left = {
    without: after,
    newest: `${after}\n\nThe person's newest messages:\n${said.join('\n\n').slice(-8_000)}`,
    with: `${after}\n\n${words}`,
    everything: all
  }
  const answered = async (arm, tries = 2) => {
    const reply = await ask(ANSWER, `${left[arm]}\n\n=== QUESTIONS ===\n${list}`, { n: { type: 'number' }, answer: text })
    cost += reply.cost
    if (questions.every((_, i) => reply.items.find(({ n }) => n === i + 1)?.answer)) {
      return reply.items
    }
    if (tries > 1) {
      return answered(arm, tries - 1)
    }
    throw new Error(`${id}: questions left without an answer, so this chat does not count`)
  }
  const given = await Promise.all(ARMS.map((arm) => answered(arm)))
  const unmarked = ARMS.flatMap((arm, a) =>
    questions.map((_, i) => ({ arm, i, answer: given[a].find(({ n }) => n === i + 1).answer }))
  )
  const { entries, cost: marking } = await mark(values.model, id, questions, unmarked, values.out)
  cost += marking
  const right = Object.fromEntries(ARMS.map((arm) => [arm, entries.filter((one) => one.arm === arm && one.right).length]))
  return {
    id,
    shortening,
    of,
    size,
    asked: questions.length,
    right,
    cost,
    models: [...models],
    questions,
    entries
  }
}

const saved = existsSync(results) ? readFileSync(results, 'utf8').trim().split('\n').filter(Boolean) : []
const done = new Set(saved.map((line) => JSON.parse(line)).map(({ id, shortening }) => `${id}#${shortening}`))
const given = () => readdirSync(values.logs).flatMap((name) => (name.endsWith('.jsonl') ? join(values.logs, name) : []))
const paths = (values.logs ? given() : await chatLogs(Number(values.days)))
  .filter((path) => !path.includes(values.skip) && (!values.only || values.only.split(',').includes(nameOf(path))))
  .toSorted((a, b) => number(nameOf(a)) - number(nameOf(b))) // a fixed random order
let count = 0
async function worker() {
  for (let path = paths.shift(); path && count < Number(values.chats); path = paths.shift()) {
    try {
      const result = await test(path)
      if (result) {
        count += 1
        appendFileSync(values.dry ? join(values.out, 'dry.jsonl') : results, `${JSON.stringify(result)}\n`, { mode: 0o600 })
        console.log(JSON.stringify({ ...result, questions: undefined, entries: undefined }))
      }
    } catch (error) {
      console.error(error.message)
    }
  }
}
await worker()
