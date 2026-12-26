// Can a cheap model look things up as well as a strong one? Each job is a real change in an open-source project: the model
// reads its description and the code from just before it, and names the files to change. The change itself says which are right.
//   node bench/find.mjs pick <folder of git clones> 3 > find.json
//   node bench/find.mjs run find.json <folder of git clones> gpt-6-luna gpt-6.2-sol haiku >> find.jsonl   # skips what is done
//   node bench/find.mjs report find.jsonl
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { priceOf } from '../src/prices.mjs'

const [what, from, ...rest] = process.argv.slice(2)
const isTest = (path) => /(^|\/)(tests?|testing|docs?|examples?|benchmarks?)\/|(^|\/)(test_|conftest)|_test\.py$/.test(path)
const git = (repo, ...args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1e8 }).stdout.trim()

function pick(clones, each) {
  const jobs = []
  for (const name of readdirSync(clones).toSorted()) {
    const repo = join(clones, name)
    let found = 0
    for (const commit of git(repo, 'log', '-400', '--no-merges', '--format=%H').split('\n')) {
      if (found === Number(each)) {
        break
      }
      const files = git(repo, 'diff', '--name-only', `${commit}^`, commit).split('\n')
      const right = files.filter((path) => path.endsWith('.py') && !isTest(path))
      const text = git(repo, 'log', '-1', '--format=%B', commit)
        .replace(/^(?:co-authored-by|signed-off-by|reviewed-by).*$/gim, '')
        .replace(/\(?#\d+\)?/g, '')
        .trim()
      const named = right.some((path) => text.includes(path) || text.includes(path.split('/').at(-1)))
      // One or two files, with a test, described in some words, and without the answer in the description.
      if (right.length < 1 || right.length > 2 || !files.some(isTest) || text.length < 60 || text.length > 2_000 || named) {
        continue
      }
      if (/^(?:bump|release|chore|docs?|style|lint|typing|merge|revert)\b/i.test(text)) {
        continue
      }
      jobs.push({ id: `${name}-${commit.slice(0, 8)}`, name, commit, text, right })
      found += 1
    }
  }
  return jobs
}

const ask = (text) =>
  `Someone is about to make the change below in the Python project in this folder. Find which existing source files have to change for it. Leave out tests, docs and changelogs. Change nothing yourself.\n\n<change>\n${text}\n</change>\n\nEnd your answer with one line: FILES: and then at most three paths from this folder, the most likely first, with commas between them.`

// The model sees the project and the system, not the rest of the computer, where the answers may be. Codex has a setting for
// that; Claude Code goes into a box of bubblewrap (Linux), with its own login.
const home = homedir()
const box = (dir) => [
  ...['--unshare-pid', '--die-with-parent', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp'],
  ...['--ro-bind', '/usr', '/usr', '--ro-bind', '/etc', '/etc', '--ro-bind-try', '/run/systemd/resolve', '/run/systemd/resolve'],
  ...['--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64'],
  ...['.claude', '.claude.json'].flatMap((name) => ['--bind-try', join(home, name), join(home, name)]),
  ...['--tmpfs', join(home, '.claude/projects')],
  ...['.local/bin', '.local/share/claude'].flatMap((name) => ['--ro-bind-try', join(home, name), join(home, name)]),
  ...(process.env.ALSO?.split(':') ?? []).flatMap((path) => ['--bind', path, path]), // what your own hooks need
  ...['--setenv', 'TMPDIR', '/tmp', '--bind', dir, '/work', '--chdir', '/work']
]

function start(command, args, dir) {
  return new Promise((done) => {
    let out = ''
    const child = spawn(command, args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'], timeout: 400_000 })
    child.stdout.on('data', (part) => (out += part))
    child.on('close', () => done(out))
  })
}

const programs = ['codex', 'rg'].map((name) => spawnSync('which', [name], { encoding: 'utf8' }).stdout.trim()).filter(Boolean)
const only = `permissions.look.filesystem={":minimal"="read",${programs.map((path) => `"${path}"="read",`).join('')}":workspace_roots"={"."="read"}}`

async function look(model, job, dir) {
  const claude = !model.startsWith('gpt-')
  const out = claude
    ? await start(
        'bwrap',
        [
          ...box(dir),
          ...['claude', '-p', '--model', model, '--effort', 'high', '--tools', 'Bash,Read', '--allowedTools', 'Bash,Read'],
          ...['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json'],
          ...['--', ask(job.text)]
        ],
        dir
      )
    : await start(
        'codex',
        [
          ...[
            'exec',
            '--skip-git-repo-check',
            '--ephemeral',
            '--json',
            '-m',
            model,
            '-c',
            'default_permissions="look"',
            '-c',
            only
          ],
          ...['-c', 'model_reasoning_effort="high"', '-c', 'features.plugins=false', '-c', 'features.apps=false', ask(job.text)]
        ],
        dir
      )
  if (claude) {
    const { result = '', total_cost_usd: dollars, num_turns: steps } = JSON.parse(out)
    return { answer: result, dollars, steps }
  }
  const rows = out
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
  const answer = rows.filter(({ item }) => item?.type === 'agent_message').at(-1)?.item.text ?? ''
  const usage = rows.findLast(({ type }) => type === 'turn.completed')?.usage
  const { fresh, read, written } = priceOf(model)
  const cached = usage?.cached_input_tokens ?? 0
  const dollars = usage && ((usage.input_tokens - cached) * fresh + cached * read + usage.output_tokens * written) / 1e6
  return {
    answer,
    dollars,
    steps: rows.filter(({ item, type }) => type === 'item.completed' && item?.type === 'command_execution').length
  }
}

async function run(jobs, clones, models) {
  const done = new Set(
    readFileSync(process.env.DONE ?? '/dev/null', 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .map(({ id, model }) => id + model)
  )
  const queue = jobs
    .flatMap((job) => models.map((model) => ({ job, model })))
    .filter(({ job, model }) => !done.has(job.id + model))
  await Promise.all(
    Array.from({ length: Number(process.env.LANES ?? 3) }, async () => {
      for (let one = queue.shift(); one; one = queue.shift()) {
        const { job, model } = one
        const dir = mkdtempSync(join(tmpdir(), 'find-'))
        const began = Date.now()
        try {
          // The code without its history, because the history has the answer.
          const tar = spawnSync('git', ['-C', join(clones, job.name), 'archive', `${job.commit}^`], { maxBuffer: 1e9 }).stdout
          spawnSync('tar', ['-x', '-C', dir], { input: tar })
          const { answer, dollars, steps } = await look(model, job, dir)
          const files = (answer.match(/FILES:(.*)/g)?.at(-1) ?? '')
            .replace(/FILES:|[`*]/g, '')
            .split(',')
            .map((path) =>
              path
                .trim()
                .replace(/^\.\//, '')
                .replace(/^\/work\//, '')
            )
            .filter(Boolean)
            .slice(0, 3)
          const hit = job.right.filter((path) => files.includes(path)).length
          console.log(
            JSON.stringify({
              id: job.id,
              model,
              files,
              right: job.right,
              first: job.right.includes(files[0]),
              hit,
              all: hit === job.right.length,
              dollars,
              steps,
              seconds: Math.round((Date.now() - began) / 1000)
            })
          )
        } catch (error) {
          console.error(job.id, model, String(error).slice(0, 200))
        } finally {
          rmSync(dir, { recursive: true, force: true })
        }
      }
    })
  )
}

function report(path) {
  const rows = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  for (const model of new Set(rows.map((row) => row.model))) {
    const mine = rows.filter((row) => row.model === model)
    const count = (key) => mine.filter((row) => row[key]).length
    const dollars = mine.reduce((sum, row) => sum + (row.dollars ?? 0), 0)
    const seconds = mine.map((row) => row.seconds).toSorted((a, b) => a - b)[mine.length >> 1]
    console.log(
      `${model}: ${mine.length} jobs; a right file named ${count('hit')}, named first ${count('first')}, all right files ${count('all')}; $${dollars.toFixed(3)}, ${seconds} s in the middle`
    )
    console.log(
      `  missed: ${
        mine
          .filter((row) => !row.hit)
          .map(({ id }) => id)
          .join(', ') || 'none'
      }`
    )
  }
}

if (what === 'pick') {
  console.log(JSON.stringify(pick(from, rest[0]), null, 1))
} else if (what === 'run') {
  await run(JSON.parse(readFileSync(from, 'utf8')), rest[0], rest.slice(1))
} else {
  report(from)
}
