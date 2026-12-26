// The memory test with everyone in the public collection. The plan: bench/many-chats-plan.md.
//   node bench/many-chats.mjs pick <shortened.jsonl> > chats.json    # which chats, by the rule in the plan; again after each round
//   node bench/many-chats.mjs needed --out <folder of quiz.mjs> --logs <folder with the shortened chats>   # Opus: which questions matter
//   node bench/many-chats.mjs join <chats.json> <folder of quiz.mjs> gpt-6.2-sol >> results/many-chats.jsonl   # numbers only, no text; the last word is who read
//   node bench/many-chats.mjs                                        # the numbers, from our raw results
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { model, number } from './marks.mjs'
import { interval } from './public-chats.mjs'
import { afterShortening } from './real-chats.mjs'

const parse = (text) =>
  text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
const lines = (path) => (existsSync(path) ? parse(readFileSync(path, 'utf8')) : [])
const result = (name) => new URL(`results/${name}`, import.meta.url)
const zipped = (name) => parse(gunzipSync(readFileSync(result(name))).toString())
const ROOM = 8_000
const LONG = 3 // chats of one person among those where more was typed than fits
const START = 24_000 // tokens Claude Code reads today before anything of the chat
const ARMS = ['without', 'newest', 'with', 'everything']

/** Whether Claude Code read enough of the chat itself, without the start-up text of then and now. */
const wasRead = ({ size, read }, first) => read - START >= 0.6 * (size - Math.min(first, size))

export function pick(scan, first, shortened, usage) {
  const start = new Map(usage.map((one) => [one.id, one.start ?? 0]))
  const failed = new Set(shortened.filter((one) => one.failed || !wasRead(one, start.get(one.id))).map(({ id }) => id))
  const old = new Set(first.map(({ id }) => id))
  const before = new Set(scan.filter(({ id }) => old.has(id)).map(({ person }) => person)) // by chat: the two lists number people differently
  const firsts = new Set()
  const longs = {}
  return scan
    .filter(({ id, person, messages, size }) => typeof person === 'number' && messages >= 5 && size >= 60_000 && !failed.has(id))
    .toSorted((a, b) => number(a.id) - number(b.id))
    .flatMap(({ id, person, typed, size, shortenings }) => {
      const main = !before.has(person) && !firsts.has(person)
      const long = typed > ROOM && (longs[person] = (longs[person] ?? 0) + 1) <= LONG
      if (main) {
        firsts.add(person)
      }
      return main || long ? [{ id, person, main, long, tokens: size, shortened: shortenings > 0 }] : []
    })
}

const NEEDED = `A person works with an assistant in a long coding chat, which is about to be shortened. You get what the person typed, the end of the chat, and questions about what they typed. Say for each question how much the assistant needs the answer to carry on well from here:
"needed": without it the next steps can go wrong, or the person has to repeat it.
"useful": it can help, but the work can go on without it.
"history": it is over, done or replaced.`

async function needed() {
  const { values } = parseArgs({ args: process.argv.slice(3), options: { out: { type: 'string' }, logs: { type: 'string' } } })
  const file = join(values.out, 'needed.jsonl')
  const done = new Set(lines(file).map(({ id }) => id))
  for (const { id, questions } of lines(join(values.out, 'quiz.jsonl')).filter((one) => !done.has(one.id))) {
    const { said, end } = await afterShortening(join(values.logs, `${id}.jsonl`), { name: id, tail: 15_000 })
    const typed = said.map((text, i) => `<message n="${i + 1}">\n${text}\n</message>`).join('\n')
    const asked = questions.map(({ question }, i) => `${i + 1}. ${question}`).join('\n')
    const item = { n: { type: 'number' }, need: { type: 'string', enum: ['needed', 'useful', 'history'] } }
    try {
      const { items, cost } = await model(
        'opus',
        NEEDED,
        `${typed}\n\n=== THE END OF THE CHAT ===\n${end}\n\n=== QUESTIONS ===\n${asked}`,
        item,
        values.out
      )
      const need = questions.map((_, i) => items.find(({ n }) => n === i + 1)?.need ?? null)
      appendFileSync(file, `${JSON.stringify({ id, need, cost })}\n`)
    } catch (error) {
      console.error(id, error.message)
    }
  }
}

/** One row a chat with all that was measured. A chat that was picked and has no quiz stays in, so nothing gets lost unseen. */
export function joined(list, quiz, second, need, reader) {
  const by = (rows) => new Map(rows.map((row) => [row.id, row]))
  const [quizzes, seconds, needs] = [by(quiz), by(second), by(need)]
  return list.map((one) => {
    const found = quizzes.get(one.id)
    if (!found) {
      return { ...one, reader, missing: true }
    }
    const marks = (entries) =>
      Object.fromEntries(
        ARMS.map((arm) => [
          arm,
          found.questions.map((_, i) => entries.find((mark) => mark.arm === arm && mark.i === i)?.right ?? null)
        ])
      )
    return {
      ...one,
      reader,
      typed: found.size.typed,
      asked: found.asked,
      need: needs.get(one.id)?.need,
      marks: marks(found.entries),
      again: seconds.has(one.id) ? marks(seconds.get(one.id).marks) : null,
      unknown: Object.fromEntries(
        ARMS.map((arm) => [
          arm,
          found.entries.filter((mark) => mark.arm === arm && /^\W*not in the chat/i.test(mark.answer)).length
        ])
      )
    }
  })
}

const mean = (list) => list.reduce((sum, one) => sum + one, 0) / list.length

/** What one side got right more than the other, with whole people drawn again and again. */
export function compare(rows, than, judge = 'marks', counts = () => true) {
  const share = (row, arm) => {
    const marks = row[judge][arm].filter((_, i) => counts(row, i))
    return marks.filter(Boolean).length / marks.length
  }
  const used = rows.filter((row) => row[judge] && row[judge].with.some((_, i) => counts(row, i)))
  if (used.length === 0) {
    return { chats: 0 }
  }
  const gain = (row) => share(row, 'with') - share(row, than)
  const people = Object.values(Object.groupBy(used, ({ person }) => person)).map((own) => own.map(gain))
  const [low, high] = interval(people)
  const gains = used.map(gain)
  const percent = (value) => (100 * value).toFixed(1)
  return {
    chats: used.length,
    people: people.length,
    questions: used.reduce((sum, row) => sum + row[judge].with.filter((_, i) => counts(row, i)).length, 0),
    than: percent(mean(used.map((row) => share(row, than)))),
    with: percent(mean(used.map((row) => share(row, 'with')))),
    everything: percent(mean(used.map((row) => share(row, 'everything')))),
    gain: percent(mean(gains)),
    from: percent(low),
    to: percent(high),
    'better, same, worse': [1, 0, -1].map((sign) => gains.filter((one) => Math.sign(one) === sign).length).join(', ')
  }
}

function report(rows) {
  console.log(`\nRead and marked by ${rows[0].reader}`)
  const asked = rows.filter(({ missing }) => !missing)
  console.log(`${rows.length} chats picked, ${asked.length} asked`)
  const main = asked.filter((row) => row.main)
  const long = asked.filter((row) => row.long)
  const isNeeded = (row, i) => row.need?.[i] === 'needed'
  console.table({
    'Main: one chat for each new person': compare(main, 'without'),
    'the same, against the last 8,000 characters typed': compare(main, 'newest'),
    'the same, marked again: more detail is not wrong': compare(main, 'without', 'again'),
    'that, against the last 8,000 characters typed': compare(main, 'newest', 'again'),
    'the same, only what is needed to carry on': compare(main, 'without', 'marks', isNeeded),
    'the same, chats that were shortened in real life': compare(
      main.filter((row) => row.shortened),
      'without'
    ),
    'the same, under 120,000 tokens': compare(
      main.filter(({ tokens }) => tokens < 120_000),
      'without'
    ),
    'the same, from 120,000 tokens': compare(
      main.filter(({ tokens }) => tokens >= 120_000),
      'without'
    ),
    'More typed than fits': compare(long, 'without'),
    'the same, only what is needed': compare(long, 'without', 'marks', isNeeded),
    'the same, against the last 8,000 characters': compare(long, 'newest'),
    'that, where the quiz saw more than 8,000': compare(
      long.filter(({ typed }) => typed > ROOM),
      'newest'
    )
  })
  for (const arm of ['without', 'with']) {
    const wrong = main.reduce((sum, row) => sum + row.marks[arm].filter((one) => !one).length, 0)
    const unknown = main.reduce((sum, row) => sum + row.unknown[arm], 0)
    console.log(`Main, ${arm}: ${wrong} answers not right, ${unknown} of them said that the text does not say it`)
  }
}

if (process.argv[1]?.endsWith('many-chats.mjs')) {
  const [way, ...paths] = process.argv.slice(2)
  if (way === 'pick') {
    const chosen = pick(
      zipped('public-scan.jsonl.gz'),
      lines(result('public-chats.jsonl')),
      lines(paths[0]),
      zipped('public-usage.jsonl.gz')
    )
    console.log(JSON.stringify(chosen, null, 1))
  } else if (way === 'needed') {
    await needed()
  } else if (way === 'join') {
    const [list, folder, reader] = paths
    const read = (name) => lines(join(folder, name))
    joined(
      JSON.parse(readFileSync(list, 'utf8')),
      read('quiz.jsonl'),
      read('second.jsonl'),
      read('needed.jsonl'),
      reader
    ).forEach((row) => console.log(JSON.stringify(row)))
  } else {
    Object.values(Object.groupBy(lines(way ?? result('many-chats.jsonl')), ({ reader }) => reader)).forEach(report)
  }
}
