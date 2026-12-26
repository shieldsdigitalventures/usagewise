// Does a helper that thinks less miss more? It reviews public programs in which we planted mistakes, so the right answer is known.
//   node bench/effort.mjs plant <polyglot-benchmark folder> > planted.json
//   node bench/effort.mjs run planted.json <model>:<effort>... [--at-once 3] > bench/results/effort.jsonl
//   With --together 6 one helper reviews six programs at a time, which is harder.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [what, source, ...rest] = process.argv.slice(2)
const MISTAKES = [
  [/ < /, ' <= '],
  [/ > /, ' >= '],
  [/ <= /, ' < '],
  [/ >= /, ' > '],
  [/ == /, ' != '],
  [/ and /, ' or '],
  [/ or /, ' and '],
  [/ \+ 1\b/, ' + 2'],
  [/ - 1\b/, ' - 2'],
  [/\[1:/, '[2:'],
  [/:-1\]/, ':-2]'],
  [/\bmin\(/, 'max('],
  [/\bmax\(/, 'min('],
  [/ \+= /, ' -= '],
  [/ % /, ' // '],
  [/\bTrue\b/, 'False'],
  [/\bif not /, 'if '],
  [/(?<![\w.])0(?![\w.])/, '1'],
  [/(?<![\w.])([2-9])(?![\w.])/, (_, digit) => String(Number(digit) + 1)]
]
const EACH = 4
const order = (name) => createHash('sha256').update(name).digest('hex')

function plant(folder) {
  const all = join(folder, 'python', 'exercises', 'practice')
  const work = mkdtempSync(join(tmpdir(), 'plant-'))
  return readdirSync(all).flatMap((name) => {
    const files = readdirSync(join(all, name))
    const test = files.find((file) => file.endsWith('_test.py'))
    const right = join(all, name, '.meta', 'example.py')
    if (!test || !existsSync(right)) {
      return []
    }
    const module = test.replace('_test.py', '')
    const lines = readFileSync(right, 'utf8').split('\n')
    const dir = join(work, name)
    mkdirSync(dir)
    writeFileSync(join(dir, test), readFileSync(join(all, name, test)))
    const status = (text) => {
      writeFileSync(join(dir, `${module}.py`), text.join('\n'))
      return spawnSync('python3', ['-B', '-m', 'unittest', test], { cwd: dir, timeout: 10_000 }).status
    }
    if (status(lines) !== 0) {
      return []
    }
    const planted = new Map()
    const places = lines
      .flatMap((line, i) => (/^\s*(#|def |class |import |from |raise |"|')/.test(line) ? [] : MISTAKES.map((one) => [i, one])))
      .filter(([i, [from]]) => from.test(lines[i]))
      .toSorted((a, b) => (order(`${name}${a[0]}${a[1][0]}`) < order(`${name}${b[0]}${b[1][0]}`) ? -1 : 1))
    for (const [i, [from, to]] of places) {
      // Only a mistake that the program's own tests notice, and that ends by itself. No two within two lines.
      const near = [...planted.keys()].some((other) => Math.abs(other - i) < 3)
      const line = lines[i].replace(from, to)
      if (planted.size < EACH && !near && status(lines.with(i, line)) === 1) {
        planted.set(i, line)
      }
    }
    if (planted.size < EACH) {
      return []
    }
    const docs = join(all, name, '.docs')
    const about = readdirSync(docs)
      .toSorted()
      .map((file) => readFileSync(join(docs, file), 'utf8'))
      .join('\n\n')
    const text = lines.map((line, i) => planted.get(i) ?? line).join('\n')
    return [{ name, about, text, lines: [...planted.keys()].map((i) => i + 1).toSorted((a, b) => a - b) }]
  })
}

const ASK =
  'instructions.md says what solution.py must do. Somebody broke solution.py: several lines have a mistake. Review it and find all of them. ' +
  'Do not change any file. End with one line of JSON that has only the line numbers with a mistake, such as {"lines": [3, 14]}'

const MANY =
  'Each folder here has an instructions.md that says what its solution.py must do. Somebody broke these programs: in each solution.py several lines have a mistake. ' +
  'Review all of them and find every mistake. Do not change any file. End with one line of JSON that has only the line numbers with a mistake for each folder, such as {"alpha": [3, 14], "beta": [7]}'

async function review(jobs, way) {
  const single = jobs.length === 1
  const { name } = jobs[0]
  const [model, effort] = way.split(':')
  const dir = mkdtempSync(join(tmpdir(), `review-${name}-`))
  for (const { name, about, text } of jobs) {
    const at = single ? dir : join(dir, name)
    mkdirSync(at, { recursive: true })
    writeFileSync(join(at, 'instructions.md'), about)
    writeFileSync(join(at, 'solution.py'), text)
  }
  const ours = join(dirname(dirname(fileURLToPath(import.meta.url))), 'bin', 'usagewise')
  const flags = ['--no-session-persistence', '--model', model, '--effort', effort, '--output-format', 'json']
  const began = Date.now()
  const args = [ours, 'run', 'claude', single ? ASK : MANY, '--', ...flags, '--allowedTools', 'Read,Bash(python3:*),Bash(cat:*)']
  const child = spawn(process.execPath, args, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'], timeout: 900_000 })
  let out = ''
  for await (const part of child.stdout.setEncoding('utf8')) {
    out += part
  }
  let result = {}
  try {
    result = [JSON.parse(out)].flat().findLast(({ type }) => type === 'result') ?? {}
  } catch {}
  let answer
  try {
    answer = JSON.parse([...(result.result ?? '').matchAll(/\{[^{}]*\}/g)].at(-1)[0])
  } catch {}
  const score = jobs.map(({ name, lines }) => {
    const said = [...new Set(answer?.[single ? 'lines' : name] ?? [])]
    const found = lines.filter((line) => said.includes(line)).length
    return { planted: lines.length, found, wrong: said.length - found }
  })
  const all = (key) => score.reduce((total, one) => total + one[key], 0)
  const row = {
    way,
    job: name,
    programs: jobs.length,
    planted: all('planted'),
    found: all('found'),
    wrong: all('wrong'),
    answered: Boolean(answer)
  }
  const written = result.usage?.output_tokens
  console.log(
    JSON.stringify({ ...row, dollars: result.total_cost_usd, written, seconds: Math.round((Date.now() - began) / 1000) })
  )
}

if (what === 'plant') {
  console.log(JSON.stringify(plant(source), null, 1))
} else {
  const option = (name, usual) => {
    const at = rest.indexOf(name)
    return at < 0 ? usual : Number(rest.splice(at, 2)[1])
  }
  const [atOnce, together] = [option('--at-once', 3), option('--together', 1)]
  const all = JSON.parse(readFileSync(source, 'utf8'))
  const groups = Array.from({ length: Math.floor(all.length / together) }, (_, i) => all.slice(i * together, (i + 1) * together))
  const queue = groups.flatMap((jobs, i) => rest.map((_, k) => [jobs, rest[(i + k) % rest.length]]))
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (queue.length) {
        await review(...queue.shift())
      }
    })
  )
}
