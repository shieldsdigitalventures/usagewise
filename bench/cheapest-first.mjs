// The numbers of "Can the cheapest model go first?" and of "Is API price a fair measure for a plan?", from our raw results.
//   node bench/cheapest-first.mjs
import { readFileSync } from 'node:fs'
import { priceOf } from '../src/prices.mjs'

const read = (name) => readFileSync(new URL(`results/${name}`, import.meta.url), 'utf8').trim()
const rows = (name) =>
  read(name)
    .split('\n')
    .map((line) => JSON.parse(line))
const sum = (list) => list.reduce((total, one) => total + one, 0)
const done = (runs) => runs.filter(({ passed, hidden }) => passed && hidden).length
const cost = (runs) => sum(runs.map(({ dollars }) => dollars))

const [ladder, sol] = [rows('cx-real.jsonl'), rows('cx-real-sol.jsonl')]
const ways = {
  '18 real changes: Luna, then Sol': ladder,
  '18 real changes: Sol': sol,
  '49 exercises: Luna, then Sol': rows('cx-ladder.jsonl'),
  '49 exercises: Luna, new wording': rows('cx-luna.jsonl'),
  '49 exercises: Haiku': rows('m-haiku.jsonl'),
  '49 exercises: Astra': rows('public-jobs.jsonl').filter(({ way }) => way === 'codex-run')
}
for (const [name, runs] of Object.entries(ways))
  console.log(`${name}: ${done(runs)} of ${runs.length} finished, $${cost(runs).toFixed(2)}`)

// Two changes of one project are alike, so whole projects are drawn, not single jobs.
const project = ({ job }) => job.replace(/-[0-9a-f]{8}$/, '')
const projects = [...new Set(ladder.map(project))]
const share = (names) => {
  const each = (runs) => names.map((name) => runs.filter((run) => project(run) === name)).flat()
  const [a, b] = [each(ladder), each(sol)]
  return Math.round((100 * (cost(a) / done(a))) / (cost(b) / done(b)))
}
let seed = 1
const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
const draws = Array.from({ length: 10_000 }, () => share(projects.map(() => projects[Math.floor(random() * projects.length)])))
draws.sort((a, b) => a - b)
console.log(`A finished real change costs ${share(projects)}% of Sol alone (${draws[249]} to ${draws[9_749]})`)

// How much one percent of the week differs between the pieces, if the plan counted in this way. New, read again, written.
const pieces = JSON.parse(read('codex-plan.json'))
const spread = (weights) => {
  const each = pieces.map((piece) => sum(['new', 'reread', 'written'].map((kind, i) => piece[kind] * weights[i])) / piece.points)
  const mean = sum(each) / each.length
  const deviation = Math.sqrt(sum(each.map((one) => (one - mean) ** 2)) / each.length)
  return { each, by: `${((100 * deviation) / mean).toFixed(1)}%` }
}
const plan = spread([1, 1, 1]).each.toSorted((a, b) => a - b)
const middle = ((plan[18] + plan[19]) / 2).toFixed(2)
console.log(
  `One percent of the week: $${middle} in the middle of ${plan.length} pieces, $${plan[0].toFixed(2)} to $${plan.at(-1).toFixed(2)}`
)
const { fresh, read: again, written } = priceOf('gpt-6.3-astra')
console.table({
  'at API prices': spread([1, 1, 1]).by,
  'every token the same': spread([1 / fresh, 1 / again, 1 / written]).by,
  'reading again free': spread([1, 0, 1]).by,
  'reading again for half the price': spread([1, 0.5, 1]).by,
  'reading again for twice the price': spread([1, 2, 1]).by
})
