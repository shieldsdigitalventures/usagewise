// The numbers of the test with public jobs, worked out the way bench/bigger-tests-plan.md says.
//   node bench/public-jobs-report.mjs
import { readFileSync } from 'node:fs'

const sum = (list) => list.reduce((total, one) => total + one, 0)
const done = ({ passed, hidden }) => passed && hidden
/** What a finished job cost: one that failed still cost something, so the finished ones share its price. */
const each = (runs) => sum(runs.map(({ dollars }) => dollars)) / runs.filter(done).length

/**
 * `way` against `base` on the jobs both did, with the middle 95% when jobs are drawn again and again, always with the same draws.
 * `by`: what is drawn as one piece, such as all jobs of a project.
 */
export function compare(all, base, way, by = (job) => job) {
  const runs = (name) => Object.fromEntries(all.filter((one) => one.way === name).map((one) => [one.job, one]))
  const [a, b] = [runs(base), runs(way)]
  const jobs = Object.keys(a).filter((job) => b[job])
  const share = (list) => each(list.map((job) => b[job])) / each(list.map((job) => a[job]))
  let seed = 1
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  const names = [...new Set(jobs.map(by))]
  const pieces = names.map((name) => jobs.filter((job) => by(job) === name))
  const draws = Array.from({ length: 10_000 }, () => share(pieces.flatMap(() => pieces[Math.floor(random() * pieces.length)])))
  draws.sort((x, y) => x - y)
  const [plain, lean] = [jobs.map((job) => a[job]), jobs.map((job) => b[job])]
  const pct = (value) => Math.round(value * 100)
  return {
    jobs: jobs.length,
    'finished without': plain.filter(done).length,
    'finished with': lean.filter(done).length,
    'cost without': `$${each(plain).toFixed(3)}`,
    'cost with': `$${each(lean).toFixed(3)}`,
    share: `${pct(share(jobs))}% (${pct(draws[249])} to ${pct(draws[9_749])})`,
    cheaper: `${jobs.filter((job) => b[job].dollars < a[job].dollars).length} of ${jobs.length}`
  }
}

export const publicJobs = () =>
  readFileSync(new URL('results/public-jobs.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

if (process.argv[1]?.endsWith('public-jobs-report.mjs')) {
  const rows = publicJobs()
  const table = {}
  for (const [name, base, way] of [
    ['Claude Code on our server', 'claude', 'claude-run'],
    ['Claude Code, new user', 'claude-new', 'claude-new-run'],
    ['Codex on our server', 'codex', 'codex-run']
  ]) {
    table[`${name}, all`] = compare(rows, base, way)
    for (const size of ['small', 'larger']) {
      const some = rows.filter((one) => one.size === size)
      if (some.length > 0) {
        table[`${name}, ${size}`] = compare(some, base, way)
      }
    }
  }
  console.table(table)
}
