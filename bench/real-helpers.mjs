// What did the helpers in other people's chats use, and what would they cost with the model Usagewise picks? A calculation.
//   node bench/real-helpers.mjs count > helpers.jsonl      # reads the public chats named in bench/results, keeps no text
//   node bench/real-helpers.mjs                            # the numbers of docs/evidence.md, from bench/results
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { choose } from '../src/choose.mjs'
import { priceOf } from '../src/prices.mjs'

const OURS = /^(?:general-purpose|Explore|Plan|claude)$/
const FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
const read = async (name) =>
  gunzipSync(await readFile(new URL(`results/${name}.jsonl.gz`, import.meta.url)))
    .toString()
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

async function count() {
  const queue = (await read('public-usage')).filter(({ tool, missing }) => tool !== 'codex' && !missing)
  const seen = new Set() // a chat that was carried on starts with a copy of the old one
  const lane = async () => {
    for (let one = queue.shift(); one; one = queue.shift()) {
      let text = ''
      for (let n = 1; !text && n < 9; n += 1) {
        const reply = await fetch(`${FROM}${one.id}.jsonl`).catch(() => null)
        text = reply?.ok ? await reply.text() : ''
        if (reply?.status === 404) {
          break
        }
        if (!text) {
          await new Promise((wait) => setTimeout(wait, 1_000 * (Number(reply?.headers.get('retry-after')) || 10 * n)))
        }
      }
      const jobs = new Map()
      for (const line of text.split('\n').filter((line) => /"(?:Task|Agent)"|tool_result/.test(line))) {
        const { message } = JSON.parse(line)
        for (const part of Array.isArray(message?.content) ? message.content : []) {
          if (part.type === 'tool_use' && /^(?:Task|Agent)$/.test(part.name) && !seen.has(part.id)) {
            seen.add(part.id)
            const { kind, model } = choose(part.input, { model: message.model, effort: 'high', offered: ['haiku', 'sonnet'] })
            const { subagent_type: own = 'general-purpose', model: named } = part.input
            const type = OURS.test(own) ? own : 'their own' // a name of their own can say who they are
            jobs.set(part.id, { chat: one.id, person: one.person, type, chatModel: message.model, named, kind, model })
          } else if (part.type === 'tool_result' && jobs.has(part.tool_use_id)) {
            const [, tokens, tools] = JSON.stringify(part.content).match(/total_tokens: (\d+)\\*n?tool_uses: (\d+)/) ?? []
            Object.assign(jobs.get(part.tool_use_id), tokens && { tokens: Number(tokens), tools: Number(tools) })
          }
        }
      }
      jobs.forEach((job) => console.log(JSON.stringify(job)))
    }
  }
  await Promise.all(Array.from({ length: 10 }, lane))
}

const NOW = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' }
const family = (model) => Object.keys(NOW).find((name) => model?.includes(name))

/**
 * Dollars for one helper. The chats say how large it was at its end and how many tools it used, not each step. So: three steps
 * for four tools, a start of 12,000 tokens, even growth, everything read again on each step, 250 tokens written a step and 600 at
 * the end. The three models differ by almost the same factor for each kind of token, so other guesses here change little.
 */
function dollars(name, { tokens: all, tools }, { start = 12_000, written = 250, times = 1 } = {}) {
  const tokens = all * times
  const steps = Math.max(1, Math.round(tools * 0.75)) + 1
  const first = Math.min(tokens, start)
  const again = ((steps - 1) * (first + first + ((tokens - first) * (steps - 1)) / steps)) / 2
  const { fresh, read, written: out } = priceOf(NOW[name], tokens) // Haiku is dearer above 100,000 tokens; we count all of it so
  return (tokens * fresh + again * read + Math.min(tokens * 0.4, written * steps + 600) * out) / 1e6
}

async function report() {
  const all = await read('real-helpers')
  const sized = all.filter(({ tokens, chatModel }) => tokens && family(chatModel))
  const ours = ({ type }) => OURS.test(type)
  const cost = (jobs, look, guess) => {
    const sum = [0, 0]
    for (const job of jobs) {
      const usual = family(job.named) ?? family(job.chatModel)
      const picked = !job.named && ours(job) && job.model ? (job.kind === 'look' && look) || job.model : usual
      sum[0] += dollars(usual, job, { ...guess, times: 1 })
      sum[1] += dollars(picked, job, picked === usual ? { ...guess, times: 1 } : guess)
    }
    return sum
  }
  const line = (name, [before, after]) =>
    console.log(`${name}: $${before.toFixed(0)} -> $${after.toFixed(0)}, ${Math.round((100 * after) / before)}%`)
  const people = (jobs) => new Set(jobs.map(({ person }) => person).filter((one) => one !== null)).size
  console.log(`${all.length} helpers in ${new Set(all.map(({ chat }) => chat)).size} chats of ${people(all)} people with a name`)
  console.log(`the chat named a model for ${Math.round((100 * all.filter(({ named }) => named).length) / all.length)}%`)
  console.log(`${sized.length} with their size`)
  const chosen = sized.filter(ours)
  line('all helpers', cost(sized))
  line(`the ${chosen.length} that the choice covers`, cost(chosen))
  for (const kind of ['look', 'make', 'hard', null]) {
    const jobs = chosen.filter((job) => job.kind === kind)
    line(`  ${kind ?? 'not clear'}, ${jobs.length}`, cost(jobs))
  }
  line('without the search helper Explore', cost(chosen.filter(({ type }) => type !== 'Explore')))
  line('with Sonnet for looking up', cost(chosen, 'sonnet'))
  const clear = (job) => job.kind === 'make'
  line('a clear change, if Sonnet needs 1.9 times the tokens', cost(chosen.filter(clear), undefined, { times: 1.9 }))
  for (const guess of [{ start: 30_000 }, { start: 5_000 }, { written: 100 }, { written: 800 }, { times: 1.9 }]) {
    line(`with another guess, ${JSON.stringify(guess)}`, cost(chosen, undefined, guess))
  }
  const groups = Object.values(
    chosen.reduce((found, job) => {
      const key = job.person ?? 'no name' // nobody knows how many people these are, so they count as one
      found[key] = [...(found[key] ?? []), job]
      return found
    }, {})
  ).map((jobs) => cost(jobs))
  let seed = 1
  const draw = () => groups[(seed = (seed * 48_271) % 2_147_483_647) % groups.length]
  const shares = Array.from({ length: 10_000 }, () => {
    const sum = [0, 0]
    for (let n = 0; n < groups.length; n += 1) {
      const [before, after] = draw()
      sum[0] += before
      sum[1] += after
    }
    return sum[1] / sum[0]
  }).toSorted((a, b) => a - b)
  console.log(`95% of draws of people: ${Math.round(100 * shares[249])}% to ${Math.round(100 * shares[9_749])}%`)
}

await (process.argv[2] === 'count' ? count() : report())
