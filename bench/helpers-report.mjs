// The numbers about helpers in docs/evidence.md, from our raw results, worked out the way bench/bigger-tests-plan.md says.
//   node bench/helpers-report.mjs
import { readFileSync } from 'node:fs'
import { compare } from './public-jobs-report.mjs'

const rows = (name) =>
  readFileSync(new URL(`results/${name}.jsonl`, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const sum = (list) => list.reduce((total, one) => total + one, 0)
const round = (value) => Math.round(value * 10) / 10

/** Each level against Opus at max on the same reviews, with the middle 95% when reviews are drawn again and again. */
function levels(all) {
  const by = {}
  for (const one of all) {
    by[one.way] = [...(by[one.way] ?? []), one]
  }
  const base = Object.fromEntries(by['opus:max'].map((one) => [one.job, one]))
  const table = {}
  for (const [way, runs] of Object.entries(by)) {
    const pairs = runs.filter(({ job }) => base[job]).map((one) => [one, base[one.job]])
    const cost = (list) => (100 * sum(list.map(([a]) => a.dollars))) / sum(list.map(([, b]) => b.dollars))
    const gain = (list) => (100 * sum(list.map(([a, b]) => a.found - b.found))) / sum(list.map(([a]) => a.planted))
    let seed = 1
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
    const draws = Array.from({ length: 10_000 }, () => pairs.map(() => pairs[Math.floor(random() * pairs.length)]))
    const middle = (what) => {
      const sorted = draws.map(what).toSorted((a, b) => a - b)
      return `${round(what(pairs))} (${round(sorted[249])} to ${round(sorted[9_749])})`
    }
    table[way] = {
      reviews: runs.length,
      found: `${sum(runs.map(({ found }) => found))} of ${sum(runs.map(({ planted }) => planted))}`,
      'wrong lines': sum(runs.map(({ wrong }) => wrong)),
      'cost of a review': `$${(sum(runs.map(({ dollars }) => dollars)) / runs.length).toFixed(3)}`,
      seconds: Math.round(sum(runs.map(({ seconds }) => seconds)) / runs.length),
      'cost, max is 100': middle(cost),
      'points more found than max': middle(gain)
    }
  }
  return table
}

console.log('A chat that gives its job to a helper, without and with `usagewise tune --helpers`')
console.table({ 'Claude Code on our server': compare(rows('helper-jobs'), 'claude-helper', 'claude-helper-light') })
console.log('Reviews of one program with four planted mistakes')
console.table(levels(rows('effort')))
console.log('Reviews of seven programs at once')
console.table(levels(rows('effort-hard')))
