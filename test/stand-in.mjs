// A model server that needs no model: it knows the answers to our own tests, and each model gets some share of them right.
import http from 'node:http'
import { ASK_EVAL_CASES, ASK_EVAL_DOCUMENT_CASES, BATCH_EVAL_ITEMS } from '../src/local/eval-cases.mjs'

/**
 * `models`: name to { size, right, reads, wait, thinks, onCard }. `right` is the share it gets right, `reads` how many characters
 * it reads. One that `thinks` needs 1,000 tokens before it answers. `onCard` is the part of it that fits in graphics memory.
 */
export async function standIn(models, other = () => 'I do not know.') {
  const count = {}
  const reply = ({ model, messages }) => {
    const { right = 1, reads = 100_000 } = models[model]
    const [instruction, text] = [messages[0].content, messages.at(-1).content]
    const luck = () => (count[model] = ((count[model] ?? 0) + 0.618034) % 1) < right // evenly spread, and the same every time
    if (text === 'ready?') {
      return 'ok'
    }
    if (text.startsWith('first code')) {
      return text.length <= reads + 200 ? 'KX41 ZM09' : 'ZM09'
    }
    const tags = [...text.matchAll(/^### (\w{4})$/gm)].map(([, tag]) => tag)
    if (tags.length > 0) {
      const items = tags.map((tag) => BATCH_EVAL_ITEMS.find((item) => item[0] === tag))
      return items.map(([tag, , kind, reason]) => `${tag} ${luck() ? kind : 'other'} ${reason}`).join('\n')
    }
    const asked = [...ASK_EVAL_CASES, ...ASK_EVAL_DOCUMENT_CASES].find(({ question }) => instruction.includes(question))
    if (asked) {
      const lines = text.split('\n').map((line) => /^(\d+): (.*)$/.exec(line) ?? [])
      const quotes = asked.keys.filter(luck).flatMap((key) => {
        const [, line, quote] = lines.find(([, , quote]) => quote?.includes(key)) ?? []
        return line ? [{ line: Number(line), quote }] : []
      })
      return JSON.stringify({ quotes })
    }
    return other(messages)
  }
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      if (req.method === 'GET') {
        const names = Object.keys(models)
        const tags = names.map((name) => ({ name, details: { parameter_size: models[name].size } }))
        const loaded = names.map((name) => ({ name, size: 100, size_vram: 100 * (models[name].onCard ?? 1) }))
        const lists = { '/api/tags': { models: tags }, '/api/ps': { models: loaded } }
        return res.end(JSON.stringify(lists[req.url] ?? { data: names.map((id) => ({ id })) }))
      }
      const asked = JSON.parse(body)
      const { thinks } = models[asked.model]
      const cut = thinks && asked.max_tokens < 1_000
      const message = { content: cut ? '' : reply(asked), ...(thinks && { reasoning: 'Let me see.' }) }
      const send = () => res.end(JSON.stringify({ choices: [{ message, finish_reason: cut ? 'length' : 'stop' }] }))
      setTimeout(send, models[asked.model].wait ?? 0)
    })
  })
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
  return { baseUrl: `http://127.0.0.1:${server.address().port}/v1`, close: () => server.close() }
}
