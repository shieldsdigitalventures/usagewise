// Does a Claude plan fill up with the API price? What the five-hour limit of one Max plan (5x) said while the runs of
// bench/whole-plan.md went on, next to what everything on that plan had cost by then. `reread` is text from the cache.
//   node bench/plan-meter.mjs
import { readFileSync } from 'node:fs'

const rows = readFileSync(new URL('results/plan-meter.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
const sum = (list) => list.reduce((total, one) => total + one, 0)
const [plain, ours] = ['claude-plain', 'claude-rule'].map((way) => rows.find(({ jobs }) => jobs === way))
const table = {}
for (const share of [0, 0.25, 0.5, 1]) {
  const cost = ({ reread, rest }) => share * reread + rest
  // From the second percent of each window on: the first was already partly full.
  const steps = [1, 2].flatMap((window) => {
    const [, from, ...later] = rows.filter((row) => row.window === window)
    return later.map((row) => [cost(row) - cost(from), row.percent - from.percent])
  })
  const perDollar = sum(steps.map(([x, y]) => x * y)) / sum(steps.map(([x]) => x * x))
  table[`text read again counts ${share * 100}%`] = {
    'dollars for 1%': (1 / perDollar).toFixed(2),
    'usual miss, in points': Math.sqrt(sum(steps.map(([x, y]) => (y - x * perDollar) ** 2)) / steps.length).toFixed(2),
    'the 13 jobs with Usagewise': `${((100 * cost(ours)) / cost(plain)).toFixed(1)}%`
  }
}
console.table(table)
