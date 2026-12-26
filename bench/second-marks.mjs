// Has another model mark the answers of bench/quiz.mjs again, without telling it which side they are from.
//   node bench/second-marks.mjs --out <the folder quiz.mjs wrote to> [--model opus] [--at-once 3] [--kind]
// --kind: more detail than the right answer does not make an answer wrong.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { mark, models } from './marks.mjs'

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    model: { type: 'string', default: 'opus' },
    'at-once': { type: 'string', default: '3' },
    kind: { type: 'boolean' }
  }
})
const lines = (name) => {
  const path = join(values.out, name)
  return existsSync(path)
    ? readFileSync(path, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : []
}
const key = ({ id, shortening }) => `${id}#${shortening}`
const done = new Set(lines('second.jsonl').map(key))
const left = lines('quiz.jsonl').filter((one) => !done.has(key(one)))
async function worker() {
  for (let one = left.shift(); one; one = left.shift()) {
    try {
      const { id, shortening, questions } = one
      const unmarked = one.entries.map(({ arm, i, answer }) => ({ arm, i, answer }))
      const { cost, entries } = await mark(values.model, id, questions, unmarked, values.out, { kind: values.kind })
      const marks = entries.map(({ arm, i, right }) => ({ arm, i, right }))
      appendFileSync(
        join(values.out, 'second.jsonl'),
        `${JSON.stringify({ id, shortening, cost, models: [...models], marks })}\n`,
        { mode: 0o600 }
      )
      console.log(id, cost.toFixed(3))
    } catch (error) {
      console.error(error.message)
    }
  }
}
await Promise.all(Array.from({ length: Number(values['at-once']) }, worker))
