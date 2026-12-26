// Everything together on real changes: what it cost and what got done. The plan: bench/whole-plan.md.
//   node bench/whole.mjs [results.jsonl]   (whole.jsonl: 18 jobs; fresh.jsonl: 13 the rule had never seen)
import { readFileSync } from 'node:fs'
import { compare } from './public-jobs-report.mjs'

// claude-medium and claude-rule-medium ran at medium effort, the others at high.
const PAIRS = [
  ['claude-plain', 'claude-ours'],
  ['claude-plain', 'claude-both'],
  ['claude-plain', 'claude-medium'],
  ['claude-ours', 'claude-medium'],
  ['claude-plain', 'claude-rule'],
  ['claude-ours', 'claude-rule'],
  ['claude-plain', 'claude-rule-medium'],
  ['claude-rule', 'claude-rule-medium']
]
const project = (job) => job.replace(/-[^-]+$/, '')

export function whole(path = new URL('results/whole.jsonl', import.meta.url)) {
  const rows = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const ways = new Set(rows.map(({ way }) => way))
  const pairs = PAIRS.filter((pair) => pair.every((way) => ways.has(way)))
  return Object.fromEntries(pairs.map(([base, way]) => [`${way} against ${base}`, compare(rows, base, way, project)]))
}

if (process.argv[1]?.endsWith('whole.mjs')) {
  console.table(whole(process.argv[2]))
}
