// Holds a chat with Claude Code or Codex from a script, for the tests that need long ones.
import { spawn } from 'node:child_process'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { priceOf } from '../src/prices.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * Opens a chat with `say(text)` and `shrink()`, each done when the tool is.
 * `used` gets what it costs at API prices (`dollars`) and how often it was shortened (`shrinks`).
 */
export const openChat = (tool, options) => (tool === 'codex' ? codexChat(options) : claudeChat(options))

function claudeChat({ dir, env, used, plugin, model, request = '', tools = 'Read,Grep,Glob,Bash(cat:*),Bash(grep:*)' }) {
  const price = priceOf(model ?? 'sonnet')
  const child = spawn(
    'claude',
    [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--model',
      model ?? 'sonnet',
      '--setting-sources',
      'project',
      '--strict-mcp-config',
      '--allowedTools',
      tools,
      ...(plugin ? ['--plugin-dir', root] : [])
    ],
    { cwd: dir, env, stdio: ['pipe', 'pipe', 'inherit'] }
  )
  let done
  createInterface({ input: child.stdout }).on('line', (line) => {
    const row = JSON.parse(line)
    if (row.subtype === 'compact_boundary') {
      used.shrinks += 1
    }
    if (row.type === 'result') {
      const u = row.usage ?? {}
      const saved = u.cache_creation_input_tokens ?? 0
      const short = u.cache_creation?.ephemeral_5m_input_tokens ?? saved
      const fresh = (u.input_tokens ?? 0) + short * 1.25 + (saved - short) * 2
      used.dollars +=
        (fresh * price.fresh + (u.cache_read_input_tokens ?? 0) * price.read + (u.output_tokens ?? 0) * price.written) / 1e6
      if (row.is_error) {
        throw new Error(`Claude Code stopped: ${row.result ?? row.subtype}`) // a limit is not an answer
      }
      done(row.result ?? '')
    }
  })
  const say = (text) =>
    new Promise((resolve) => {
      done = resolve
      child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`)
    })
  return { say, shrink: () => say(`/compact ${request}`.trim()), end: () => child.stdin.end() }
}

async function codexChat({ dir, env, used, plugin, model, flags: extra = [] }, trust = []) {
  const events = {
    UserPromptSubmit: 'user_prompt_submit',
    PreCompact: 'pre_compact',
    PostCompact: 'post_compact',
    SessionStart: 'session_start'
  }
  const flags = ['--disable', 'plugins', '--disable', 'multi_agent', ...extra, ...trust]
  if (plugin) {
    for (const event of Object.keys(events)) {
      flags.push('-c', `hooks.${event}=[{hooks=[{type="command",command="node '${root}/src/hook.mjs'",timeout=10}]}]`)
    }
  }
  const child = spawn('codex', [...flags, 'app-server'], { cwd: dir, env, stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  let price
  let id = 0
  let done
  let text = ''
  createInterface({ input: child.stdout }).on('line', (line) => {
    const { id: reply, result, error, method, params } = JSON.parse(line)
    if (reply !== undefined && waiting.has(reply)) {
      if (error) throw new Error(JSON.stringify(error))
      waiting.get(reply)(result)
    } else if (method === 'item/completed' && params.item.type === 'agentMessage') {
      text = params.item.text
    } else if (method === 'item/completed' && params.item.type === 'contextCompaction') {
      used.shrinks += 1
    } else if (method === 'thread/tokenUsage/updated') {
      const u = params.tokenUsage.last
      const fresh = u.inputTokens - u.cachedInputTokens
      used.dollars += (fresh * price.fresh + u.cachedInputTokens * price.read + u.outputTokens * price.written) / 1e6
    } else if (method === 'turn/completed') {
      if (params.turn.status !== 'completed') {
        throw new Error(`Codex stopped: ${JSON.stringify(params.turn.error ?? params.turn.status)}`)
      }
      done?.(text)
    }
  })
  const call = (method, params) =>
    new Promise((resolve) => {
      waiting.set((id += 1), resolve)
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  await call('initialize', { clientInfo: { name: 'forget-test', version: '1' }, capabilities: {} })
  if (plugin && trust.length === 0) {
    // Codex runs a hook only once its user has approved it. This approves ours for this run alone.
    const { data } = await call('hooks/list', { cwds: [dir] })
    child.kill()
    const ours = data.flatMap(({ hooks }) => hooks).filter(({ command }) => command.includes(root))
    const approved = ours.map(({ key, currentHash }) => `"${key}"={enabled=true,trusted_hash="${currentHash}"}`)
    return codexChat({ dir, env, used, plugin, model, flags: extra }, ['-c', `hooks.state={${approved}}`])
  }
  const { thread, model: own } = await call('thread/start', {
    cwd: dir,
    sandbox: 'read-only',
    approvalPolicy: 'never',
    ...(model ? { model } : {})
  })
  price = priceOf(own)
  const turn = (method, params) =>
    new Promise((resolve) => {
      done = resolve
      text = ''
      call(method, params)
    })
  return {
    say: (input) =>
      turn('turn/start', { threadId: thread.id, effort: 'low', input: [{ type: 'text', text: input, text_elements: [] }] }),
    shrink: () => turn('thread/compact/start', { threadId: thread.id }),
    end: () => child.kill()
  }
}
