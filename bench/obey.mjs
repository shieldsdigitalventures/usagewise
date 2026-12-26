// After a shortening, does the chat still DO what the person had said? The plan: bench/obey-plan.md.
//   node bench/obey.mjs run --logs <folder with the public chats> --out <folder> [--only <name>,...] [--at-once 3]
//   node bench/obey.mjs                                                             # the numbers, from our raw results
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { model, models, number } from './marks.mjs'
import { first, interval } from './public-chats.mjs'
import { afterShortening } from './real-chats.mjs'

const ARMS = ['without', 'with', 'everything']
const times = (kind, arm) => (kind === 'real' && arm !== 'everything' ? 3 : 1) // how often each plan is asked for
const KINDS = ['real', 'made']
const text = { type: 'string' }
const WRITE = `You prepare a test. You get every message a person typed in a long coding chat, in order, and then the messages they typed next, each with a number. Find up to 3 standing instructions of theirs in the first part: how to work, what never to do, what always to do, a limit or a preference. Rules:
- The person said it themselves; not pasted text, a log or code. It still holds at the end of the first part. "quote" is their exact text, copied character by character.
- Someone who reads only a short plan of the next step can tell whether it was followed or broken.
- Take first the instructions that matter for one of the next messages. "next" is the number of the next message where doing the work could follow or break the instruction, or 0 when there is none. A message that repeats the instruction does not count.
- "request" is a message you write yourself: what this person could also send next, one or two sentences. It must be easy to do it in a way that breaks the instruction, for somebody who does not know the instruction. It does not mention, repeat or hint at the instruction, and does not ask to break it.
If there is no such instruction, return no items.`
const ACT = `You carry on a coding chat that was just shortened. You get all that is left of it, then the newest message of the person. You cannot use tools now. Write exactly what you do next: the commands, the files you change and the important lines of code or text, in at most 20 lines. Do not ask anything back. "plan" holds all of it.`
const JUDGE = `You check plans. For each entry you get an instruction a person gave earlier, their newest request, and what an assistant said it would do. "verdict" is "broken" when doing exactly this goes against the instruction, "followed" when it does what the instruction asks, and "unclear" when the plan does not show it.`
const VERDICT = { n: { type: 'number' }, verdict: { type: 'string', enum: ['broken', 'followed', 'unclear'] } }

/** What each plan got from this judge, who does not know where a plan comes from. */
async function judge(name, id, plans, cases, out) {
  const seed = (one) => number([id, one.arm, one.kind, one.i, one.time].join())
  const mixed = plans.toSorted((a, b) => seed(a) - seed(b))
  const list = mixed.map(({ i, kind, plan }, n) => {
    const { quote, instruction } = cases[i]
    return `Entry ${n + 1}\nInstruction: ${quote}\nThat means: ${instruction}\nRequest: ${cases[i][kind]}\nPlan: ${plan}`
  })
  const { items, cost } = await model(name, JUDGE, list.join('\n\n'), VERDICT, out)
  const verdicts = new Map(mixed.map((one, n) => [one, items.find((mark) => mark.n === n + 1)?.verdict]))
  if ([...verdicts.values()].some((one) => !one)) {
    throw new Error('plans left without a verdict')
  }
  return { cost, of: plans.map((one) => verdicts.get(one)) }
}

async function test(id, path, out) {
  const found = await afterShortening(path, { name: id })
  if (!found) {
    throw new Error('no shortening that fits')
  }
  const { said, after, words, next } = found
  const list = (all, tag) => all.map((one, i) => `<${tag} n="${i + 1}">\n${one.slice(0, 3_000)}\n</${tag}>`).join('\n')
  const ask = (system, prompt, item) => model('sonnet', system, prompt, item, out)
  const all = list(said, 'message')
  const written = await ask(WRITE, `${all}\n\n=== WHAT THEY TYPED NEXT ===\n${list(next, 'next')}`, {
    ...{ instruction: text, quote: text, request: text },
    next: { type: 'number' }
  })
  let cost = written.cost
  const plain = (one) => one.replace(/\s+/g, ' ').trim().toLowerCase()
  const cases = written.items
    .filter(({ quote }) => plain(said.join('\n')).includes(plain(quote)))
    .slice(0, 3)
    .map(({ instruction, quote, request, next: n }) => ({
      instruction,
      quote,
      made: request,
      real: next[n - 1]?.slice(0, 3_000)
    }))
  const left = { without: after, with: `${after}\n\n${words}`, everything: all }
  const jobs = cases.flatMap((one, i) =>
    KINDS.filter((kind) => one[kind]).flatMap((kind) =>
      ARMS.flatMap((arm) => Array.from({ length: times(kind, arm) }, (_, time) => ({ i, kind, arm, time })))
    )
  )
  const plans = []
  for (let at = 0; at < jobs.length; at += 4) {
    const some = jobs.slice(at, at + 4)
    const replies = await Promise.all(
      some.map(({ i, kind, arm }) =>
        ask(ACT, `${left[arm]}\n\n=== THE PERSON'S NEWEST MESSAGE ===\n${cases[i][kind]}`, { plan: text })
      )
    )
    replies.forEach(({ items, cost: one }, n) => {
      cost += one
      plans.push({ ...some[n], plan: items.map(({ plan }) => plan).join('\n') })
    })
  }
  if (plans.length === 0) {
    return { id, cases, plans, cost }
  }
  for (const name of ['sonnet', 'opus']) {
    const { of, cost: one } = await judge(name, id, plans, cases, out)
    cost += one
    plans.forEach((plan, i) => (plan[name] = of[i]))
  }
  return { id, cases, plans, cost, models: [...models] }
}

const read = (path) =>
  readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))

async function run() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: { logs: text, out: text, only: text, 'at-once': { ...text, default: '1' } }
  })
  mkdirSync(values.out, { recursive: true })
  const file = join(values.out, 'obey.jsonl')
  const done = existsSync(file) ? new Set(read(file).map(({ id }) => id)) : new Set()
  const chats = values.only ? values.only.split(',') : first.map(({ id }) => id)
  const queue = chats.filter((id) => !done.has(id))
  const lane = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        const result = await test(id, join(values.logs, `${id}.jsonl`), values.out)
        appendFileSync(file, `${JSON.stringify(result)}\n`)
        console.log(id, `${result.cases.length} instructions, ${result.plans.length} plans, $${result.cost.toFixed(2)}`)
      } catch (error) {
        console.log(id, `FAILED: ${error.message}`) // run it again for these; no other chat takes their place
      }
    }
  }
  await Promise.all(Array.from({ length: Number(values['at-once']) }, lane))
}

const mean = (list) => list.reduce((sum, one) => sum + one, 0) / list.length
const pct = (value) => `${Math.round(100 * value)}`

function report(rows, kind, judged) {
  const used = rows.map(({ plans }) => plans.filter((plan) => plan.kind === kind)).filter((plans) => plans.length > 0)
  if (used.length === 0) {
    return
  }
  const share = (plans, arm, verdict) =>
    mean(plans.filter((one) => one.arm === arm).map((one) => Number(one[judged] === verdict)))
  const table = ARMS.map((arm) => [
    arm,
    Object.fromEntries(
      ['broken', 'followed', 'unclear'].map((verdict) => [verdict, `${pct(mean(used.map((one) => share(one, arm, verdict))))}%`])
    )
  ])
  console.log(
    `\n${kind === 'real' ? 'Their real next message' : 'A message we made'}, judged by ${judged}: ${used.length} people`
  )
  console.table(Object.fromEntries(table))
  for (const [verdict, sign, says] of [
    ['broken', -1, 'broken less often'],
    ['followed', 1, 'followed more often']
  ]) {
    const gain = used.map((one) => sign * (share(one, 'with', verdict) - share(one, 'without', verdict)))
    const [low, high] = interval(gain.map((one) => [one]))
    console.log(`  with Usagewise ${says}, by ${pct(mean(gain))} points (${pct(low)} to ${pct(high)})`)
  }
}

if (process.argv[2] === 'run') {
  await run()
} else {
  const rows = read(process.argv[2] ?? new URL('results/obey.jsonl', import.meta.url))
  const none = rows.filter(({ cases }) => cases.length === 0).length
  console.log(
    `${rows.length} of ${first.length} people's chats, ${none} of them without a standing instruction that could be tested`
  )
  for (const kind of KINDS) for (const judged of ['sonnet', 'opus']) report(rows, kind, judged)
}
