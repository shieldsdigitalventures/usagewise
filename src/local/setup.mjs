// Finds model servers, and scores each model on made-up material before it may do a job. Ported from Orca (MIT, see LICENSE).
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { bar, bold, busy, dim, roomy, table, wrap } from '../look.mjs'
import { home } from '../notes.mjs'
import { codexConfig } from '../plugins.mjs'
import { start } from '../start.mjs'
import { batchAnswer } from './batch.mjs'
import { CLOUD } from './cloud.mjs'
import {
  ASK_EVAL_CASES,
  ASK_EVAL_DOCUMENT,
  ASK_EVAL_DOCUMENT_CASES,
  BATCH_EVAL_ITEMS,
  BATCH_EVAL_PROMPT,
  DIGEST_EVAL_FIXTURES
} from './eval-cases.mjs'
import { askSource } from './quotes.mjs'
import { numberLines } from './reduce.mjs'
import { terminalSafeLine } from './safe.mjs'
import { endpoint, howItRuns, isLocalAddress, listModels, modelWorker } from './server.mjs'

const PORTS = [11434, 1234, 8080, 8000] // Ollama, LM Studio, llama.cpp, vLLM
const MAX_SCORED = 6 // on each server
const MAX_MINUTES = 30 // for each model. One that thinks first needs most of it, and can be the best one
const MIN_QUOTES = 0.7
const MIN_LABELS = 0.7
const TIE = 0.1 // one missed line is about 5%, so within this the faster model wins
const QUICK_SECONDS = 15 // a question. A chat waits for the answer, so a slower model is only used when no good one is this quick
const NOT_CHAT = /embed|rerank|whisper|tts/i
const pct = (value) => `${Math.round(value * 100)}%`

const savedFile = () => join(home(), 'local-model.json')

function savedSetup() {
  try {
    return JSON.parse(readFileSync(savedFile(), 'utf8'))
  } catch {
    return {}
  }
}

function save({ workers = [], cloud }) {
  if (workers.length === 0 && !cloud) {
    rmSync(savedFile(), { force: true })
    return
  }
  mkdirSync(home(), { recursive: true, mode: 0o700 })
  writeFileSync(savedFile(), `${JSON.stringify({ workers, cloud }, null, 2)}\n`, { mode: 0o600 })
}

/** Lets a paid model read when no local one answers. Never on by itself, because the text leaves this computer then. */
export function setupCloud(tool) {
  if (tool === 'off') {
    save({ ...savedSetup(), cloud: undefined })
    return 'Only a local model reads for you now.'
  }
  if (!Object.hasOwn(CLOUD, tool)) {
    throw new Error('--cloud is claude, codex or off.')
  }
  // With an address of their own, both send the text there and not to the company we would name.
  const other =
    tool === 'claude'
      ? process.env.ANTHROPIC_BASE_URL
      : (process.env.OPENAI_BASE_URL ??
        (existsSync(codexConfig()) && /^\s*openai_base_url\s*=\s*["']([^"']+)/m.exec(readFileSync(codexConfig(), 'utf8'))?.[1]))
  save({ ...savedSetup(), cloud: tool })
  const { model, company } = CLOUD[tool]
  return [
    wrap(
      `${bold('Ready.')} When no local model answers, ${model} reads for ask, batch and digest. That uses a little of your ${tool === 'claude' ? 'Claude' : 'Codex'} limits, and the text goes to ${other ? terminalSafeLine(other) : company}, as it would in a chat.`
    ),
    '  usagewise ask "what failed?" --file big.log',
    dim('To turn it off: usagewise setup --cloud off')
  ].join('\n')
}

export function savedWorkers() {
  try {
    return savedSetup().workers.filter(({ baseUrl, model }) => endpoint(baseUrl, 'models') && typeof model === 'string')
  } catch {
    return []
  }
}

/** The first saved model for the job that is up right now, so a sleeping computer costs seconds. `careful`: the most accurate one. */
export async function answeringWorker(job, careful = false) {
  let up = false
  for (const { baseUrl, batch, careful: best, ...quick } of savedWorkers()) {
    const picks = [careful && best?.[job], job === 'batch' ? batch : quick].filter(Boolean)
    const models = await listModels(baseUrl).catch(() => [])
    up ||= models.some(({ model }) => model === quick.model)
    const pick = picks.find(({ model }) => models.some((listed) => listed.model === model))
    if (pick) {
      return { baseUrl, ...pick }
    }
  }
  if (up && job === 'batch') {
    // Not to the cloud either: `setup --cloud` promised that only when no local model answers.
    throw new Error('Your local model reads for ask and digest, but none passed the labelling test, so batch does not use it.')
  }
  const { cloud } = savedSetup()
  if (Object.hasOwn(CLOUD, cloud ?? '')) {
    return { cloud, model: CLOUD[cloud].model, readChars: 60_000 }
  }
  throw new Error(
    'No local model is answering. Run: usagewise find, then usagewise setup. Without one: usagewise setup --cloud claude (or codex)'
  )
}

async function servers(baseUrls, timeoutMs) {
  const found = await Promise.all(
    [...new Set(baseUrls)].map(async (baseUrl) => ({ baseUrl, models: await listModels(baseUrl, timeoutMs).catch(() => []) }))
  )
  return found.filter(({ models }) => models.length > 0)
}

/** Private addresses this computer has already talked to, without its own container bridges. */
export const neighbours = (output) => [
  ...new Set(
    output
      .split('\n')
      .filter((line) => !/FAILED|INCOMPLETE|\bdev (?:docker|br-|veth|virbr)/i.test(line))
      .flatMap((line) => line.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/)?.[0] ?? [])
      .filter((address) => isLocalAddress(address) && !/^127\.|\.(?:0|255)$/.test(address))
  )
]

/** Only asks each address for its list of models. Text goes to a server after `setup --url` names it. */
export async function find() {
  const [file, args] =
    process.platform === 'linux' ? ['ip', ['-4', 'neigh']] : ['arp', [process.platform === 'win32' ? '-a' : '-an']] // -n: without waiting for names
  const [path, list] = start(file, args)
  const { stdout } = await promisify(execFile)(path, list, { timeout: 5_000, windowsHide: true }).catch(() => ({ stdout: '' }))
  const hosts = ['127.0.0.1', ...neighbours(stdout).slice(0, 64)]
  busy(`Asking ${hosts.length} addresses`)
  const found = await servers(
    hosts.flatMap((host) => PORTS.map((port) => `http://${host}:${port}/v1`)),
    2_500
  )
  const others = hosts.length - 1
  const looked = `Asked this computer${others ? ` and ${others} other${others === 1 ? '' : 's'} on your network` : ''}, on ports ${PORTS.join(', ')}.`
  if (found.length === 0) {
    return [
      bold('No model server answered'),
      wrap(looked),
      '',
      wrap('If Ollama or LM Studio runs on another computer, it has to accept your network first. Then name it yourself:'),
      '  usagewise setup --url http://<its address>:11434/v1',
      '',
      wrap('No local model at all? Then the cheapest model of Claude or Codex can read for you:'),
      '  usagewise setup --cloud claude'
    ].join('\n')
  }
  return [
    bold(`${found.length} model server${found.length === 1 ? '' : 's'} answered`),
    wrap(looked),
    '',
    ...found.flatMap(({ baseUrl, models }) => {
      const tested = rank(models).slice(0, MAX_SCORED)
      return [
        bold(terminalSafeLine(baseUrl)),
        ...table(
          [...tested, ...models.filter((one) => !tested.includes(one))].map((one) => [
            terminalSafeLine(one.model),
            terminalSafeLine(one.parameterSize ?? ''),
            dim(
              tested.includes(one)
                ? ''
                : NOT_CHAT.test(one.model)
                  ? 'cannot chat'
                  : `not tested, setup takes the best ${MAX_SCORED}`
            )
          ]),
          [1]
        ),
        ''
      ]
    }),
    'To test the models of a server you trust with your files:',
    ...found.map(({ baseUrl }) => `  usagewise setup --url ${terminalSafeLine(baseUrl)}`)
  ].join('\n')
}

/** Largest first up to 40 billion parameters; past that a home computer is too slow. */
export function rank(models) {
  const size = ({ model, parameterSize }) => {
    const match =
      /-a(\d+(?:\.\d+)?)b\b/i.exec(model) ?? /(\d+(?:\.\d+)?)b\b/i.exec(parameterSize ?? '') ?? /(\d+(?:\.\d+)?)b\b/i.exec(model)
    const billions = match ? Number(match[1]) : 0
    return billions > 40 ? -billions : billions
  }
  return models.filter(({ model }) => !NOT_CHAT.test(model)).toSorted((a, b) => size(b) - size(a))
}

/** The longest text the model reads from first line to last. Servers cut longer text without saying so. */
async function measureReadChars(worker) {
  for (const chars of [60_000, 24_000, 12_000, 6_000]) {
    const lines = ['first code KX41']
    for (let size = 0, n = 1; size < chars; n += 1) {
      lines.push(`12:${n % 60}:${(n * 7) % 60} 0x${(n * 2654435761).toString(16).slice(-8)} worker=${n % 17} retry ${n % 5}`)
      size += lines.at(-1).length + 1
    }
    const reply = await worker(
      [...lines, 'last code ZM09'].join('\n'),
      'The text has a first code and a last code. Reply with both codes and nothing else.'
    ).catch(() => '')
    if (reply.includes('KX41') && reply.includes('ZM09')) {
      return chars
    }
  }
  return null
}

/** Share of the needed lines the model quoted exactly, and seconds a question. */
async function scoreQuotes(worker) {
  let kept = 0
  let wanted = 0
  const cases = [...ASK_EVAL_CASES, ...ASK_EVAL_DOCUMENT_CASES]
  const started = performance.now()
  for (const { name, question, keys } of cases) {
    const lines = numberLines(DIGEST_EVAL_FIXTURES.find((fixture) => fixture.name === name)?.text ?? ASK_EVAL_DOCUMENT)
    const source = lines.map(({ text }) => text)
    const { verified } = await askSource(lines, source, question, worker)
    wanted += keys.length
    kept += keys.filter((key) => verified.some(({ line, quote }) => source[line - 1].includes(key) || quote.includes(key))).length
  }
  return { quotes: kept / wanted, seconds: (performance.now() - started) / 1000 / cases.length }
}

/** Share of the labels the model got right, through the same checks as a real batch. */
async function scoreLabels(worker) {
  let right = 0
  for (let i = 0; i < BATCH_EVAL_ITEMS.length; i += 8) {
    const items = BATCH_EVAL_ITEMS.slice(i, i + 8)
    const source = items.map(([tag, text]) => `### ${tag}\n${text}`).join('\n\n')
    const { answer = '' } = await batchAnswer(worker, BATCH_EVAL_PROMPT, source, {
      line: /^[a-z]{4} (?:broken|ask|done|other) (?:yes|no)$/,
      onePer: /^### /
    })
    const lines = answer.split('\n').map((line) => line.trim())
    right += items.filter(([tag, , kind, reason]) => lines.includes(`${tag} ${kind} ${reason}`)).length
  }
  return right / BATCH_EVAL_ITEMS.length
}

/** The fastest of the models that are about as good as the best one, among those a chat can wait for. */
export function pick(all, score) {
  const quick = all.filter(({ seconds }) => seconds <= QUICK_SECONDS)
  const scored = quick.length ? quick : all
  const top = Math.max(...scored.map((one) => one[score]))
  return scored.filter((one) => one[score] >= top - TIE).toSorted((a, b) => a.seconds - b.seconds)[0]
}

/** The one with the best score, when it beats the quick one. That is worth waiting for when a missed line costs something. */
export function mostCareful(scored, score, quick) {
  const best = scored.toSorted((a, b) => b[score] - a[score] || a.seconds - b.seconds)[0]
  return best && best[score] > quick[score] ? best : undefined
}

/** Runs the tests of one model, and says on one line what it is doing and for how long. */
export async function score(baseUrl, model, place, limit = MAX_MINUTES * 60_000) {
  const began = Date.now()
  const late = () => Date.now() - began >= limit
  const inTime = (worker) => async (text, instruction) => {
    if (late()) {
      throw new Error('Out of time.')
    }
    return worker(text, instruction)
  }
  let doing = 'loading it'
  const show = () => busy(`${place}  ${terminalSafeLine(model)}: ${doing}, ${Math.round((Date.now() - began) / 1000)} s`)
  const clock = setInterval(show, 1_000)
  const now = (what) => {
    doing = what
    show()
  }
  show()
  try {
    const runs = await howItRuns(baseUrl, model) // first, so loading the model is not part of its time
    const { thinks } = runs
    const worker = inTime(modelWorker(baseUrl, model, { thinks }))
    now('how much it reads at once')
    const readChars = await measureReadChars(worker)
    if (!readChars) {
      return { model, ...runs, quotes: 0, labels: 0, ...(late() && { slow: true }) }
    }
    now('labelling short texts')
    const labels = await scoreLabels(inTime(modelWorker(baseUrl, model, { maxTokens: 4_000, timeoutMs: 180_000, thinks })))
    now('finding lines in long texts')
    const found = await scoreQuotes(worker)
    return late() ? { model, ...runs, quotes: 0, labels: 0, slow: true } : { model, ...runs, readChars, labels, ...found }
  } finally {
    clearInterval(clock)
    busy()
  }
}

const QUESTIONS = ASK_EVAL_CASES.length + ASK_EVAL_DOCUMENT_CASES.length

/** Where a server is, for a person. People share this screen, so it shows no address. */
const place = (baseUrl) => {
  const { hostname, port } = new URL(baseUrl)
  return /^(?:localhost|127\.[\d.]+|\[::1\])$/.test(hostname)
    ? ['this computer', port && `, port ${port}`]
    : ['a computer on your network', '']
}

/** What the tests said about each model of a server, and which job it gets. */
function results({ baseUrl, scored, best }) {
  const verdict = ({ model, readChars, quotes, slow }) => {
    const [ask, batch] = [best?.model === model, best?.batch?.model === model]
    const careful = Object.values(best?.careful ?? {}).some((one) => one.model === model)
    const uses = [
      ...(ask || batch
        ? [ask && batch ? 'everyday reading' : ask ? 'everyday reading, not for batch' : 'everyday batch jobs']
        : []),
      ...(careful ? ['careful reading'] : [])
    ]
    return uses.length
      ? bold(uses.join(', and '))
      : dim(
          slow
            ? `too slow, stopped after ${MAX_MINUTES} minutes`
            : !readChars
              ? 'gave no usable answer'
              : quotes < MIN_QUOTES
                ? 'too few right quotes'
                : 'not chosen'
        )
  }
  const name = ({ model }) => terminalSafeLine(model)
  const runs = [
    ...scored
      .filter(({ thinks }) => thinks)
      .map((one) => `${name(one)} thinks before every answer, so it gets more room and more time.`),
    ...scored
      .filter(({ onCard }) => onCard !== undefined)
      .map(
        (one) =>
          `${name(one)} does not fit: ${pct(1 - one.onCard)} of it is outside the graphics memory, which makes it slow. A smaller one may be better.`
      )
  ]
  const share = (value) => [pct(value), ...(roomy ? [bar(value, 10)] : [])]
  const title = (text) => [dim(text), ...(roomy ? [''] : [])]
  return [
    bold(
      place(baseUrl)
        .join('')
        .replace(/^./, (first) => first.toUpperCase())
    ),
    '',
    ...table(
      [
        [dim('Model'), ...title('Quotes'), ...title('Labels'), dim('Time'), ''],
        ...scored.map((one) => [
          terminalSafeLine(one.model),
          ...share(one.quotes),
          ...share(one.labels),
          one.readChars ? `${one.seconds.toFixed(1)} s` : '-',
          verdict(one)
        ])
      ],
      roomy ? [1, 3, 5] : [1, 2, 3]
    ),
    ...(runs.length ? ['', ...runs.map((line) => wrap(line, '  '))] : []),
    ''
  ]
}

/** Scores the models on each server, one at a time since two may not fit in memory, and saves the best. */
export async function setup(urls, log, chosen) {
  const refused = urls.find((url) => !endpoint(url, 'models'))
  if (refused) {
    throw new Error(`${terminalSafeLine(refused)} is not a local address like http://192.168.1.20:11434/v1.`)
  }
  const before = savedWorkers().map(({ baseUrl }) => baseUrl)
  const asked = urls.length ? urls : before.length ? before : PORTS.map((port) => `http://127.0.0.1:${port}/v1`)
  const found = await servers(asked)
  if (found.length === 0) {
    return [
      bold('No model server answered'),
      wrap(`Asked ${asked.join(', ')}. Nothing was changed.`),
      '',
      'To look on your network: usagewise find'
    ].join('\n')
  }
  if (chosen && !found.some(({ models }) => models.some(({ model }) => model === chosen))) {
    throw new Error(`No model called ${chosen} is there. Use the name as the server writes it.`)
  }
  const tested = []
  for (const { baseUrl, models } of found) {
    const scored = []
    const few = rank(models).slice(0, MAX_SCORED)
    log(
      wrap(
        `Testing ${few.length} model${few.length === 1 ? '' : 's'} on ${place(baseUrl)[0]}. A quick model takes a minute or two, one that thinks first up to half an hour.`
      )
    )
    for (const [i, { model }] of few.entries()) {
      scored.push(await score(baseUrl, model, `${i + 1} of ${few.length}`))
    }
    const quoting = scored.filter(({ quotes }) => quotes >= MIN_QUOTES)
    const labelling = scored.filter(({ labels }) => labels >= MIN_LABELS)
    let best
    if (quoting.length) {
      const ask = pick(quoting, 'quotes')
      // The same model does both jobs when it is about as good, so a second one need not be loaded.
      const label = labelling.length ? pick(labelling, 'labels') : undefined
      const batch = label && ask.labels >= label.labels - TIE ? ask : label
      // Our texts are made up, so the user may know better which model reads theirs best. It still has to pass.
      const own = (passed, quick) => passed.find(({ model }) => model === chosen && model !== quick.model)
      const careful = Object.entries({
        ask: chosen ? own(quoting, ask) : mostCareful(quoting, 'quotes', ask),
        batch: batch && (chosen ? own(labelling, batch) : mostCareful(labelling, 'labels', batch))
      })
      best = { baseUrl, ...ask, ...(batch && { batch }), careful: Object.fromEntries(careful.filter(([, one]) => one)) }
    }
    tested.push({ baseUrl, scored, best })
  }
  const workers = tested.flatMap(({ best }) => best ?? [])
  const shown = [
    '',
    ...tested.flatMap(results),
    wrap(
      `Quotes: how many of the lines that answer ${QUESTIONS} questions it found and copied exactly. Labels: how many of ${BATCH_EVAL_ITEMS.length} messages it labelled right. Time: for one question. The last column is the job each model gets. A model needs ${pct(MIN_QUOTES)} to be used. The texts are made up and yours can be harder, so check the first answers.`
    ),
    ''
  ]
  if (workers.length === 0) {
    save({ cloud: savedSetup().cloud }) // a model that failed today must not keep answering
    return [...shown, bold('None quoted well enough to be useful, so none is in use.')].join('\n')
  }
  const first = pick(workers, 'quotes')
  const ordered = [first, ...workers.filter((worker) => worker !== first)]
  save({ workers: ordered, cloud: savedSetup().cloud })
  const at = ({ model, baseUrl }) => terminalSafeLine(`${model} on ${place(baseUrl)[0]}`)
  const spare = ordered.slice(1).map(at).join(', then ')
  const best = first.careful.ask
  return [
    ...shown,
    wrap(
      `${bold('Ready.')} ${at(first)} reads up to ${first.readChars.toLocaleString('en-US')} characters at once.${spare ? ` When it is off: ${spare}.` : ''} Try it on something you know:`
    ),
    '  usagewise ask "what failed?" --file big.log',
    ...(best
      ? [
          '',
          wrap(
            `When a missed line would cost you, add --careful. Then ${terminalSafeLine(best.model)} reads it, in about ${Math.round(best.seconds)} s a question.`
          )
        ]
      : [])
  ].join('\n')
}
