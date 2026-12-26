// Has today's Claude Code shorten chats that other people shared, so that quiz.mjs and obey.mjs can test what is left of them.
//   node bench/shorten.mjs --chats <chats.json> --out <folder> [--model sonnet] [--auto]    # chats.json: a list of names
// Rows are missing from the shared logs, and Claude Code reads a chat backwards from row to row: at a gap it would stop, and shorten
// only the end. So each gap is closed first, and a chat counts only when Claude Code then really read nearly all of it.
// Each chat is cut before its own first shortening, opened in an empty folder without tools, and shortened with /compact.
// With --auto it is over its limit instead and shortens itself when the next message comes, as in daily use.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { typed } from './real-chats.mjs'

const FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
const { values } = parseArgs({
  options: {
    chats: { type: 'string' },
    out: { type: 'string' },
    model: { type: 'string', default: 'sonnet' },
    auto: { type: 'boolean' }
  }
})
const out = resolve(values.out)
mkdirSync(out, { recursive: true })
const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'shorten-')))
const saved = join(homedir(), '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')) // where Claude Code looks for the chats of a folder
const tokens = ({ input_tokens: a = 0, cache_read_input_tokens: b = 0, cache_creation_input_tokens: c = 0 } = {}) => a + b + c
const isBoundary = (row) => row.subtype === 'compact_boundary'

async function download(id) {
  for (let n = 0; n < 20; n += 1) {
    const reply = await fetch(`${FROM}${id}.jsonl`).catch(() => null)
    if (reply?.ok) {
      return reply.text()
    }
    await new Promise((wait) => setTimeout(wait, 1_000 * (Number(reply?.headers.get('retry-after')) || 20)))
  }
  throw new Error('could not be downloaded')
}

const rowsOf = (text) =>
  text.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)]
    } catch {
      return [] // half a line
    }
  })

async function shorten(id) {
  const all = rowsOf(await download(id))
  const end = all.findIndex(isBoundary)
  const session = randomUUID()
  const known = new Set()
  let last = null
  const linked = (end < 0 ? all : all.slice(0, end)).map((row) => {
    const own = { ...row, ...(row.sessionId && { sessionId: session }), ...(row.cwd && { cwd }) }
    if (row.uuid && !row.isSidechain) {
      own.parentUuid = known.has(row.parentUuid) ? row.parentUuid : last
      known.add(row.uuid)
      last = row.uuid
    }
    return own
  })
  // What the person took back lies beside the path. Claude Code does not see it, so it must not be asked about either.
  const byId = new Map(linked.map((row) => [row.uuid, row]))
  const path = new Set()
  for (let row = byId.get(last); row && !path.has(row.uuid); row = byId.get(row.parentUuid)) {
    path.add(row.uuid)
  }
  const before = linked.filter((row) => path.has(row.uuid) || row.isSidechain || !typed(row))
  const size = Math.max(0, ...before.filter(({ isSidechain }) => !isSidechain).map(({ message }) => tokens(message?.usage)))
  mkdirSync(saved, { recursive: true })
  writeFileSync(join(saved, `${session}.jsonl`), before.map((row) => `${JSON.stringify(row)}\n`).join(''))
  const flags = ['-p', '--resume', session, '--model', values.model, '--setting-sources', 'project', '--strict-mcp-config']
  flags.push('--tools', '', '--output-format', 'json', values.auto ? 'Answer only: ok' : '/compact')
  const { stdout } = spawnSync('claude', flags, {
    ...{ cwd, encoding: 'utf8', timeout: 600_000, maxBuffer: 1e9 },
    env: { ...process.env, ...(values.auto && { CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(Math.round(size * 0.8)) }) }
  })
  const file = readdirSync(saved).find((name) => {
    return name.endsWith('.jsonl') && rowsOf(readFileSync(join(saved, name), 'utf8')).some(isBoundary)
  })
  if (!file) {
    const { result, total_cost_usd: spent } = JSON.parse(stdout || '{}')
    // Refused before it began, for example at the limit of the plan: that says nothing about this chat or the next ones.
    throw Object.assign(new Error(`was not shortened: ${result}`), { stop: !spent })
  }
  const { total_cost_usd: cost, modelUsage } = JSON.parse(stdout)
  const read = Object.values(modelUsage).reduce(
    (sum, one) => sum + one.inputTokens + one.cacheReadInputTokens + one.cacheCreationInputTokens,
    0
  )
  const after = rowsOf(readFileSync(join(saved, file), 'utf8'))
  const boundary = after.find(isBoundary)
  const reply = { type: 'assistant', uuid: randomUUID(), message: { role: 'assistant', content: '' } } // the tests look for a chat that went on
  writeFileSync(join(out, `${id}.jsonl`), [...after, reply].map((row) => `${JSON.stringify(row)}\n`).join(''))
  return { id, size, read, beside: linked.length - before.length, version: boundary.version, cost }
}

try {
  for (const id of JSON.parse(readFileSync(values.chats, 'utf8'))) {
    if (existsSync(join(out, `${id}.jsonl`))) {
      continue
    }
    try {
      console.log(JSON.stringify({ ...(await shorten(id)), model: values.model }))
    } catch (error) {
      if (error.stop) {
        throw error
      }
      console.log(JSON.stringify({ id, failed: error.message }))
    }
    rmSync(saved, { recursive: true, force: true })
  }
} finally {
  rmSync(saved, { recursive: true, force: true })
  rmSync(cwd, { recursive: true, force: true })
}
