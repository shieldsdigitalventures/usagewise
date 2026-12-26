// One question to a model with nothing of this computer loaded, and the marking of quiz answers.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { priceOf } from '../src/prices.mjs'

export const models = new Set() // the exact ones behind a name such as "sonnet"
export const number = (text) => parseInt(createHash('sha256').update(text).digest('hex').slice(0, 8), 16)

const answers = (item) => ({
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: { type: 'object', properties: item, required: Object.keys(item), additionalProperties: false }
    }
  },
  required: ['items'],
  additionalProperties: false
})

/** The same question to a model of Codex, which gets no tools, plugins or settings of this computer. */
function codex(name, system, prompt, item) {
  const dir = mkdtempSync(join(tmpdir(), 'ask-'))
  const [schema, last] = [join(dir, 'schema.json'), join(dir, 'answer.json')]
  writeFileSync(schema, JSON.stringify(answers(item)))
  const off = ['shell_tool', 'plugins', 'apps', 'hooks'].flatMap((one) => ['--disable', one])
  const flags = ['exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only', '--json', ...off]
  flags.push('-m', name, '-c', 'model_reasoning_effort=medium', '-c', 'project_doc_max_bytes=0', '-c', 'approval_policy="never"')
  return new Promise((resolve, reject) => {
    const child = spawn('codex', [...flags, '--output-schema', schema, '-o', last, '-'], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 600_000
    })
    let output = ''
    child.stdout.on('data', (part) => (output += part))
    child.on('close', () => {
      try {
        const { items } = JSON.parse(readFileSync(last, 'utf8'))
        const done = output.split('\n').filter((line) => line.includes('"turn.completed"'))
        const { input_tokens: all, cached_input_tokens: cached, output_tokens: written } = JSON.parse(done.at(-1)).usage
        const price = priceOf(name)
        models.add(name)
        resolve({ items, cost: ((all - cached) * price.fresh + cached * price.read + written * price.written) / 1e6 })
      } catch {
        reject(new Error(`No usable answer: ${output.slice(-300)}`))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
    child.stdin.end(`${system}\nUse no tools.\n\n${prompt}`)
  })
}

export function model(name, system, prompt, item, cwd) {
  if (name.startsWith('gpt-')) {
    return codex(name, system, prompt, item)
  }
  return new Promise((resolve, reject) => {
    const flags = ['-p', '--model', name, '--setting-sources', '', '--strict-mcp-config', '--tools', '']
    flags.push('--no-session-persistence', '--output-format', 'json')
    flags.push('--system-prompt', system, '--json-schema', JSON.stringify(answers(item)))
    const child = spawn('claude', flags, { cwd, stdio: ['pipe', 'pipe', 'inherit'] })
    let output = ''
    child.stdout.on('data', (part) => (output += part))
    child.on('close', () => {
      try {
        const { structured_output: found, total_cost_usd: cost, modelUsage } = JSON.parse(output)
        Object.keys(modelUsage ?? {}).forEach((one) => models.add(one))
        resolve({ items: found.items, cost })
      } catch {
        reject(new Error(`No usable answer: ${output.slice(0, 300)}`))
      }
    })
    child.stdin.end(prompt)
  })
}

const MARK = `You mark a quiz. For each entry you get the question, the right answer, the user's words it comes from, and an answer to mark. "right" is true when the answer means the same as the right answer in every part that matters. A partly right, vague or missing answer is false.`
// Added after the run: GPT-6.2 Sol called "All 19 remaining issues" wrong where the answer was "All of them".
const MORE =
  ' An answer that says the same with more detail, in other words or spelled another way is right, as long as nothing in it goes against the right answer.'

/** Marks the entries ({ arm, i, answer }) of one chat, in a mixed order and without saying which arm they are from. */
export async function mark(name, id, questions, entries, cwd, { tries = 2, kind = false } = {}) {
  const seed = (one) => number(id + one.arm + one.i)
  const mixed = entries.toSorted((a, b) => seed(a) - seed(b))
  const text = mixed
    .map(({ i, answer }, n) => {
      const { question, answer: right, quote } = questions[i]
      return `Entry ${n + 1}\nQuestion: ${question}\nRight answer: ${right}\nThe user's words: ${quote}\nAnswer to mark: ${answer}`
    })
    .join('\n\n')
  const { items, cost } = await model(
    name,
    kind ? MARK + MORE : MARK,
    text,
    { n: { type: 'number' }, right: { type: 'boolean' } },
    cwd
  )
  const marks = mixed.map((_, n) => items.find((one) => one.n === n + 1)?.right)
  if (marks.every((one) => typeof one === 'boolean')) {
    return { cost, entries: entries.map((one) => ({ ...one, right: marks[mixed.indexOf(one)] })) }
  }
  if (tries > 1) {
    const again = await mark(name, id, questions, entries, cwd, { tries: tries - 1, kind })
    return { ...again, cost: again.cost + cost }
  }
  throw new Error(`${id}: answers left without a mark`)
}
