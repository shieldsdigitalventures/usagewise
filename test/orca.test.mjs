import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))

test('the Orca plugin has the version of the package, and its files are there', () => {
  const orca = json('../orca-plugin.json')
  assert.equal(orca.version, json('../package.json').version)
  for (const path of [orca.main, ...orca.contributes.panels.map(({ entry }) => entry)]) {
    assert.ok(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  }
})

test('the worker answers the panel from the logs, and two questions at once share one read', async () => {
  const root = mkdtempSync(join(tmpdir(), 'usagewise-orca-'))
  const before = { ...process.env }
  Object.assign(process.env, {
    CLAUDE_CONFIG_DIR: join(root, 'claude'),
    CODEX_HOME: join(root, 'codex'),
    USAGEWISE_HOME: join(root, 'notes')
  })
  try {
    mkdirSync(join(root, 'claude', 'projects', 'one'), { recursive: true })
    writeFileSync(join(root, 'claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'usagewise@usagewise': true } }))
    const usage = { input_tokens: 10, cache_creation_input_tokens: 20_000, cache_read_input_tokens: 0, output_tokens: 50 }
    const message = { id: 'm1', role: 'assistant', model: 'claude-opus-5-6', content: [], usage }
    const row = { type: 'assistant', timestamp: new Date().toISOString(), cwd: root, requestId: 'r1', message }
    writeFileSync(
      join(root, 'claude', 'projects', 'one', '11111111-1111-4111-8111-111111111111.jsonl'),
      `${JSON.stringify(row)}\n`
    )
    const { default: activate } = await import('../orca/worker.mjs')
    let answer
    activate({ panels: { handle: (name, handler) => name === 'usage' && (answer = handler) } })
    const first = answer()
    assert.equal(first, answer())
    const [claude, codex] = (await first).tools
    assert.deepEqual([claude.name, claude.on, codex.name, codex.on, codex.facts], ['Claude Code', true, 'Codex', false, null])
    assert.ok(Math.abs(claude.facts.parts.reduce((all, { used }) => all + used, 0) - 1) < 1e-9)
    assert.notEqual(answer(), first) // a later question reads again
  } finally {
    for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'USAGEWISE_HOME']) {
      before[name] === undefined ? delete process.env[name] : (process.env[name] = before[name])
    }
  }
})
