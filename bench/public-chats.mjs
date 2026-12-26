// The numbers of the test on other people's chats, worked out the way bench/public-chats-plan.md says.
//   node bench/public-chats.mjs
import { readFileSync } from 'node:fs'
import { number } from './marks.mjs'

const rows = readFileSync(new URL('results/public-chats.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
const mean = (list) => list.reduce((total, one) => total + one, 0) / list.length
const pct = (value) => `${Math.round(value * 100)}%`

/** The middle 95% of the mean when whole people are drawn again and again, always with the same draws. */
export function interval(people) {
  let seed = 1
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  const means = Array.from({ length: 10_000 }, () =>
    mean(Array.from(people, () => people[Math.floor(random() * people.length)]).flat())
  ).toSorted((a, b) => a - b)
  return [means[249], means[9_749]]
}

/** `side`: "right" for the marks of Sonnet, "second" for those of Opus. */
export function summary(all, side) {
  const gain = (one) => (one[side].with - one[side].without) / one.asked
  const people = [...new Set(all.map(({ person }) => person))].map((who) => all.filter(({ person }) => person === who).map(gain))
  const gains = all.map(gain)
  const share = (arm) => pct(mean(all.map((one) => one[side][arm] / one.asked)))
  const [low, high] = interval(people)
  return {
    chats: all.length,
    people: people.length,
    questions: all.reduce((total, { asked }) => total + asked, 0),
    without: share('without'),
    with: share('with'),
    everything: share('everything'),
    gain: Math.round(mean(gains) * 100),
    interval: [Math.round(low * 100), Math.round(high * 100)],
    better: gains.filter((one) => one > 0).length,
    same: gains.filter((one) => one === 0).length,
    worse: gains.filter((one) => one < 0).length
  }
}

// Some chats come without a name. The plan took those for one person; counting them by project is more careful.
const named = ({ person }) => typeof person === 'number'
const seen = new Set()
const planned = (one) => (named(one) ? one.person : 'no name')
export const first = rows
  .toSorted((a, b) => number(a.id) - number(b.id))
  .filter((one) => !seen.has(planned(one)) && seen.add(planned(one)))
if (process.argv[1]?.endsWith('public-chats.mjs')) {
  console.table({
    'One chat a person, main result': summary(first, 'right'),
    'The same, marked by Opus': summary(first, 'second'),
    'The same, only people with a name': summary(first.filter(named), 'right'),
    'All chats': summary(rows, 'right'),
    'All chats, marked by Opus': summary(rows, 'second'),
    'All chats, no name = one person': summary(
      rows.map((one) => ({ ...one, person: planned(one) })),
      'right'
    )
  })
  const agreed = rows.reduce((total, one) => total + one.agreed, 0)
  const marks = rows.reduce((total, one) => total + one.asked * 3, 0)
  console.log(`Sonnet and Opus gave the same mark ${agreed} of ${marks} times (${pct(agreed / marks)}).`)
}
