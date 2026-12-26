import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ladder } from '../src/run.mjs'

const program = join(dirname(dirname(fileURLToPath(import.meta.url))), 'bin', 'usagewise')
const root = mkdtempSync(join(tmpdir(), 'ladder '))

// A stand-in for claude and codex: it writes down what it was asked, and only one model does the job right.
const bin = join(root, 'bin')
mkdirSync(bin)
writeFileSync(
  join(bin, 'fake.js'),
  `const { appendFileSync, writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
if (args[0] !== 'features') {
  const model = args[args.findLastIndex((one) => one === '--model' || one === '-m') + 1]
  appendFileSync('asked.jsonl', JSON.stringify({ model, job: args.at(-1), args }) + '\\n')
  if (model === process.env.GOOD) writeFileSync('done', '')
  if (model === process.env.STOPS) process.exit(7)
}
`
)
for (const name of ['claude', 'codex']) {
  writeFileSync(join(bin, `${name}.cmd`), '@ECHO off\r\n"%_prog%"  "%dp0%\\fake.js" %*\r\n')
  writeFileSync(join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'fake.js')}" "$@"\n`)
  chmodSync(join(bin, name), 0o755)
}
writeFileSync(
  join(root, 'check.js'),
  "console.log('looking for done'); process.exit(require('node:fs').existsSync('done') ? 0 : 1)"
)
const check = `"${process.execPath}" "${join(root, 'check.js')}"`

function run(good, ...args) {
  const cwd = mkdtempSync(join(root, 'project-'))
  const { status, stderr } = spawnSync(process.execPath, [program, 'run', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: bin + delimiter + process.env.PATH,
      Path: bin + delimiter + process.env.PATH,
      GOOD: good,
      CLAUDE_CONFIG_DIR: join(root, 'claude'),
      CODEX_HOME: join(root, 'codex'),
      USAGEWISE_HOME: join(root, 'home')
    }
  })
  const log = join(cwd, 'asked.jsonl')
  const asked = existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : []
  return { status, stderr, asked, models: asked.map(({ model }) => model), cwd }
}

test('with a check the cheapest model goes first, and the next one only when it still fails', () => {
  const first = run('haiku', 'claude', 'Fix it', '--check', check)
  assert.deepEqual([first.status, first.models], [0, ['haiku']])
  assert.match(first.stderr, /Done by haiku/)
  assert.match(first.asked[0].job, /^Fix it\n\nThe job is done when this command passes[^]*looking for done$/)

  const second = run('sonnet', 'claude', 'Fix it', '--check', check, '--', '--model', 'opus')
  assert.deepEqual([second.status, second.models], [0, ['haiku', 'sonnet']])
  assert.match(second.asked[1].job, /^A smaller model has already tried this[^]*Fix it/)

  const none = run('nobody', 'claude', 'Fix it', '--check', check)
  assert.deepEqual([none.status, none.models], [1, ['haiku', 'sonnet', 'opus']])
  assert.match(none.stderr, /No model got it to pass/)
})

test('a check that passes already is refused, because it cannot tell when the job is done', () => {
  const { status, stderr, models } = run('haiku', 'claude', 'Fix it', '--check', `"${process.execPath}" --version`)
  assert.deepEqual([status, models], [2, []])
  assert.match(stderr, /passes already/)
  const typo = run('haiku', 'claude', 'Fix it', '--check', 'nmp-is-no-command test')
  assert.deepEqual([typo.status, typo.models], [2, []])
  assert.match(typo.stderr, /a command that is not there/)
  assert.match(run('haiku', 'claude', 'Fix it', '--check', '').stderr, /--check is empty/)
})

test('you can choose the models, and without a check only one runs', () => {
  assert.deepEqual(run('b', 'codex', 'Fix it', '--check', check, '--models', 'a,b,c').models, ['a', 'b'])
  const alone = run('x', 'claude', 'Fix it', '--', '--model', 'x')
  assert.deepEqual([alone.status, alone.models, alone.asked[0].job], [0, ['x'], 'Fix it'])
  assert.match(run('x', 'claude', 'Fix it', '--models', 'a').stderr, /--models needs --check/)
})

test('a job with a check may change files and run the check, unless you say what it may do', () => {
  const flags = (...args) => run('haiku', 'claude', 'Fix it', '--check', check, ...args).asked[0].args
  assert.ok(flags().includes('acceptEdits') && flags().some((flag) => flag.startsWith(`Bash(${check})`)))
  const only = run('haiku', 'claude', 'Fix it', '--check', 'node missing.js').asked[0].args
  assert.equal(only[only.indexOf('--allowedTools') + 1], 'Bash(node missing.js)') // that command and no other
  assert.ok(!flags('--', '--permission-mode', 'plan').includes('acceptEdits'))
  const more = flags('--', '--allowedTools', 'Bash(git log)')
  assert.ok(more.includes('acceptEdits') && more.includes(`Bash(${check})`) && more.includes('Bash(git log)'))
  assert.ok(run('gpt-6-luna', 'codex', 'Fix it', '--check', check).asked[0].args.includes('workspace-write'))
  const own = ['--', '-c', 'sandbox_mode="read-only"']
  assert.ok(!run('gpt-6-luna', 'codex', 'Fix it', '--check', check, ...own).asked[0].args.includes('workspace-write'))
  assert.ok(!run('x', 'claude', 'Fix it', '--', '--model', 'x').asked[0].args.includes('acceptEdits'))
})

test('in Codex the newest model of each kind takes part', () => {
  const file = join(root, 'models.json')
  const slugs = [
    'gpt-6.9-astra',
    'gpt-6.10-astra',
    'gpt-5.6-luna',
    'gpt-6-luna',
    'gpt-6.2-sol',
    'gpt-reserve',
    'codex-auto-review'
  ]
  writeFileSync(file, JSON.stringify({ models: slugs.map((slug) => ({ slug })) }))
  assert.deepEqual(ladder('codex', file), ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.10-astra'])
  assert.equal(ladder('codex', join(root, 'missing')).length, 3)
})

test('a model that stops with an error, such as at a usage limit, is not followed by a more expensive one', () => {
  process.env.STOPS = 'haiku'
  const stopped = run('sonnet', 'claude', 'Fix it', '--check', check)
  assert.deepEqual([stopped.status, stopped.models], [7, ['haiku']])
  assert.match(stopped.stderr, /no other model is asked/)
  assert.deepEqual(run('sonnet', 'claude', 'Fix it', '--check', check, '--', '--max-turns', '3').models, ['haiku', 'sonnet'])
  delete process.env.STOPS
})

test('a check that misses its test runner is something a model can solve', { skip: process.platform === 'win32' }, () => {
  assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', 'CI=1 sh -c no-such-runner').models[0], 'haiku')
})

test(
  'a check that cannot run stops before any model, and odd output does not stop it',
  { skip: process.platform === 'win32' },
  () => {
    const loud = run('haiku', 'claude', 'Fix it', '--check', 'head -c 70000000 /dev/zero | tr "\\0" a; test -f done')
    assert.deepEqual([loud.status, loud.models], [2, []])
    assert.match(loud.stderr, /more than 64 MB/)
    assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', 'cd . && nmp-is-no-command test').models, [])
    assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', '/etc/hosts').models, [])
    assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', 'printf "a\\000b"; test -f done').models, ['haiku'])
  }
)

test('stopping it stops the job too', { skip: process.platform === 'win32' }, async () => {
  const cwd = mkdtempSync(join(root, 'project-'))
  const slow = join(root, 'slow')
  mkdirSync(slow, { recursive: true })
  writeFileSync(join(slow, 'claude'), '#!/bin/sh\ntouch began\nexec sleep 3\n')
  chmodSync(join(slow, 'claude'), 0o755)
  const child = spawn(process.execPath, [program, 'run', 'claude', 'Fix it'], {
    cwd,
    env: {
      ...process.env,
      PATH: slow + delimiter + process.env.PATH,
      CLAUDE_CONFIG_DIR: join(root, 'claude'),
      USAGEWISE_HOME: join(root, 'home')
    },
    stdio: 'ignore'
  })
  while (!existsSync(join(cwd, 'began'))) await new Promise((ready) => setTimeout(ready, 20))
  const began = Date.now()
  child.kill('SIGTERM')
  const [, signal] = await once(child, 'exit')
  assert.equal(signal, 'SIGTERM')
  assert.ok(Date.now() - began < 2_000)
})

test('a job may begin like a list, and options that do nothing are refused', () => {
  const list = '- fix the date\n- add a test'
  assert.equal(run('x', 'claude', list, '--', '--model', 'x').asked[0].job, list)
  assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', 'FOO=1 nmp-is-no-command test').models, [])
  assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', '(nmp-is-no-command test)').models, [])
  // what a test runner says about a program it misses itself is something a model can solve
  const inside = `node -e "console.log(String.fromCharCode(39) + 'jest' + String.fromCharCode(39) + ' is not recognized as'); process.exit(1)"`
  assert.deepEqual(run('haiku', 'claude', 'Fix it', '--check', inside).models[0], 'haiku')
  const says = (...args) =>
    spawnSync(process.execPath, [program, ...args], { env: { ...process.env, USAGEWISE_HOME: root }, encoding: 'utf8' })
  assert.match(says('tune', '--helpers', '--undo', '--effort', 'high').stderr, /goes with none of the others/)
  assert.match(says('tune', 'undo').stderr, /takes no "undo"/)
  assert.match(says('tune', '--helpers', '--model', 'sonet').stderr, /has a model called "sonet"/)
})

test('what you set yourself wins over what run sets', { skip: process.platform === 'win32' }, () => {
  const cwd = mkdtempSync(join(root, 'project-'))
  const own = mkdtempSync(join(root, 'own-'))
  writeFileSync(join(own, 'claude'), '#!/bin/sh\nprintf %s "$CLAUDE_CODE_PROMPT_CACHE_TTL" > ttl\n')
  chmodSync(join(own, 'claude'), 0o755)
  spawnSync(process.execPath, [program, 'run', 'claude', 'Fix it'], {
    cwd,
    env: {
      ...process.env,
      PATH: own + delimiter + process.env.PATH,
      CLAUDE_CODE_PROMPT_CACHE_TTL: '1h',
      CLAUDE_CONFIG_DIR: join(root, 'claude'),
      USAGEWISE_HOME: join(root, 'home')
    }
  })
  assert.equal(readFileSync(join(cwd, 'ttl'), 'utf8'), '1h')
})
