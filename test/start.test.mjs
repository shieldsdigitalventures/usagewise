import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { start } from '../src/start.mjs'

const folder = mkdtempSync(join(tmpdir(), 'start with space-'))
const put = (name, text) => {
  mkdirSync(join(folder, name, '..'), { recursive: true })
  writeFileSync(join(folder, name), text)
}
const windows = { windows: true, env: { Path: `C:\\nowhere;${folder}`, ComSpec: process.env.ComSpec } }

test('on Windows, a tool from npm is started directly, not through its .cmd file', () => {
  put('codex', '#!/bin/sh')
  put('codex.cmd', '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\x\\codex.js" %*\r\n')
  put('claude.cmd', '@ECHO off\r\n"%dp0%\\node_modules\\x\\claude.exe"   %*\r\n')
  const job = 'Say "hi" & 100% <done>\nand stop'
  assert.deepEqual(start('codex', ['exec', job], windows), [
    process.execPath,
    [join(folder, 'node_modules/x/codex.js'), 'exec', job],
    {}
  ])
  assert.deepEqual(start('claude', [job], windows), [join(folder, 'node_modules/x/claude.exe'), [job], {}])
  put('claude.exe', '')
  assert.equal(start('claude', [], windows)[0], join(folder, 'claude.exe'))
  assert.notEqual(start('missing', ['a'], windows)[0], 'missing') // Windows would look for that in the current folder
  assert.deepEqual(start('codex', ['a'], { windows: false }), ['codex', ['a'], {}])
})

test('on Windows, a .cmd file that does more than start Node goes through cmd.exe', () => {
  const file = (name, ...lines) => put(`${name}.cmd`, `@ECHO off\r\n${lines.join('\r\n')}\r\n`)
  file('python', 'python "%~dp0\\lint.py" %*')
  file('java', 'java -jar "%~dp0\\app.jar" %*')
  file('shell', 'SET "_prog=bash"', '"%_prog%"  "%dp0%\\node_modules\\x\\run.sh" %*')
  file('setting', 'set CODEX_HOME=C:\\x', '"%dp0%\\codex.exe"   %*')
  file('flag', '"%_prog%" --some-flag "%dp0%\\node_modules\\x\\cli.js" %*')
  for (const name of ['python', 'java', 'shell', 'setting', 'flag']) {
    assert.match(start(name, ['a'], windows)[0], /cmd\.exe$/i, name)
  }
  file('pnpm', '@IF NOT DEFINED NODE_PATH (', '  @SET "NODE_PATH=C:\\x"', ')', '  node  "%~dp0\\..\\x\\cli.mjs" %*')
  assert.deepEqual(start('pnpm', ['a'], windows), [process.execPath, [join(folder, '../x/cli.mjs'), 'a'], {}])
})

test('a .cmd file that points to nothing gets its arguments unchanged', { skip: process.platform !== 'win32' }, () => {
  put('show.js', 'console.log(JSON.stringify(process.argv.slice(2)))')
  put('show.cmd', `@"${process.execPath}" "${join(folder, 'show.js')}" %*\r\n`)
  const hard = ['a b', 'say "hi"', '100%', '%PATH%', 'x & echo no', 'tail\\', '^caret', '<in>', '!wow!', '(a)|b', '']
  const [file, args, options] = start(join(folder, 'show.cmd'), hard, { windows: true })
  assert.deepEqual(JSON.parse(spawnSync(file, args, { ...options, encoding: 'utf8' }).stdout), hard)
})
