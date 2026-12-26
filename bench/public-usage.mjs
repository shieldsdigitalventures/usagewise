// Counts where usage goes in thousands of other people's chats, with the same code as `usagewise check`.
//   node bench/public-usage.mjs count <list.json> > rows.jsonl     # reads each public chat, keeps only numbers
//   node bench/public-usage.mjs                                    # the numbers of docs/evidence.md, from bench/results
// list.json: [{ id, person, tool }], made from sessions.parquet of the collection; `person` is a number, or null without a name.
import { rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { claudeChat, codexChat } from '../src/check.mjs'

const FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
const PARTS = ['begin', 'reread', 'added', 'output']
const RESULTS = new URL('results/public-usage.jsonl.gz', import.meta.url)
const sum = (list) => list.reduce((total, one) => total + one, 0)
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1]
const pct = (value) => `${Math.round(value * 100)}%`

async function download(id, tries = 5) {
  for (let n = 1; ; n += 1) {
    const reply = await fetch(`${FROM}${id}.jsonl`, { signal: AbortSignal.timeout(120_000) }).catch((error) => ({
      status: error.name
    }))
    if (reply.ok) {
      return Buffer.from(await reply.arrayBuffer())
    }
    if (reply.status === 404 || n === tries) {
      return reply.status
    }
    const asked = Number(reply.headers?.get('retry-after')) // the site allows 3,000 files in five minutes
    await new Promise((wait) => setTimeout(wait, ((asked || n * 10) + Math.random() * 5) * 1_000))
  }
}

/**
 * Older versions of Claude Code often saved an answer before it was finished, with "1 token" for pages of text. Such an
 * answer has no stop reason. We estimate it from its length: in this collection, finished answers have 4.4 characters a token.
 */
function mend(text) {
  const answers = new Map()
  const lines = text.toString('utf8').split('\n')
  for (const [i, line] of lines.entries()) {
    if (!line.includes('"usage"')) {
      continue
    }
    try {
      const row = JSON.parse(line)
      if (row.type === 'assistant' && row.message?.usage) {
        const answer = answers.get(row.message.id) ?? { i, row, length: 0, finished: false }
        answer.length += (row.message.content ?? []).reduce((total, part) => total + JSON.stringify(part).length, 0)
        answer.finished ||= Boolean(row.message.stop_reason)
        answers.set(row.message.id, answer)
      }
    } catch {
      // half a line
    }
  }
  const unfinished = [...answers.values()].filter(({ finished }) => !finished)
  for (const { i, row, length } of unfinished) {
    row.message.usage.output_tokens = Math.max(row.message.usage.output_tokens ?? 0, Math.round(length / 4.4))
    lines[i] = JSON.stringify(row)
  }
  return { mended: lines.join('\n'), estimated: unfinished.length }
}

async function count(list) {
  const queue = JSON.parse(await readFile(list, 'utf8'))
  const seen = new Set() // a chat that was carried on starts with a copy of the old one, which counts once
  await Promise.all(
    Array.from({ length: 6 }, async (_, lane) => {
      const path = join(tmpdir(), `public-usage-${process.pid}-${lane}.jsonl`)
      for (let one = queue.shift(); one; one = queue.shift()) {
        const text = await download(one.id)
        if (!Buffer.isBuffer(text)) {
          console.log(JSON.stringify({ ...one, missing: text }))
          continue
        }
        const { mended, estimated } = one.tool === 'codex' ? { mended: text, estimated: 0 } : mend(text)
        writeFileSync(path, mended)
        const { steps, start, shrinks, models, ...chat } = await (one.tool === 'codex' ? codexChat(path) : claudeChat(path, seen))
        const costs = Object.fromEntries(PARTS.map((part) => [part, Math.round(chat[part])]))
        console.log(JSON.stringify({ ...one, steps, start, shrinks, models: Object.keys(models), estimated, ...costs }))
      }
      rmSync(path, { force: true })
    })
  )
}

/** The middle person, and the middle 95% of that when people are drawn again and again, always with the same draws. */
function middle(values) {
  let seed = 1
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  const draws = Array.from({ length: 10_000 }, () => median(values.map(() => values[Math.floor(random() * values.length)])))
  draws.sort((a, b) => a - b)
  return [median(values), draws[249], draws[9_749]]
}

const mode = process.argv[2]
if (mode === 'count') {
  await count(process.argv[3])
} else if (mode === 'pack') {
  writeFileSync(RESULTS, gzipSync(await readFile(process.argv[3])))
} else {
  const rows = gunzipSync(await readFile(RESULTS))
    .toString('utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  for (const tool of ['claude', 'codex']) {
    const chats = rows.filter((one) => one.tool === tool && one.steps > 0)
    const total = (list, parts = PARTS) => sum(list.flatMap((one) => parts.map((part) => one[part])))
    const own = {}
    for (const one of chats.filter(({ person }) => person !== null)) {
      own[one.person] = [...(own[one.person] ?? []), one]
    }
    const people = Object.values(own)
    const show = ([value, low, high], as) => `${as(value)} (${as(low)} to ${as(high)})`
    const whole = (value) => Math.round(value).toLocaleString('en-US')
    console.log(
      `\n${tool}: ${whole(chats.length)} chats, ${whole(sum(chats.map(({ steps }) => steps)))} steps, ${people.length} people with a name`
    )
    console.table(
      Object.fromEntries(
        PARTS.map((part) => [
          { begin: 'Start-up', reread: 'Reread', added: 'New text', output: 'Written' }[part],
          {
            'all chats': pct(total(chats, [part]) / total(chats)),
            'middle person': show(middle(people.map((all) => total(all, [part]) / total(all))), pct)
          }
        ])
      )
    )
    const shrinks = chats.flatMap((one) => one.shrinks)
    console.log(
      `Start-up text, middle person: ${show(middle(people.map((all) => median(all.map(({ start }) => start)))), whole)} tokens`
    )
    console.log(
      `Shortened: ${chats.filter((one) => one.shrinks.length).length} chats, ${shrinks.length} times, in the middle at ${whole(median(shrinks) ?? 0)} tokens`
    )
    for (const [name, few] of [
      ['15 steps or fewer', true],
      ['more than 15 steps', false]
    ]) {
      const some = chats.filter(({ steps }) => steps <= 15 === few)
      console.log(
        `Chats with ${name}: ${whole(some.length)}, start-up text ${pct(total(some, ['begin']) / total(some))} of their cost`
      )
    }
  }
  console.log(
    `\nNot readable: ${rows.filter((one) => one.missing).length}, without a step: ${rows.filter((one) => one.steps === 0).length}`
  )
}
