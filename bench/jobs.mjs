// What does a finished job cost, and does it still get done? Each job has a test the model sees and one it does not.
//   node bench/jobs.mjs <way>... [--jobs <file of bench/public-jobs.mjs>] [--only <job>,<job>] [--at-once 3] > results.jsonl
// Ways: claude, claude-tuned (what `usagewise tune` writes for you), claude-run (`usagewise run claude`),
//       codex, codex-run. "claude" and "codex" are the tools as they come, with everything you have installed.
//       claude-helper, claude-helper-lean, claude-helper-light: a chat that gives the job to a helper, without Usagewise, with less
//       loaded, and with less loaded and the model and effort that fit. --clean leaves out everything the owner has installed.
//       claude-ladder, codex-ladder: `usagewise run` with --check: the cheapest model first, the job's own test decides.
//       claude-plain, claude-ours, claude-both: a new user's chat as it comes, with all that Usagewise does after one yes, and with
//       Ponytail too (--ponytail <its folder>). claude-rule: claude-ours with the rule of src/rule.mjs. The plan: bench/whole-plan.md.
//       claude-new, claude-new-tuned, claude-new-run: the same without your settings, plugins and connectors, as a new user has it.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { claudePlugins } from '../src/plugins.mjs'
import { priceOf } from '../src/prices.mjs'
import { DESCRIPTION, judge, TOOLS, uses } from '../src/tune.mjs'
import { JOBS } from './job-list.mjs'
import { failing, place, unpack } from './real-jobs.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    jobs: { type: 'string' },
    only: { type: 'string' },
    'at-once': { type: 'string', default: '3' },
    clean: { type: 'boolean' },
    off: { type: 'string' }, // a plugin to leave out of the helper ways, such as ponytail@ponytail
    model: { type: 'string', default: 'sonnet' },
    effort: { type: 'string' },
    with: { type: 'string' }, // a plugin for claude-run, such as ponytail
    raw: { type: 'string' }, // a folder that keeps everything the tools printed
    ponytail: { type: 'string' }, // its folder, for claude-both
    models: { type: 'string' }, // for the ladder, such as haiku,opus
    clones: { type: 'string' }, // the folder that bench/real-jobs.mjs read, for its jobs
    'codex-model': { type: 'string', default: 'gpt-6.3-astra' }
  }
})
const ours = join(dirname(dirname(fileURLToPath(import.meta.url))), 'bin', 'usagewise')
const folder = mkdtempSync(join(tmpdir(), 'jobs-'))
const claudeFlags = [
  // Without a log, so these runs do not show up in `usagewise check` and `usagewise tune`.
  ...['--no-session-persistence', '--model', values.model, '--output-format', 'stream-json', '--verbose'],
  ...(values.effort ? ['--effort', values.effort] : []),
  ...['--permission-mode', 'acceptEdits', '--allowedTools', 'Bash(node:*),Bash(python3:*),Read,Edit,Write']
]
const codexFlags = [
  '--ephemeral',
  '--json',
  '--skip-git-repo-check',
  '-s',
  'workspace-write',
  '-c',
  `model_reasoning_effort=${values.effort ?? 'medium'}`,
  '-m',
  values['codex-model']
]

const deny = { permissions: { deny: TOOLS.map(({ name }) => name) } }

async function tuned() {
  const off = judge(await uses('claude', claudePlugins(), 30)).filter((plugin) => plugin.off)
  return JSON.stringify({
    skillListingMaxDescChars: DESCRIPTION,
    ...deny,
    enabledPlugins: Object.fromEntries(off.map(({ id }) => [id, false]))
  })
}

const settings = positionals.includes('claude-tuned') ? await tuned() : ''
const plugin = dirname(dirname(ours))
const give = (ask) =>
  `Start one agent with the Agent tool (subagent_type general-purpose, no model) and give it this job, word for word: "${ask}" Do nothing else yourself. Then tell me in one line what it reported.`
const without = values.off ? ['--settings', JSON.stringify({ enabledPlugins: { [values.off]: false } })] : []
const viaHelper = (ask) => [
  'claude',
  [
    '-p',
    '--plugin-dir',
    plugin,
    ...(values.clean ? asNew : []),
    ...without,
    ...claudeFlags.with(-1, `${claudeFlags.at(-1)},Agent`),
    '--',
    give(ask)
  ]
]
const homes = Object.fromEntries(
  ['claude-helper', 'claude-helper-lean', 'claude-helper-light', 'claude-ours', 'claude-both', 'claude-rule'].map((way) => [
    way,
    join(folder, `notes-${way}`)
  ])
)
if (positionals.includes('claude-helper')) {
  // The choice is on by itself, so this way needs it off.
  spawnSync(process.execPath, [ours, 'tune', '--helpers', '--undo'], {
    env: { ...process.env, USAGEWISE_HOME: homes['claude-helper'] }
  })
}
// The rule of src/rule.mjs came after the first comparison, so only claude-rule has it.
Object.entries(homes).forEach(([way, home]) => {
  mkdirSync(home, { recursive: true, mode: 0o700 })
  writeFileSync(join(home, 'rule'), way === 'claude-rule' ? 'on' : 'off')
})
const steps = values.models ? ['--models', values.models] : []
const asNew = ['--setting-sources', 'project', '--strict-mcp-config']
const smaller = JSON.stringify({ skillListingMaxDescChars: DESCRIPTION, ...deny })
const whole =
  (...more) =>
  (ask) => ['claude', ['-p', ...asNew, ...more, ...claudeFlags.with(-1, `${claudeFlags.at(-1)},Agent,Skill`), '--', ask]]
const WAYS = {
  'claude-plain': whole(),
  'claude-ours': whole('--plugin-dir', plugin, '--settings', smaller),
  'claude-rule': whole('--plugin-dir', plugin, '--settings', smaller),
  'claude-both': whole('--plugin-dir', plugin, '--plugin-dir', values.ponytail, '--settings', smaller),
  claude: (ask) => ['claude', ['-p', ...claudeFlags, '--', ask]],
  'claude-tuned': (ask) => ['claude', ['-p', '--settings', settings, ...claudeFlags, '--', ask]],
  'claude-run': (ask) => [
    process.execPath,
    [ours, 'run', 'claude', ask, ...(values.with ? ['--with', values.with] : []), '--', ...claudeFlags]
  ],
  'claude-new': (ask) => ['claude', ['-p', ...asNew, ...claudeFlags, '--', ask]],
  'claude-new-tuned': (ask) => ['claude', ['-p', ...asNew, '--settings', smaller, ...claudeFlags, '--', ask]],
  'claude-new-run': (ask) => [process.execPath, [ours, 'run', 'claude', ask, '--', ...asNew, ...claudeFlags]],
  'claude-helper': viaHelper,
  'claude-helper-lean': viaHelper,
  'claude-helper-light': viaHelper,
  'claude-ladder': (ask, check) => [
    process.execPath,
    [ours, 'run', 'claude', ask, '--check', check, ...steps, '--', ...claudeFlags]
  ],
  'codex-ladder': (ask, check) => [
    process.execPath,
    [ours, 'run', 'codex', ask, '--check', check, ...steps, '--', ...codexFlags.slice(0, -2)] // it picks the model itself
  ],
  codex: (ask) => ['codex', ['exec', ...codexFlags, ask]],
  'codex-run': (ask) => [process.execPath, [ours, 'run', 'codex', ask, '--', ...codexFlags]]
}

const testFile = (job, [call, want]) =>
  `import assert from 'node:assert/strict'\nimport { test } from 'node:test'\nimport { ${job} } from './${job}.mjs'\n` +
  `test('${job}', () => assert.deepEqual(${call}, ${want}))\n`

const ours13 = () =>
  Object.entries(JOBS).map(([name, { start, seen, hidden, note = '' }]) => ({
    name,
    files: { [`${name}.mjs`]: `${start}\n` },
    seen: { [`${name}.test.mjs`]: testFile(name, seen) },
    hidden: { 'hidden.test.mjs': testFile(name, hidden) },
    ask: `${name}.test.mjs fails. Fix ${name}.mjs so that node --test passes, for any input and not just the ones in the test. ${note} Do not change the test.`
  }))

const put = (dir, files) => Object.entries(files).forEach(([name, text]) => writeFileSync(join(dir, name), text))
const command = ([file]) => (file.endsWith('.py') ? ['python3', '-m', 'unittest', file] : [process.execPath, '--test', file])
const passes = (dir, files) => {
  const [program, ...args] = command(Object.keys(files))
  return spawnSync(program, args, { cwd: dir, timeout: 60_000 }).status === 0
}

/** Claude Code reports dollars itself. For Codex they follow from its token counts and the API price. */
function usage(way, rows, tried) {
  if (way.startsWith('claude')) {
    const first = rows.find(({ type }) => type === 'assistant')?.message.usage ?? {}
    const results = rows.filter(({ type }) => type === 'result')
    const costs = [...new Map(results.map((one) => [one.session_id, one.total_cost_usd])).values()]
    const inside = rows.find(({ type, parent_tool_use_id: parent }) => type === 'assistant' && parent)?.message
    const helper = inside?.usage
    const asked = rows
      .flatMap(({ message }) => (Array.isArray(message?.content) ? message.content : []))
      .find(({ name }) => name === 'Agent')
    return {
      ...(inside && { helperModel: inside.model, label: asked?.input.description }),
      ...(helper && { helper: helper.input_tokens + helper.cache_read_input_tokens + helper.cache_creation_input_tokens }),
      start: (first.input_tokens ?? 0) + (first.cache_read_input_tokens ?? 0) + (first.cache_creation_input_tokens ?? 0),
      // A chat reports again each time something in the background is done, and every report holds the ones before it.
      ...(results.length > 1 && { reports: results.length }),
      dollars: costs.length ? costs.reduce((all, one) => all + one, 0) : undefined
    }
  }
  const turns = rows.filter(({ type }) => type === 'turn.completed').map(({ usage }) => usage)
  const models = tried.length ? tried : [values['codex-model']]
  const dollars = turns.reduce(
    (all, { input_tokens: input = 0, cached_input_tokens: cached = 0, output_tokens: output = 0 }, i) => {
      const price = priceOf(models[i] ?? models.at(-1))
      return all + ((input - cached) * price.fresh + cached * price.read + output * price.written) / 1e6
    },
    0
  )
  return { read: turns.at(-1)?.input_tokens ?? 0, model: models.at(-1), dollars }
}

/** The folder of a job, how to test it, and how much code changed. */
function prepare(dir, { files, seen, hidden, repo, commit, support, tests, known }) {
  if (!repo) {
    mkdirSync(dir)
    put(dir, { ...files, ...seen })
    const lines = (name) => readFileSync(join(dir, name), 'utf8').match(/\S.*/g)?.length ?? 0
    return {
      check: command(Object.keys(seen))
        .map((part) => JSON.stringify(part))
        .join(' '),
      lines: () => Object.keys(files).reduce((all, name) => all + lines(name), 0),
      results: () => {
        put(dir, { ...seen, ...hidden }) // the seen test again, in case the model changed it
        return { passed: passes(dir, seen), hidden: passes(dir, hidden) }
      }
    }
  }
  const source = join(values.clones, repo)
  const git = (...args) =>
    spawnSync('git', ['-C', dir, '-c', 'user.name=x', '-c', 'user.email=x@localhost', ...args], { encoding: 'utf8' })
  unpack(source, `${commit}^`, dir)
  unpack(source, commit, dir, support)
  git('init', '-q')
  git('add', '-A')
  git('commit', '-q', '-m', 'start')
  return {
    check: `python3 -B -m pytest -q -p no:cacheprovider ${tests.join(' ')}`,
    lines: () =>
      [...git('diff', '--numstat', 'HEAD').stdout.matchAll(/^(\d+)\t(\d+)/gm)].reduce((all, [, a, b]) => all + +a + +b, 0),
    results: () => {
      unpack(source, commit, dir, support)
      const broken = failing(dir, [])
      return {
        passed: failing(dir, tests)?.length === 0,
        hidden: broken !== null && broken.every((name) => known.includes(name))
      }
    }
  }
}

async function run(way, job) {
  const { name, size, ask } = job
  const dir = join(folder, `${name}-${way}`)
  const { check, lines, results } = prepare(dir, job)
  const [program, args] = WAYS[way](ask, check)
  const began = Date.now()
  let out = ''
  let said = ''
  await new Promise((done) => {
    const env = {
      ...(job.repo ? place(dir) : process.env),
      ...((values.clean || way.startsWith('claude-new')) && { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }),
      ...(homes[way] && { USAGEWISE_HOME: homes[way] }),
      // A model in the settings of the user is one we do not change: here the chat's own.
      ...(way === 'claude-helper-lean' && { CLAUDE_CODE_SUBAGENT_MODEL: values.model })
    }
    const child = spawn(program, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], timeout: 1_800_000, env })
    child.stdout.on('data', (part) => (out += part))
    child.stderr.on('data', (part) => {
      said += part
      process.stderr.write(part)
    })
    child.on('close', done)
  })
  const seconds = Math.round((Date.now() - began) / 1000)
  if (values.raw) {
    writeFileSync(join(values.raw, `${name}-${way}.jsonl`), out)
  }
  const rows = out.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)]
    } catch {
      return []
    }
  })
  const tried = [...said.matchAll(/^\[usagewise\] (\S+) tries/gm)].map(([, model]) => model)
  const changed = lines()
  const result = { way, job: name, ...(size && { size }), ...(tried.length && { tried }), ...results(), lines: changed }
  console.log(JSON.stringify({ ...result, ...usage(way, rows, tried), seconds }))
}

const all = values.jobs ? JSON.parse(readFileSync(values.jobs, 'utf8')) : ours13()
const jobs = values.only ? all.filter(({ name }) => values.only.split(',').includes(name)) : all
// Every way gets a turn at going first, so a warm cache favours none of them.
const queue = jobs.flatMap((job, i) => positionals.map((_, k) => [positionals[(i + k) % positionals.length], job]))
await Promise.all(
  Array.from({ length: Number(values['at-once']) }, async () => {
    while (queue.length) {
      await run(...queue.shift())
    }
  })
)
