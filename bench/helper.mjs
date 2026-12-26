// How much text does a helper start with? Asks Claude Code to start each kind once and reads the first count it reports.
//   node bench/helper.mjs > bench/results/helper.jsonl
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const plugin = fileURLToPath(new URL('..', import.meta.url))
const flags = [
  '--no-session-persistence',
  '--model',
  'sonnet',
  '--output-format',
  'stream-json',
  '--verbose',
  '--allowedTools',
  'Agent'
]

async function start(agent) {
  const ask = `Start one agent with subagent_type "${agent}" and the prompt: Reply with the word OK and nothing else. Do nothing else yourself.`
  const child = spawn('claude', ['-p', '--plugin-dir', plugin, ...flags, '--', ask], {
    cwd: mkdtempSync(join(tmpdir(), 'helper-')),
    stdio: ['ignore', 'pipe', 'inherit'],
    timeout: 120_000
  })
  let out = ''
  for await (const part of child.stdout.setEncoding('utf8')) {
    out += part
  }
  const rows = out
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const { model, usage } = rows.find(({ type, parent_tool_use_id: parent }) => type === 'assistant' && parent).message
  const tokens = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
  console.log(JSON.stringify({ agent, model, start: tokens }))
}

for (const agent of ['general-purpose', 'usagewise:tools-helper', 'usagewise:helper']) {
  await start(agent)
}
