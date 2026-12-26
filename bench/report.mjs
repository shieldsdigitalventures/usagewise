// Turns the raw results into the README's numbers: prints the table, draws docs/chart-light.svg and docs/chart-dark.svg.
//   node bench/report.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { compare, publicJobs } from './public-jobs-report.mjs'
import { whole } from './whole.mjs'

const here = (path) => new URL(path, import.meta.url)
const rows = readFileSync(here('results/jobs.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
const sum = (numbers) => numbers.reduce((total, one) => total + one, 0)
const median = (numbers) => [...numbers].sort((a, b) => a - b)[numbers.length >> 1]

const ways = {}
for (const way of new Set(rows.map((row) => row.way))) {
  const runs = rows.filter((row) => row.way === way)
  const done = runs.filter(({ passed, hidden }) => passed && hidden).length
  ways[way] = {
    done: `${done} of ${runs.length}`,
    text: median(runs.map(({ start, read }) => start ?? read)),
    // A job that failed still cost something, so the finished ones share its price.
    cost: sum(runs.map(({ dollars }) => dollars)) / done,
    seconds: median(runs.map(({ seconds }) => seconds))
  }
}
const share = (way) => Math.round((ways[way].cost / ways[way.split('-')[0]].cost) * 100)

console.log(
  '| Way | Finished | Text at the start (Codex: read in all) | Cost per finished job | Seconds |\n|---|---|---|---|---|'
)
for (const way of Object.keys(ways).sort()) {
  const { done, text, cost, seconds } = ways[way]
  console.log(`| ${way} | ${done} | ${text.toLocaleString('en-US')} | $${cost.toFixed(3)}, ${share(way)}% | ${seconds} |`)
}

// The chart: what the same work costs with Usagewise. One direction only, and every bar with its margin.
const lines = (name) =>
  readFileSync(here(`results/${name}`), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const numbers = ({ share: text }) => text.match(/\d+/g).map(Number)
const GROUPS = [
  ...(existsSync(here('results/fresh.jsonl'))
    ? [
        [
          'A real change, the whole chat',
          '13 changes in open-source projects',
          numbers(whole(here('results/fresh.jsonl'))['claude-rule against claude-plain'])
        ]
      ]
    : []),
  [
    'A change done by a helper',
    '17 changes in open-source projects',
    numbers(compare(lines('real-changes.jsonl'), 'claude-helper', 'claude-helper-light'))
  ],
  ['A small job from a script', '49 jobs with “usagewise run”', numbers(compare(publicJobs(), 'claude-new', 'claude-new-run'))]
]
const LOOKS = {
  light: { ink: '#191919', quiet: '#666666', axis: '#c2c2c2', rest: '#e9e9e9', with: '#257de0', margin: '#191919' },
  dark: { ink: '#efefef', quiet: '#9c9c9c', axis: '#474747', rest: '#262a31', with: '#338ced', margin: '#efefef' }
}
const LEFT = 268
const FULL = 400
const ROW = 62
const HEIGHT = 40 + GROUPS.length * ROW
const at = (percent) => LEFT + (FULL * Math.min(percent, 100)) / 100

const said = GROUPS.map(([one, two, [share, low, high]]) => `${one}, ${two}: ${share}% of the cost, margin ${low} to ${high}.`)
for (const [mode, look] of Object.entries(LOOKS)) {
  const groups = GROUPS.map(([one, two, [share, low, high]], i) => {
    const y = 40 + i * ROW
    return [
      `<text x="0" y="${y + 13}" fill="${look.ink}" font-weight="600">${one}</text>`,
      `<text x="0" y="${y + 33}" fill="${look.quiet}">${two}</text>`,
      `<rect x="${LEFT}" y="${y + 3}" width="${FULL}" height="26" rx="4" fill="${look.rest}"/>`,
      `<rect x="${LEFT}" y="${y + 3}" width="${at(share) - LEFT}" height="26" rx="4" fill="${look.with}"/>`,
      `<path d="M${at(low)} ${y + 37}H${at(high)}M${at(low)} ${y + 33}v8M${at(high)} ${y + 33}v8" stroke="${look.quiet}" stroke-width="1.5"/>`,
      `<text x="${LEFT + FULL + 14}" y="${y + 22}" fill="${look.ink}" font-size="18" font-weight="600">${share}%</text>`
    ].join('\n')
  })
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 ${HEIGHT}" width="760" height="${HEIGHT}" role="img" aria-label="${said.join(' ')}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="15">`,
    `<text x="${LEFT}" y="18" fill="${look.quiet}">Cost with Usagewise</text>`,
    `<text x="${LEFT + FULL}" y="18" fill="${look.quiet}" text-anchor="end">without: 100%</text>`,
    ...groups,
    '</svg>\n'
  ]
  writeFileSync(here(`../docs/chart-${mode}.svg`), svg.join('\n'))
}
console.log(said.join('\n'))
