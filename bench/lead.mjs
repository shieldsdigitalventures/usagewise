// One chat, many jobs: does the chat hand them over, and what does everything together cost? See test 9 in bigger-tests-plan.md.
//   node bench/lead.mjs --jobs <file of bench/public-jobs.mjs> [--chats 6] [--each 8] > bench/results/lead.jsonl
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { claudeChat, codexChat } from '../src/check.mjs'
import { claudeHome, logs } from '../src/logs.mjs'
import { failing, unpack } from './real-jobs.mjs'

const { values } = parseArgs({
  options: {
    jobs: { type: 'string' },
    only: { type: 'string' },
    clones: { type: 'string' }, // for the jobs of bench/real-jobs.mjs
    long: { type: 'string' }, // a file with text the chat has read before
    tool: { type: 'string', default: 'claude' }, // or codex
    chats: { type: 'string', default: '6' },
    each: { type: 'string', default: '8' },
    model: { type: 'string', default: 'opus' }
  }
})
const each = Number(values.each)
const plugin = fileURLToPath(new URL('..', import.meta.url))
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'lead-')))
const notes = join(folder, 'notes')
process.env.USAGEWISE_HOME = notes
spawnSync(process.execPath, [join(plugin, 'bin/usagewise'), 'tune', '--helpers', '--apply'], {
  env: { ...process.env, USAGEWISE_HOME: notes }
})
const ASK =
  'Each folder here is one job. Its JOB.md says what to do, and its test fails until the job is done. Do all of them. This computer is small, so run at most two things at the same time. Finish with one line that says which are done.'
const TOOLS = ['cd', 'ls', 'cat', 'head', 'tail', 'grep', 'echo', 'printf', 'wait', 'node', 'python3', 'usagewise']
const flags = [
  ...['--model', values.model, '--output-format', 'json', '--permission-mode', 'acceptEdits'],
  ...['--allowedTools', `${TOOLS.map((name) => `Bash(${name}:*)`).join(',')},Read,Edit,Write,Agent`]
]

const put = (dir, files) => Object.entries(files).forEach(([name, text]) => writeFileSync(join(dir, name), text))
const passes = (cwd, files) => {
  const [file] = Object.keys(files)
  const [program, args] = file.endsWith('.py') ? ['python3', ['-m', 'unittest', file]] : [process.execPath, ['--test', file]]
  return spawnSync(program, args, { cwd, timeout: 60_000 }).status === 0
}

/** What every model spent on work in this folder, from the logs. The logs are deleted, so they do not count as the user's own. */
async function spent(dir, began) {
  const own = join(claudeHome(), 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'))
  const seen = new Set()
  const models = {}
  let started = 0
  if (values.tool === 'codex') {
    for (const path of (await logs('codex', 1)).filter((path) => statSync(path).mtimeMs >= began)) {
      if (!readFileSync(path, 'latin1').slice(0, 100_000).includes(dir)) {
        continue
      }
      const chat = await codexChat(path)
      started += 1
      Object.entries(chat.models).forEach(([model, cost]) => (models[model] = (models[model] ?? 0) + cost / 1e6))
      rmSync(path)
    }
    return { dollars: Object.values(models).reduce((all, one) => all + one, 0), models, started }
  }
  for (const path of (await logs('claude', 1)).filter((path) => path.startsWith(own))) {
    const chat = await claudeChat(path, seen)
    started += 1
    Object.entries(chat.models).forEach(([model, cost]) => (models[model] = (models[model] ?? 0) + cost / 1e6))
    rmSync(path)
  }
  return { dollars: Object.values(models).reduce((all, one) => all + one, 0), models, started }
}

// The advice that was tested and then taken out of the plugin, because the chats handed nothing over.
const ADVICE = `[Usagewise] This chat is long, and every step reads all of it again. So hand over jobs, each to the cheapest model that can do it:
- A job with a command that fails until it is done, such as a failing test: a subagent with model gpt-6-luna and without this chat's history (fork_turns none), then run the command yourself, and only if it still fails give the job and what the command said to gpt-6.2-sol.
- Looking things up or listing: gpt-6-luna. Reading, reviewing, or a change without a test: gpt-6.2-sol. Design and judgement: you.
Give each the file paths and what counts as done.`

/** Codex: the hint goes in as an instruction, in the plugin's own words, because this computer has another version installed. */
const codex = (light) => [
  ...['exec', '--skip-git-repo-check', '-s', 'workspace-write', '-m', values.model, '-c', 'model_reasoning_effort=medium'],
  ...(light ? ['-c', `developer_instructions=${JSON.stringify(ADVICE)}`] : []),
  '-' // the words come through standard input, where they may be long
]

const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', ...args], { cwd })

/** Puts a job in its folder. */
function place(at, { files, seen, ask, repo, commit, support, tests }) {
  mkdirSync(at, { recursive: true })
  if (!repo) {
    put(at, { ...files, ...seen, 'JOB.md': `${ask}\n` })
    return
  }
  unpack(join(values.clones, repo), `${commit}^`, at)
  unpack(join(values.clones, repo), commit, at, support)
  const check = `PYTHONPATH=src:. python3 -B -m pytest -q -p no:cacheprovider ${tests.join(' ')}`
  put(at, { 'JOB.md': `${ask}\n\nThis test fails until it is done: ${check}\n` })
  git(at, 'init', '-q')
  git(at, 'add', '-A')
  git(at, 'commit', '-q', '-m', 'start')
}

/** Whether a job is done, by the tests it did not see. */
function isDone(at, { seen, hidden, repo, commit, support, tests, known }) {
  if (!repo) {
    put(at, { ...seen, ...hidden })
    return passes(at, seen) && passes(at, hidden)
  }
  unpack(join(values.clones, repo), commit, at, support)
  const broken = failing(at, [])
  return failing(at, tests)?.length === 0 && broken !== null && broken.every((name) => known.includes(name))
}

async function chat(light, jobs, i) {
  const dir = join(folder, `${light ? 'with' : 'without'}-${i}`)
  jobs.forEach((job) => place(join(dir, job.name), job))
  const began = Date.now()
  let out = ''
  await new Promise((done) => {
    const args = values.tool === 'codex' ? codex(light) : ['-p', ...(light ? ['--plugin-dir', plugin] : []), ...flags, '--', ASK]
    const child = spawn(values.tool, args, {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 3_600_000,
      env: { ...process.env, USAGEWISE_HOME: notes }
    })
    const before = values.long
      ? `Files we went through earlier in this chat:\n\n${readFileSync(values.long, 'utf8')}\n\nNow something else. `
      : ''
    child.stdin.end(values.tool === 'codex' ? before + ASK : '')
    child.stdout.on('data', (part) => (out += part))
    child.on('close', done)
  })
  const seconds = Math.round((Date.now() - began) / 1000)
  let said = {}
  try {
    said = [JSON.parse(out)].flat().at(-1)
  } catch {
    said.result = out.slice(-600) // Codex answers in plain text
  }
  const finished = jobs.filter((job) => isDone(join(dir, job.name), job))
  const result = { way: light ? 'with' : 'without', chat: i, jobs: jobs.length, finished: finished.length }
  const wrong = jobs.filter((job) => !finished.includes(job)).map(({ name }) => name)
  const refused = said.permission_denials?.length
  console.log(
    JSON.stringify({ ...result, wrong, ...(await spent(dir, began)), seconds, steps: said.num_turns, refused, said: said.result })
  )
}

const all = JSON.parse(readFileSync(values.jobs, 'utf8')).filter(
  ({ name }) => !values.only || values.only.split(',').includes(name)
)
for (let i = 0; i < Number(values.chats); i += 1) {
  const jobs = all.slice(i * each, (i + 1) * each)
  // Each way goes first half of the time.
  for (const light of i % 2 ? [true, false] : [false, true]) {
    await chat(light, jobs, i)
  }
}
console.error(`The work is in ${basename(folder)} in the temporary folder.`)
