// Runs one job in Claude Code or Codex with only what the job needs loaded. With a check, the cheapest model goes first.
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { codexHome } from './logs.mjs'
import { claudePlugins, codexPlugins, mustBeOn, names, withNeeds } from './plugins.mjs'
import { start, stopWith } from './start.mjs'
import { DESCRIPTION } from './tune.mjs'

const CONNECTOR = /\b(?:connectors?|mcp|claude\.ai)\b/i
const CODEX_EXTRAS = [
  'plugins',
  'apps',
  'browser_use',
  'browser_use_external',
  'computer_use',
  'image_generation',
  'in_app_browser'
]

/** The command for a job. `extra` flags come last, so they win over ours. */
export function plan(tool, job, { wanted = [], extra = [], plugins, features = CODEX_EXTRAS }) {
  const asked = `${job} ${wanted.join(' ')}`
  const kept = withNeeds(
    plugins.filter(({ name }) => names(asked, name)),
    plugins
  )
  if (tool === 'codex') {
    // Codex ignores turning one plugin off for one run (openai/codex#21425), so it is all or none.
    const off = kept.length ? [] : features.flatMap((feature) => ['--disable', feature])
    return { args: ['exec', ...off, ...extra, '--', job], env: {} }
  }
  const settings = {
    skillListingMaxDescChars: DESCRIPTION,
    enabledPlugins: Object.fromEntries(plugins.filter((one) => !kept.includes(one)).map(({ id }) => [id, false]))
  }
  const alone = kept.length === 0 && !CONNECTOR.test(asked)
  const tools = ['Bash', 'Read', 'Edit', 'Write', ...(alone ? [] : ['Skill', 'ToolSearch'])]
  return {
    args: [
      '-p',
      '--tools',
      tools.join(','),
      '--settings',
      JSON.stringify(settings),
      ...(alone ? ['--strict-mcp-config'] : []),
      ...extra,
      '--',
      job
    ],
    // A job's steps follow each other within seconds, so the cheaper five-minute cache is enough.
    env: { CLAUDE_CODE_PROMPT_CACHE_TTL: '5m', ...(CONNECTOR.test(asked) ? {} : { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }) }
  }
}

async function once(tool, job, wanted, extra) {
  const codex = tool === 'codex'
  const plugins = codex ? codexPlugins() : claudePlugins()
  mustBeOn(wanted, plugins)
  // A Codex that does not know a feature refuses to start, so only the ones it lists are turned off.
  const [lister, list, how] = start('codex', ['features', 'list'])
  const known = codex ? (spawnSync(lister, list, { ...how, encoding: 'utf8', timeout: 20_000 }).stdout ?? '') : ''
  const { args, env } = plan(tool, job, {
    wanted,
    extra,
    plugins,
    features: CODEX_EXTRAS.filter((feature) => new RegExp(`^${feature}\\s`, 'm').test(known))
  })
  return new Promise((resolve, reject) => {
    // The user's own environment wins. Standard input stays closed: Codex waits for it when it is open.
    const [file, list, options] = start(tool, args)
    const child = spawn(file, list, { ...options, env: { ...env, ...process.env }, stdio: ['ignore', 'inherit', 'inherit'] })
    const stopped = stopWith(child)
    child.on('error', (error) => reject(error.code === 'ENOENT' ? new Error(`${tool} is not installed.`) : error))
    child.on('close', (code) => {
      if (!stopped()) resolve(code ?? 1)
    })
  })
}

const CODEX_KINDS = ['luna', 'sol', 'astra']

/**
 * The models that take turns, cheapest first. For Codex the newest of each kind that this account is offered; with `known` only
 * those, so none when Codex has not said yet.
 */
export function ladder(tool, file = join(codexHome(), 'models_cache.json'), known = false) {
  if (tool === 'claude') {
    return ['haiku', 'sonnet', 'opus']
  }
  let offered = []
  try {
    offered = JSON.parse(readFileSync(file, 'utf8')).models.map(({ slug }) => slug)
  } catch {} // Codex has not run here yet
  const newest = (kind) =>
    offered
      .filter((slug) => new RegExp(`^gpt-[\\d.]+-${kind}$`).test(slug))
      .toSorted((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
  const found = CODEX_KINDS.map(newest).filter(Boolean)
  return found.length || known ? found : ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra']
}

/** What a job with a check may do unless the user says otherwise: change files in this folder, and run the check. */
function allowed(tool, check, extra) {
  const says = (...flags) => extra.some((one) => flags.includes(one.split('=')[0]))
  if (tool === 'codex') {
    // Also `-c sandbox_mode=...`: Codex lets -s win over it.
    return says('-s', '--full-auto') || extra.some((one) => one.includes('sandbox')) ? [] : ['-s', 'workspace-write']
  }
  // Claude Code adds up every --allowedTools it gets, so the user's own come on top.
  return [
    ...(says('--permission-mode', '--dangerously-skip-permissions') ? [] : ['--permission-mode', 'acceptEdits']),
    ...['--allowedTools', `Bash(${check})`]
  ]
}

const LEFT = 4_000 // characters of a failed check that the next model gets to see

/** Whether the user's own command passes, and the end of what it said. */
function passes(check) {
  const { status, stdout, stderr, signal, error } = spawnSync(check, {
    shell: true,
    encoding: 'utf8',
    timeout: 600_000,
    maxBuffer: 64_000_000,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const said = `${stdout}\n${stderr}${signal ? '\n(stopped: it took too long or said too much)' : ''}`.replaceAll('\0', '').trim()
  const commands = check.split(/&&|[;|\n]+/).map((part) =>
    part
      .replace(/^[\s({]*(?:\w+=\S*\s+)*/, '') // FOO=1 in front, or brackets
      .split(/\s+/)[0]
      .replace(/[^\w-]/g, '\\$&')
  )
  // Windows takes FOO=1 in front for the command itself, says so in its own words, and gives 1 like any failed test.
  const windows = [...commands, ...[...check.matchAll(/(?:^|[&;|\n({])\s*(\w+)=/g)].map(([, name]) => name)]
  return {
    passed: status === 0,
    // A typing mistake such as "nmp test" would fail for every model. A test runner that npm misses is something it can solve.
    unknown:
      [126, 9009].includes(status) ||
      (status === 127 && new RegExp(`(?:^|\\s)(?:${commands.join('|')}): (?:command )?not found`, 'm').test(said)) ||
      (status === 1 && new RegExp(`^'(?:${windows.join('|')})' is not recognized as`, 'm').test(said)),
    broken: error !== undefined,
    said: said.slice(-LEFT)
  }
}

/**
 * Runs a job. With `check`, a command that fails until the job is done, the cheapest model tries first and the next one only
 * goes on when the check still fails. What counts is the check, never what a model says about its own work.
 */
export async function run(tool, job, wanted, extra, { check, models } = {}) {
  if (!['claude', 'codex'].includes(tool) || !job) {
    throw new Error('Say which tool and what to do: usagewise run claude "<job>"')
  }
  if (check === undefined) {
    if (models) {
      throw new Error('--models needs --check "<command>": it decides whether the next model has to go on.')
    }
    process.exitCode = await once(tool, job, wanted, extra)
    return
  }
  const say = (line) => process.stderr.write(`[usagewise] ${line}\n`)
  if (!check.trim()) {
    throw new Error('--check is empty. Give it the command that fails until the job is done.')
  }
  const turns =
    models === undefined
      ? ladder(tool)
      : models
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean)
  if (turns.length === 0) {
    throw new Error('--models names no model.')
  }
  say(`Running "${check}" once before, to see that it fails.`)
  let { passed, said, unknown, broken } = passes(check)
  if (unknown) {
    throw new Error(`"${check}" cannot run here, because of a command that is not there or may not be started: ${said}`)
  }
  if (broken) {
    throw new Error(`"${check}" takes more than ten minutes or says more than 64 MB, so it cannot tell when the job is done.`)
  }
  if (passed) {
    throw new Error(`"${check}" passes already, so it cannot tell when the job is done. Give a check that fails until then.`)
  }
  // With a limit of its own a model may stop halfway, and then the next one can go on.
  const limited = extra.some((one) => /^--max-(?:turns|budget-usd)\b/.test(one))
  for (const [i, model] of turns.entries()) {
    say(`${model} tries ${i ? 'next' : 'first'}.`)
    const before = i
      ? `A smaller model has already tried this in the same folder, and the check still fails. Keep what is right and redo what is not.\n\n`
      : ''
    const rule = `The job is done when this command passes: ${check}\nDo not change its tests.\nThe command now says:\n${said}`
    const code = await once(tool, `${before}${job}\n\n${rule}`, wanted, [
      ...allowed(tool, check, extra),
      ...extra,
      tool === 'codex' ? '-m' : '--model',
      model
    ])
    ;({ passed, said } = passes(check))
    if (passed) {
      say(`Done by ${model}: "${check}" passes.`)
      return
    }
    if (code && !limited) {
      say(`${tool} stopped with an error (${code}), so no other model is asked. Is it signed in and within its limits?`)
      process.exitCode = code
      return
    }
    say(`"${check}" still fails after ${model}.`)
  }
  say('No model got it to pass. What they changed is still there.')
  process.exitCode = 1
}
