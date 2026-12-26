import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const program = join(dirname(dirname(fileURLToPath(import.meta.url))), 'bin', 'usagewise')
const root = mkdtempSync(join(tmpdir(), 'cloud '))
const bin = join(root, 'bin')
const home = join(root, 'home')
mkdirSync(bin)
// A stand-in for claude and codex: it notes how it was called, and quotes one line that is there and one that is not.
writeFileSync(
  join(bin, 'fake.js'),
  `const { appendFileSync, readFileSync } = require('node:fs')
appendFileSync(process.env.CALLS, JSON.stringify({ args: process.argv.slice(2), text: readFileSync(0, 'utf8') }) + '\\n')
console.log(process.env.ANSWER)
`
)
for (const name of ['claude', 'codex']) {
  writeFileSync(join(bin, `${name}.cmd`), '@ECHO off\r\n"%_prog%"  "%dp0%\\fake.js" %*\r\n')
  writeFileSync(join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'fake.js')}" "$@"\n`)
  chmodSync(join(bin, name), 0o755)
}
const calls = join(root, 'calls.jsonl')
const usagewise = (...args) =>
  spawnSync(process.execPath, [program, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: bin + delimiter + process.env.PATH,
      Path: bin + delimiter + process.env.PATH,
      USAGEWISE_HOME: home,
      CALLS: calls,
      ANSWER: JSON.stringify({
        answer: 'The disk is full.',
        quotes: [
          { line: 41, quote: 'disk is full on db7' },
          { line: 12, quote: 'the moon fell down' }
        ]
      })
    }
  })
const log = join(root, 'big.log')
writeFileSync(log, Array.from({ length: 200 }, (_, i) => (i === 40 ? 'disk is full on db7' : `all fine at step ${i}`)).join('\n'))

test('a paid model reads only after the user said so, and its quotes are checked like any other', () => {
  const before = usagewise('ask', 'What failed?', '--file', log)
  assert.notEqual(before.status, 0)
  assert.match(before.stderr, /setup --cloud claude/)
  assert.ok(!existsSync(calls))

  assert.notEqual(usagewise('setup', '--cloud', 'other').status, 0)
  for (const [tool, model, company] of [
    ['claude', 'haiku', 'Anthropic'],
    ['codex', 'gpt-6-luna', 'OpenAI']
  ]) {
    writeFileSync(calls, '')
    assert.match(usagewise('setup', '--cloud', tool).stdout, new RegExp(company))
    const { stdout, status } = usagewise('ask', 'What failed?', '--file', log)
    assert.equal(status, 0)
    assert.match(stdout, /disk is full on db7/)
    assert.doesNotMatch(stdout, /moon/)
    const [{ args, text }] = readFileSync(calls, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    assert.ok(args.includes(model) && text.includes('disk is full'))
    assert.ok(tool === 'claude' ? args[args.indexOf('--tools') + 1] === '' : args.includes('read-only'))
  }

  usagewise('setup', '--cloud', 'off')
  assert.notEqual(usagewise('ask', 'What failed?', '--file', log).status, 0)
})

test('the Claude that reads loads no settings, hooks or connectors of yours', () => {
  writeFileSync(calls, '')
  usagewise('setup', '--cloud', 'claude')
  usagewise('ask', 'What failed?', '--file', log)
  const { args } = JSON.parse(readFileSync(calls, 'utf8').split('\n')[0])
  for (const flag of ['--setting-sources=', '--strict-mcp-config', '--no-session-persistence'])
    assert.ok(args.includes(flag), flag)
  usagewise('setup', '--cloud', 'off')
})
