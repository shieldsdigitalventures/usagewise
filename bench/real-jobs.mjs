// Makes jobs from real changes in open-source projects, newer than what the models learned from. The picking rule is in bigger-tests-plan.md.
//   node bench/real-jobs.mjs <folder with clones> [--since 2026-11-01] [--each 2] [--only <project>,...] > real-jobs.json
// Needs a python3 with pytest and what the projects' tests import. Each job is the project before the change, with the tests from after it.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const isTest = (path) => /(^|\/)test_[^/]+\.py$|(^|\/)[^/]+_test\.py$/.test(path)
const isCode = (path) => path.endsWith('.py') && !/(^|\/)(tests?|docs?|examples?|scripts?|tools?|benchmarks?)\//.test(path)

/** The project as it was at `commit`, without its history, so nobody can look the answer up. */
export function unpack(repo, commit, dir, paths = []) {
  mkdirSync(dir, { recursive: true })
  const { stdout, status } = spawnSync('git', ['-C', repo, 'archive', commit, ...paths], { maxBuffer: 1e9 })
  return status === 0 && spawnSync('tar', ['xf', '-', '-C', dir], { input: stdout }).status === 0
}

export const place = (dir) => ({ ...process.env, PYTHONPATH: `${join(dir, 'src')}:${dir}` })

/** The tests that fail, by name; null when they could not run to the end. */
export function failing(dir, tests, seconds = 120) {
  const { stdout, status } = spawnSync(
    'python3',
    ['-B', '-m', 'pytest', '-q', '--tb=no', '-rfE', '-p', 'no:cacheprovider', '-W', 'ignore', ...tests],
    { cwd: dir, timeout: seconds * 1000, encoding: 'utf8', maxBuffer: 1e8, env: place(dir) }
  )
  const names = [...(stdout ?? '').matchAll(/^(?:FAILED|ERROR) (\S+)/gm)].map(([, name]) => name)
  return status === 0 ? [] : [1, 2].includes(status) && names.length ? names : null
}

function pick(name, clones, { since, each }) {
  const repo = join(clones, name)
  const git = (...args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1e8 }).stdout.trim()
  const found = []
  let tried = 0
  const why = {}
  const no = (reason) => {
    why[reason] = (why[reason] ?? 0) + 1
  }
  for (const commit of git('log', `--since=${since}`, '--no-merges', '--format=%H').split('\n').filter(Boolean)) {
    if (found.length === Number(each) || tried >= 12) {
      break
    }
    const changed = git('diff', '--numstat', `${commit}^`, commit)
      .split('\n')
      .map((line) => line.split('\t'))
    const code = changed.filter(([, , path]) => path && isCode(path) && !isTest(path))
    const tests = changed.map(([, , path]) => path).filter((path) => path && isTest(path))
    const size = code.reduce((all, [plus, minus]) => all + Number(plus) + Number(minus), 0)
    if (!tests.length || !code.length || code.length > 4 || size < 5 || size > 150) {
      no('size or no tests')
      continue
    }
    tried += 1
    const dir = mkdtempSync(join(tmpdir(), 'pick-'))
    try {
      const support = changed.map(([, , path]) => path).filter((path) => /(^|\/)tests?\//.test(path ?? ''))
      if (!unpack(repo, `${commit}^`, dir) || !unpack(repo, commit, dir, [...new Set([...tests, ...support])])) {
        no('files moved or deleted')
        continue
      }
      const before = failing(dir, tests)
      const after = unpack(repo, commit, dir) && failing(dir, tests)
      const whole = after?.length === 0 && failing(dir, [])
      if (!before?.length) {
        no('tests pass already, or hang')
      } else if (after?.length !== 0) {
        no('tests fail after the change too')
      } else if (!whole) {
        no('the whole suite cannot run in two minutes')
      } else {
        const text = git('log', '-1', '--format=%B', commit)
          .replace(/^(co-authored-by|signed-off-by).*$/gim, '')
          .replace(/\s*\(?#\d+\)?/g, '')
          .trim()
        found.push({
          name: `${name}-${commit.slice(0, 8)}`,
          size: 'real',
          repo: name,
          commit,
          support: [...new Set([...tests, ...support])],
          tests,
          known: whole, // fail here even with the real change, so they do not count
          lines: size,
          ask: `This folder is the open-source project ${name}. The next change to make:\n\n${text}\n\nTests for it are already there and fail. Make the change so that python3 -m pytest ${tests.join(' ')} passes, and nothing else in the project breaks. Do not change the tests.`
        })
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  console.error(name, `${found.length} jobs from ${tried} tried`, JSON.stringify(why))
  return found
}

if (process.argv[1]?.endsWith('real-jobs.mjs')) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      since: { type: 'string', default: '2026-11-01' },
      each: { type: 'string', default: '2' },
      only: { type: 'string' }
    }
  })
  const clones = resolve(positionals[0])
  const names = values.only?.split(',') ?? readdirSync(clones)
  console.log(
    JSON.stringify(
      names.flatMap((name) => pick(name, clones, values)),
      null,
      1
    )
  )
}
