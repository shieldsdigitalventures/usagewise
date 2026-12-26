// How often do our word rules send a job to a cheaper model that needed more? Real helper jobs from public chats, labelled by a
// model that does not know our rules. The plan: bench/obey-plan.md.
//   node bench/blind-names.mjs run > results/blind-names.jsonl     # downloads some of the public chats, about 100 Opus calls
//   node bench/blind-names.mjs                                     # the numbers
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import { kindOf } from '../src/choose.mjs'
import { model, number } from './marks.mjs'

const FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
const WANTED = 1_000 // the first half may change the rules, the second half is only for the score
const LABEL = `A coding chat hands jobs to helpers. For each job you get its name and the start of its text. Say what kind of work it is:
"look": only finding or reading things, and reporting facts; nothing is changed and little judgement is needed.
"clear": a change or a run whose right result is already said; an ordinary, careful programmer could do it from this text alone.
"hard": finding the cause of a fault, reviewing or judging, designing, risky or irreversible work, or a change where much has to be worked out.
Judge the work itself, not how it is worded.`

const lines = (text) =>
  text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

async function chatJobs(chat) {
  let reply = await fetch(`${FROM}${chat}.jsonl`)
  while (reply.status === 429) {
    await new Promise((wait) => setTimeout(wait, 1_000 * (Number(reply.headers.get('retry-after')) || 30)))
    reply = await fetch(`${FROM}${chat}.jsonl`)
  }
  if (!reply.ok) {
    throw new Error(`The collection answers ${reply.status}. Try again later.`)
  }
  return (await reply.text())
    .split('\n')
    .filter((line) => /"(?:Task|Agent)"/.test(line))
    .flatMap((line) => JSON.parse(line).message?.content ?? [])
    .filter((part) => part?.type === 'tool_use' && /^(?:Task|Agent)$/.test(part.name) && !part.input.model)
    .filter(({ input: { subagent_type: type = 'general-purpose' } }) => /^(?:general-purpose|Explore|claude)$/.test(type))
    .toSorted((a, b) => number(a.id) - number(b.id))
    .slice(0, 3) // of one chat, so no one's way of naming things counts too much
    .map(({ id, input }) => ({ chat, id, input }))
}

async function run() {
  const file = await readFile(new URL('results/real-helpers.jsonl.gz', import.meta.url))
  const chats = [...new Set(lines(gunzipSync(file).toString()).map(({ chat }) => chat))]
  chats.sort((a, b) => number(`blind ${a}`) - number(`blind ${b}`))
  const jobs = []
  while (jobs.length < WANTED && chats.length > 0) {
    jobs.push(...(await chatJobs(chats.shift())))
  }
  for (let at = 0; at < WANTED; at += 10) {
    const some = jobs.slice(at, Math.min(at + 10, WANTED))
    const text = some.map(
      ({ input }, i) => `Job ${i + 1}\nName: ${input.description}\nText: ${String(input.prompt).slice(0, 1_500)}`
    )
    const item = { n: { type: 'number' }, kind: { type: 'string', enum: ['look', 'clear', 'hard'] } }
    const { items } = await model('opus', LABEL, text.join('\n\n'), item, tmpdir())
    // No text of the chats is kept, only where to find it.
    some.forEach(({ chat, id, input }, i) => {
      const label = items.find(({ n }) => n === i + 1)?.kind
      console.log(
        JSON.stringify({ chat, id, type: input.subagent_type, half: at < WANTED / 2 ? 1 : 2, ours: kindOf(input), label })
      )
    })
  }
}

async function report() {
  const rows = lines(await readFile(new URL('results/blind-names.jsonl', import.meta.url), 'utf8')).filter(({ label }) => label)
  const goes = { look: 'Haiku', make: 'Sonnet' }
  for (const half of [1, 2]) {
    const some = rows.filter((row) => row.half === half)
    const table = {}
    for (const { ours, label } of some) {
      const row = (table[goes[ours] ?? "the chat's own"] ??= { look: 0, clear: 0, hard: 0 })
      row[label] += 1
    }
    console.log(`\n${half === 1 ? 'Jobs the rules were changed with' : 'Jobs nobody looked at'}: ${some.length}`)
    console.log('Down: the model our rules pick. Across: what a model that does not know the rules calls the job.')
    console.table(table)
  }
}

await (process.argv[2] === 'run' ? run() : report())
