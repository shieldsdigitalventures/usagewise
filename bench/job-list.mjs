// The code to repair, the test the model sees, the test it never sees, and what the function is meant to do.
export const JOBS = {
  slug: {
    start: "export const slug = (s) => s.toLowerCase().replace(' ', '-')",
    seen: ["slug('  Hello,  World! ')", "'hello-world'"],
    hidden: ["[slug('A   B'), slug('one two three'), slug(' x ')]", "['a-b', 'one-two-three', 'x']"]
  },
  duration: {
    start: 'export const duration = (s) => parseInt(s) * 60',
    seen: ["[duration('1h30m'), duration('45s'), duration('2h')]", '[5400, 45, 7200]'],
    hidden: ["[duration('1h1m1s'), duration('90m'), duration('1h5s')]", '[3661, 5400, 3605]']
  },
  median: {
    start: 'export const median = (a) => a.sort()[Math.floor(a.length / 2)]',
    seen: ['[median([10, 9, 1]), median([4, 1, 3, 2])]', '[9, 2.5]'],
    hidden: ['(() => { const a = [100, 20, 3]; const m = median(a); return [m, a, median([5])] })()', '[20, [100, 20, 3], 5]']
  },
  csv: {
    start: "export const csv = (line) => line.split(',')",
    seen: [`csv('a,"b,c","say ""hi""",')`, `['a', 'b,c', 'say "hi"', '']`],
    hidden: [`[csv('a,,b'), csv('"",x'), csv('one')]`, "[['a', '', 'b'], ['', 'x'], ['one']]"]
  },
  days: {
    start: 'export const days = (a, b) => (new Date(b) - new Date(a)) / 1000',
    seen: ["[days('2026-02-27', '2026-03-01'), days('2026-03-01', '2026-03-01')]", '[3, 1]'],
    hidden: ["[days('2026-03-28', '2026-03-30'), days('2025-12-31', '2026-01-01')]", '[3, 2]'],
    note: 'days counts both the first and the last day.'
  },
  merge: {
    start: 'export const merge = (a, b) => ({ ...a, ...b })',
    seen: ['merge({ x: { y: 1, z: [1] } }, { x: { z: [2], w: 3 } })', '{ x: { y: 1, z: [2], w: 3 } }'],
    hidden: [
      '(() => { const a = { x: { y: 1 } }; const m = merge(a, { x: { z: 2 }, n: null }); return [m, a, merge({ a: null }, { a: { b: 1 } })] })()',
      '[{ x: { y: 1, z: 2 }, n: null }, { x: { y: 1 } }, { a: { b: 1 } }]'
    ]
  },
  roman: {
    start: "export const roman = (n) => 'I'.repeat(n)",
    seen: ['[roman(4), roman(1994), roman(39)]', "['IV', 'MCMXCIV', 'XXXIX']"],
    hidden: ['[roman(3999), roman(9), roman(444)]', "['MMMCMXCIX', 'IX', 'CDXLIV']"]
  },
  chunk: {
    start: 'export const chunk = (a, n) => [a.slice(0, n), a.slice(n)]',
    seen: ['[chunk([1, 2, 3, 4, 5], 2), chunk([], 2)]', '[[[1, 2], [3, 4], [5]], []]'],
    hidden: ['[chunk([1], 5), chunk([1, 2, 3, 4], 2)]', '[[[1]], [[1, 2], [3, 4]]]']
  },
  range: {
    start: 'export const range = (a, x) => a.indexOf(x)',
    seen: ['[range([1, 2, 2, 2, 5], 2), range([1, 3], 2)]', '[[1, 3], null]'],
    hidden: ['[range([2, 2], 2), range([], 1), range([1, 2, 3], 3)]', '[[0, 1], null, [2, 2]]'],
    note: 'range returns the first and last index of x in a sorted list, or null.'
  },
  wrap: {
    start: "export const wrap = (s, n) => s.match(new RegExp(`.{1,${n}}`, 'g'))",
    seen: ["wrap('the quick brown fox jumps', 10)", "['the quick', 'brown fox', 'jumps']"],
    hidden: ["[wrap('a b', 10), wrap('one two', 3)]", "[['a b'], ['one', 'two']]"]
  },
  calc: {
    start:
      'export const calc = (s) => {\n' +
      '  let total = 0\n' +
      "  for (const part of s.split('+')) total += Number(part)\n" +
      '  return total\n' +
      '}',
    seen: ["[calc('1+2*3'), calc('2*(3+4)')]", '[7, 14]'],
    hidden: [
      "['-(2+3)*2', '2--3', '1+', '(1', '', ' 1.5 * 2 ', '10-4-3', '1 2', '8/4/2', '2*-3', '((2))', '2)'].map((x) => calc(x))",
      '[-10, 5, null, null, null, 3, 3, null, 1, -6, 2, null]'
    ],
    note: 'calc works out + - * / with brackets, a minus in front of a number or bracket, decimals and spaces, and returns null for anything that is not a complete valid sum. Do not use eval or Function.'
  },
  cron: {
    start:
      'export const cron = (expr, from) => {\n' +
      '  const d = new Date(from)\n' +
      "  d.setMinutes(Number(expr.split(' ')[0]))\n" +
      '  return d.toISOString()\n' +
      '}',
    seen: ["cron('*/15 * * * *', '2026-03-01T10:07:00Z')", "'2026-03-01T10:15:00.000Z'"],
    hidden: [
      "[cron('0 9 * * 1-5', '2026-03-07T10:00:00Z'), cron('0 0 29 2 *', '2026-03-01T00:00:00Z'), cron('0 12 13 * 5', '2026-03-01T00:00:00Z'), cron('30 8 * * 7', '2026-03-02T00:00:00Z'), cron('0 0 * * *', '2026-01-01T00:00:00Z'), cron('5,10-12 3 * 6 *', '2026-06-01T03:10:00Z')]",
      "['2026-03-09T09:00:00.000Z', '2028-02-29T00:00:00.000Z', '2026-03-06T12:00:00.000Z', '2026-03-08T08:30:00.000Z', '2026-01-02T00:00:00.000Z', '2026-06-01T03:11:00.000Z']"
    ],
    note: 'cron returns the first UTC minute strictly after from that matches the five fields minute, hour, day of month, month, weekday, with * , - and /. If day of month and weekday are both limited, either may match. 0 and 7 are both Sunday.'
  },
  slots: {
    start: 'export const slots = (busy, open, close, min) => busy.map(([a, b]) => [b, close])',
    seen: ["slots([['09:30', '10:00']], '09:00', '12:00', 30)", "[['09:00', '09:30'], ['10:00', '12:00']]"],
    hidden: [
      "[slots([['11:00', '13:00'], ['08:00', '09:15'], ['09:10', '10:00'], ['10:20', '10:40']], '09:00', '12:00', 20), slots([], '09:00', '12:00', 30), slots([['08:00', '13:00']], '09:00', '12:00', 5), slots([['10:00', '11:00'], ['10:10', '10:20']], '09:00', '12:00', 61)]",
      "[[['10:00', '10:20'], ['10:40', '11:00']], [['09:00', '12:00']], [], []]"
    ],
    note: 'slots returns the free gaps of at least min minutes between open and close. busy may be unsorted, overlap, or reach outside opening hours.'
  }
}
