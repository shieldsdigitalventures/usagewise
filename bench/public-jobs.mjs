// Turns two public collections of programming jobs into jobs for bench/jobs.mjs. Keeps only the ones whose tests make sense.
//   git clone https://github.com/jkoppel/QuixBugs && git -C QuixBugs checkout 4257f44
//   git clone https://github.com/Aider-AI/polyglot-benchmark && git -C polyglot-benchmark checkout 7e0611e
//   node bench/public-jobs.mjs <folder with both> > jobs.json
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { number } from './marks.mjs'

const [root] = process.argv.slice(2)
const LARGER = 20
const read = (...path) => readFileSync(join(root, ...path), 'utf8')

/** The output of Python on these files, or null when it fails or takes more than 20 seconds. */
function python(files, args) {
  const dir = mkdtempSync(join(tmpdir(), 'public-jobs-'))
  Object.entries(files).forEach(([name, text]) => writeFileSync(join(dir, name), text))
  return new Promise((done) =>
    execFile('python3', args, { cwd: dir, timeout: 20_000, killSignal: 'SIGKILL' }, (error, output) =>
      done(error ? null : output)
    )
  )
}
const passes = async (name, code, test) =>
  (await python({ [`${name}.py`]: code, 'check_test.py': test }, ['-m', 'unittest', 'check_test.py'])) !== null

async function small(name) {
  const cases = read('QuixBugs/json_testcases', `${name}.json`)
    .split('\n')
    .filter((line) => line.trim())
  const test = (rows, seconds = 10) => `import json
import signal
import types
import unittest

from ${name} import ${name}

CASES = r'''
${rows.join('\n')}
'''


def plain(value):
    if isinstance(value, (list, tuple, types.GeneratorType)):
        return [plain(one) for one in value]
    return value


class Test(unittest.TestCase):
    def test_${name}(self):
        for line in CASES.strip().splitlines():
            signal.alarm(${seconds})  # a wrong program can run forever
            args, want = json.loads(line)
            args = args if isinstance(args, list) else [args]
            with self.subTest(args=args):
                got = plain(${name}(*args))
                if isinstance(want, float):
                    self.assertAlmostEqual(got, want, places=2)
                else:
                    self.assertEqual(got, want)
`
  const code = read('QuixBugs/python_programs', `${name}.py`)
  const right = read('QuixBugs/correct_python_programs', `${name}.py`)
  // Which cases go wrong, two seconds each: the model has to see one of them fail.
  const each = `${test(cases, 2)}

def late(*_):
    raise TimeoutError


signal.signal(signal.SIGALRM, late)
for n, line in enumerate(CASES.strip().splitlines()):
    CASES = line
    result = unittest.TestResult()
    try:
        Test('test_${name}').run(result)
    except BaseException:
        print(n)
    else:
        if not result.wasSuccessful():
            print(n)
`
  const failing = (await python({ [`${name}.py`]: code, 'each.py': each }, ['each.py']))?.split('\n').filter(Boolean) ?? []
  const wrong = failing.map((n) => cases[n])
  const seen = [...new Set([...wrong.slice(0, 1), ...cases.slice(0, 2)])]
  return {
    name,
    size: 'small',
    files: { [`${name}.py`]: code },
    seen: { [`${name}_test.py`]: test(seen) },
    hidden: { 'hidden_test.py': test(cases) },
    ask: `${name}_test.py fails. Fix ${name}.py so that python3 -m unittest ${name}_test.py passes, for any input and not just the ones in the test. Do not change the test.`,
    ok: wrong.length > 0 && (await passes(name, right, test(cases)))
  }
}

async function larger(folder) {
  const name = folder.replaceAll('-', '_')
  const from = `polyglot-benchmark/python/exercises/practice/${folder}`
  const test = read(from, `${name}_test.py`)
  const [head, ...tests] = test.split(/^(?= {4}def test_)/m)
  const docs = ['introduction.md', 'instructions.md', 'instructions.append.md'].filter((one) =>
    existsSync(join(root, from, '.docs', one))
  )
  const code = read(from, `${name}.py`)
  return {
    name,
    size: 'larger',
    files: { [`${name}.py`]: code, 'instructions.md': docs.map((one) => read(from, '.docs', one)).join('\n') },
    seen: { [`${name}_test.py`]: head + tests.filter((_, i) => i % 2 === 0 || i === tests.length - 1).join('') },
    hidden: { 'hidden_test.py': test },
    ask: `Write ${name}.py as instructions.md says. python3 -m unittest ${name}_test.py has to pass, and so does everything in the instructions that this test leaves out. Do not change the test.`,
    ok: tests.length > 1 && !(await passes(name, code, test)) && (await passes(name, read(from, '.meta/example.py'), test))
  }
}

/** Four at a time, in the order they came. */
async function each(list, make) {
  const made = []
  const next = list.entries()
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (const [i, one] of next) {
        made[i] = await make(one)
      }
    })
  )
  return made
}

const names = readdirSync(join(root, 'QuixBugs/json_testcases')).map((file) => file.replace(/\.json$/, ''))
const smalls = await each(names.toSorted(), small)
const larges = await each(
  readdirSync(join(root, 'polyglot-benchmark/python/exercises/practice')).toSorted((a, b) => number(a) - number(b)),
  larger
)
const good = [...smalls.filter(({ ok }) => ok), ...larges.filter(({ ok }) => ok).slice(0, LARGER)]
const left = [...smalls, ...larges].filter(({ ok }) => !ok).map(({ name }) => name)
console.error(`${good.length} jobs. Left out because the tests do not tell right from wrong here: ${left.join(', ') || 'none'}`)
console.log(JSON.stringify(good.map(({ ok, ...job }) => job)))
