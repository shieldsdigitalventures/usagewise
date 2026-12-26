// Goes through every Claude Code chat of the public collection: what the person typed, and how large the chat became.
//   node bench/public-scan.mjs <folder> > scan.jsonl    # numbers only; what was typed goes to <folder>/typed.jsonl, for scale.mjs
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { chat, typed } from './real-chats.mjs'

const FROM = 'https://huggingface.co/datasets/cfahlgren1/SWE-chat/resolve/main/traces/'
const folder = process.argv[2]
mkdirSync(folder, { recursive: true })

async function download(id) {
  for (let n = 1; n < 30; n += 1) {
    const reply = await fetch(`${FROM}${id}.jsonl`, { signal: AbortSignal.timeout(120_000) }).catch(() => null)
    if (reply?.ok) {
      return reply.text()
    }
    if (reply?.status === 404) {
      return null
    }
    await new Promise((wait) => setTimeout(wait, 1_000 * (Number(reply?.headers.get('retry-after')) || 20)))
  }
  return null
}

const list = gunzipSync(await readFile(new URL('results/public-usage.jsonl.gz', import.meta.url))).toString()
const queue = list
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
  .filter(({ tool }) => tool !== 'codex')

async function lane(_, n) {
  const path = join(folder, `lane-${n}.jsonl`)
  for (let one = queue.shift(); one; one = queue.shift()) {
    const text = await download(one.id)
    if (!text) {
      console.log(JSON.stringify({ id: one.id, person: one.person, missing: true }))
      continue
    }
    writeFileSync(path, text)
    const said = []
    let size = 0 // tokens in the chat at its largest, before its first shortening
    let shortenings = 0
    let before = null // messages and characters typed before the first shortening
    try {
      for await (const row of chat(path)) {
        const mine = typed(row)
        const {
          input_tokens: fresh = 0,
          cache_read_input_tokens: again = 0,
          cache_creation_input_tokens: saved = 0
        } = row.message?.usage ?? {}
        if (row.subtype === 'compact_boundary') {
          shortenings += 1
          before ??= { messages: said.length, typed: said.join('').length }
        } else if (mine && !mine.text.startsWith('/')) {
          said.push(mine.text)
        }
        size = before ? size : Math.max(size, fresh + again + saved)
      }
    } catch (error) {
      console.log(JSON.stringify({ id: one.id, person: one.person, error: error.message }))
      continue
    }
    before ??= { messages: said.length, typed: said.join('').length }
    console.log(JSON.stringify({ id: one.id, person: one.person, ...before, size, shortenings, all: said.length }))
    appendFileSync(join(folder, 'typed.jsonl'), `${JSON.stringify({ l: 'coding', m: said })}\n`)
  }
  rmSync(path, { force: true })
}
await Promise.all(Array.from({ length: 8 }, lane))
