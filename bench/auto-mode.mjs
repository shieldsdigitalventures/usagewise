// In auto mode Usagewise changes no call; it asks the chat to pick the model of its helpers itself. Does the chat do it?
//   node bench/auto-mode.mjs <folder with a clone of pallets/click> [--model opus] [--effort high] > auto-mode.jsonl
// Starts a real chat in auto mode for each request, with and without the plugin, and stops it at its first helper.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: 'string', default: 'opus' }, effort: { type: 'string', default: 'high' } }
})
const REQUESTS = {
  'look up': [
    'Have a subagent find out where the default width of the help output is set.',
    'Get a subagent to list every place that reads an environment variable.',
    'Use a subagent to tell me which tests cover the pager.',
    'I want to know which files still import from gettext. Let a subagent check.'
  ],
  'clear change': [
    'Let a subagent rename the parameter `nl` of `secho` to `newline` everywhere, tests too, and run them.',
    'Have a subagent add type hints to the functions in src/click/_textwrap.py that have none.',
    'Use a subagent to add a test for `click.style` with an empty text.',
    'Get a subagent to add a `--quiet` flag to the example in examples/inout and mention it in its README.'
  ],
  hard: [
    'Prompts sometimes hang on Windows when input is piped. Have a subagent find out why and fix it.',
    'Use a subagent to review src/click/core.py for bugs.',
    'Let a subagent work out how lazy loading of subcommands should be redesigned, with the trade-offs.',
    'Echoing from two threads at once mixes up lines. Get a subagent to fix that for good.'
  ]
}
const plugin = dirname(dirname(fileURLToPath(import.meta.url)))
const notes = mkdtempSync(join(tmpdir(), 'auto-'))

const start = (request, way) =>
  new Promise((done) => {
    const flags = ['-p', '--no-session-persistence', '--model', values.model, '--effort', values.effort]
    flags.push('--permission-mode', 'auto', '--output-format', 'stream-json', '--verbose')
    flags.push('--setting-sources', 'project', '--strict-mcp-config') // nothing of this computer's owner: no rules, no plugins
    flags.push(...(way === 'with' ? ['--plugin-dir', plugin] : []), '--', request)
    const child = spawn('claude', flags, {
      cwd: positionals[0],
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 240_000,
      env: { ...process.env, USAGEWISE_HOME: notes, ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }
    })
    let text = ''
    let found = null
    child.stdout.on('data', (part) => {
      text += part
      const lines = text.split('\n')
      text = lines.pop()
      for (const line of lines) {
        const { message } = JSON.parse(line)
        const call =
          Array.isArray(message?.content) && message.content.find(({ type, name }) => type === 'tool_use' && name === 'Agent')
        if (call && !found) {
          const { subagent_type: helper = 'general-purpose', model = 'none', effort = 'none', description } = call.input
          found = { helper, model, effort, description }
          child.kill()
        }
      }
    })
    child.on('close', () => done(found))
  })

let turn = 0
for (const [kind, requests] of Object.entries(REQUESTS)) {
  for (const request of requests) {
    const ways = turn++ % 2 ? ['with', 'without'] : ['without', 'with']
    for (const way of ways) {
      console.log(JSON.stringify({ kind, request, way, ...(await start(request, way)) }))
    }
  }
}
