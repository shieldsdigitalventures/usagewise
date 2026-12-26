// ask, batch and digest: a local model reads the long text so the chat does not. Ported from Orca (MIT, see LICENSE).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { bold, busy, dim, footnote, short, table, wrap } from '../look.mjs'
import { start, stopWith } from '../start.mjs'
import { batchAnswer } from './batch.mjs'
import { workerOf } from './cloud.mjs'
import { digestRejection, rawTailWithNotice } from './guard.mjs'
import { ASK_MAX_QUESTION_LENGTH, askSource, formatAsk } from './quotes.mjs'
import { reduceOutput } from './reduce.mjs'
import { terminalSafe, terminalSafeLine } from './safe.mjs'
import { answeringWorker } from './setup.mjs'

const n = (count) => count.toLocaleString('en-US')
const wrapLines = (text) =>
  text
    .split('\n')
    .map((line) => wrap(line))
    .join('\n')
const SHORT = 2_000 // cheaper to read than to ask about
const DIGEST =
  'Summarize this command output in at most 15 lines. Keep errors, failures, counts, file paths and the final status. Copy every number exactly as written; never compute, round or reformat a number.'

/** Runs the command as typed. Its output is kept in the order it came, and its exit code is ours. */
const run = (argv) =>
  new Promise((done) => {
    const chunks = []
    const [file, args, options] = start(argv[0], argv.slice(1))
    const child = spawn(file, args, { ...options, stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true })
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stderr.on('data', (chunk) => chunks.push(chunk))
    const stopped = stopWith(child)
    const finish = (code) => {
      if (stopped()) {
        return
      }
      process.exitCode = code
      done(Buffer.concat(chunks).toString('utf8'))
    }
    child.once('error', (error) => {
      chunks.push(Buffer.from(`${error.message}\n`))
      child.removeAllListeners('close') // it follows with a code that says nothing
      finish(127)
    })
    child.once('close', (code) => finish(code ?? 1))
  })

function keepFull(text) {
  const path = join(mkdtempSync(join(tmpdir(), 'usagewise-')), 'output.log')
  writeFileSync(path, text, { flag: 'wx', mode: 0o600 })
  return path
}

/** PowerShell saves output as UTF-16. */
function readText(file) {
  const bytes = readFileSync(file)
  return bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le', 2) : bytes.toString('utf8')
}

export async function ask(question, files, command, careful) {
  if (!question || question.length > ASK_MAX_QUESTION_LENGTH || files.length > 0 === command.length > 0) {
    throw new Error(
      'Usage: usagewise ask "<question>" [--careful] --file <path> [--file <path>], or usagewise ask "<question>" [--careful] -- <command>'
    )
  }
  const reader = await answeringWorker('ask', careful)
  const { model, readChars } = reader
  const worker = workerOf(reader)
  const began = Date.now()
  const note = () => `Read by ${terminalSafeLine(model)} in ${Math.ceil((Date.now() - began) / 1000)} s`
  if (command.length > 0) {
    const text = await run(command)
    if (text.length < SHORT) {
      return terminalSafe(text)
    }
    const full = keepFull(text)
    const { lines, source, bytesBefore, bytesAfter } = reduceOutput(text)
    busy(`${terminalSafeLine(model)} is reading ${n(text.length)} characters`)
    return formatAsk(await askSource(lines, source, question, worker, readChars), source, full, [
      ...(bytesAfter < bytesBefore ? [`Repeats left out: ${n(bytesBefore)} to ${n(bytesAfter)} bytes`] : []),
      `The command ended with ${process.exitCode}`,
      note()
    ])
  }
  const replies = []
  for (const file of files) {
    const text = readText(file)
    const { lines, source } = reduceOutput(text)
    busy(`${terminalSafeLine(model)} is reading ${terminalSafeLine(basename(file))}`)
    const reply =
      text.length < SHORT
        ? terminalSafe(text)
        : formatAsk(await askSource(lines, source, question, worker, readChars), source, resolve(file), [note()])
    replies.push(files.length > 1 ? `${bold(`== ${terminalSafeLine(file)} ==`)}\n${reply}` : reply)
  }
  return replies.join('\n')
}

export async function batch({ prompt: promptFile, out, line, onePer, careful, files }) {
  if (!promptFile || !out || files.length === 0) {
    throw new Error('Usage: usagewise batch --prompt-file <path> --out <folder> [--line <regex>] [--one-per <regex>] <file>...')
  }
  const jobs = files.map((file) => ({ file, target: join(out, `${basename(file)}.out`) }))
  if (new Set(jobs.map(({ target }) => target.toLowerCase())).size < jobs.length) {
    throw new Error('Two files have the same name. Run them with separate --out folders.')
  }
  const check = { line: line && new RegExp(line), onePer: onePer && new RegExp(onePer) }
  const prompt = readText(promptFile)
  const reader = await answeringWorker('batch', careful)
  const { model, readChars } = reader
  const worker = workerOf(reader, { maxTokens: 4_000, timeoutMs: 180_000, whole: true })
  mkdirSync(out, { recursive: true })
  const failed = []
  let done = 0
  let kept = 0
  let down = 0 // files in a row for which the server gave nothing at all
  for (const [i, { file, target }] of jobs.entries()) {
    if (down === 2) {
      failed.push([`${jobs.length - i} more`, 'not tried, because the model server does not answer'])
      break
    }
    busy(`${i + 1} of ${jobs.length}: ${terminalSafeLine(basename(file))}`)
    if (existsSync(target)) {
      kept += 1 // a run that was cut off goes on where it stopped, and no answer is overwritten
      continue
    }
    let source
    try {
      source = readText(file)
    } catch (error) {
      failed.push([file, `failed: ${error.message}`])
      continue
    }
    const size = prompt.length + source.length
    const { answer, error, gone } =
      size > readChars
        ? { error: `it has ${n(size)} characters with the prompt, and this model reads ${n(readChars)}; split it` }
        : await batchAnswer(worker, prompt, source, check)
    down = gone ? down + 1 : 0
    if (error) {
      failed.push([file, `failed: ${error}`])
    } else {
      writeFileSync(target, answer, { flag: 'wx' })
      done += 1
    }
  }
  process.exitCode = failed.length ? 1 : 0
  return [
    `${bold(`${done} done${kept ? `, ${kept} already there` : ''}, ${failed.length} failed`)}  ${dim(terminalSafeLine(model))}`,
    `Answers: ${short(terminalSafeLine(resolve(out)))}`,
    ...table(failed.map((cells) => cells.map(terminalSafeLine))),
    ...(done ? ['Read a few answers against their files before you rely on them.'] : [])
  ].join('\n')
}

export async function digest(command) {
  if (command.length === 0) {
    throw new Error('Usage: usagewise digest -- <command>')
  }
  const text = await run(command)
  if (text.length < SHORT) {
    return terminalSafe(text)
  }
  const full = keepFull(text)
  try {
    const reader = await answeringWorker('ask')
    const { model, readChars } = reader
    const sent = text.slice(-readChars)
    busy(`${terminalSafeLine(model)} is reading ${n(sent.length)} characters`)
    const summary = await workerOf(reader, { maxTokens: 1_000, whole: true })(sent, DIGEST)
    const wrong = digestRejection(summary, sent)
    return wrong
      ? rawTailWithNotice(terminalSafe(text), wrong, full)
      : [
          wrapLines(terminalSafe(summary)),
          footnote('digest', [
            `A summary of ${sent.length < text.length ? `the last ${n(sent.length)} of ` : ''}${n(text.length)} characters by ${terminalSafeLine(model)}`,
            'Its numbers are in the output, the rest is not checked',
            `The command ended with ${process.exitCode}`,
            `Full output: ${full}`
          ])
        ].join('\n')
  } catch (error) {
    // The command already ran, so a missing model must not look like a failed command.
    return rawTailWithNotice(terminalSafe(text), terminalSafeLine(error.message).replace(/\.$/, ''), full)
  }
}
