import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { check } from './check.mjs'
import { ask, batch, digest } from './local/commands.mjs'
import { tuneHelpers } from './helpers.mjs'
import { find, savedWorkers, setup, setupCloud } from './local/setup.mjs'
import { lookBack } from './look-back.mjs'
import { terminalSafeLine } from './local/safe.mjs'
import { bold, busy, dim, short, table, wrap } from './look.mjs'
import { chats, withNotes } from './notes.mjs'
import { tuneRule } from './rule.mjs'
import { run } from './run.mjs'
import { tune, tuneHere, undo } from './tune.mjs'

/** What each command does, how it is called, and its options. */
const COMMANDS = {
  check: ['what used the most on this computer, and what to change', '[--days 14]'],
  tune: [
    'turn off plugins and connectors you never use',
    '[--off <name>]... [--keep <name>]... [--full-descriptions] [--days 30] [--apply | --undo]',
    '--here [--keep <name>]... [--helpers-only] [--full-descriptions] [--apply | --undo]',
    '--helpers [--effort <level>] [--model <name>] [--apply | --undo]',
    '--rule [--apply | --undo]'
  ],
  run: [
    'one job with only what it needs loaded, the cheapest model first when a check can decide',
    '<claude|codex> "<job>" [--with <plugin>]... [-- <flags>]',
    '<claude|codex> "<job>" --check "<command>" [--models <name>,<name>] [--with <plugin>]... [-- <flags>]'
  ],
  notes: ['your earlier chats in this folder, with your exact words', ''],
  find: ['look for model servers', ''],
  setup: ['test their models and use the best', '[--url <address>]... [--careful-model <name>]', '--cloud claude | codex | off'],
  ask: [
    'exact lines from a big file or output that answer a question',
    '"<question>" [--careful] --file <path>...',
    '"<question>" [--careful] -- <command>'
  ],
  batch: [
    'one small job over many files, one answer file each',
    '--prompt-file <path> --out <folder> [--careful] [--line <regex>] [--one-per <regex>] <file>...'
  ],
  digest: ["a short summary of a command's output", '-- <command>']
}
const OPTIONS = {
  '--days <n>': 'how far back to read the logs',
  '--off <name>': 'turn this one off, also when it was used',
  '--keep <name>': 'leave this one on',
  '--here': 'only for this project: turn off everything you do not keep, also for its helpers',
  '--helpers': 'show how helpers a chat starts get their tools, model and effort; --undo turns that off, --apply on',
  '--rule': 'show the short rule for less work that new Claude Code chats get; --undo turns it off, --apply on',
  '--careful-model': 'the model for --careful, if you know which one reads your texts best. It still has to pass the test',
  '--cloud': 'no local model? Then the cheapest model of Claude or Codex reads instead. Uses a little of your limits',
  '--effort': 'with --helpers: how hard they think, such as high. Without it the job decides',
  '--model':
    'with --helpers: the model they use when Claude does not choose one, such as sonnet, or gpt-6.2-sol for Codex. Without it the job decides',
  '--helpers-only': 'with --here, when only scripts and helpers work in the project: a cheaper, shorter cache',
  '--full-descriptions': "leave the skills' descriptions as long as they are",
  '--apply': 'really do it; without it you only see what would change',
  '--undo': 'put back what was changed',
  '--with <plugin>': 'load this plugin too',
  '--check "<command>"':
    'a command that fails until the job is done, such as "npm test". The next model only goes on when it still fails',
  '--models <name>,<name>':
    'which models take turns, cheapest first. Without it haiku, sonnet, opus, or the newest Luna, Sol and Astra',
  '--url <address>': 'a server you trust with your files, such as http://192.168.1.20:11434/v1',
  '--careful': 'use the most accurate model instead of the quickest; it can take minutes',
  '--file <path>': 'the file to read; repeat it for more',
  '--prompt-file <path>': 'what to do with each file',
  '--out <folder>': 'where the answers go; a run that was cut off goes on where it stopped',
  '--line <regex>': 'every line of an answer has to look like this',
  '--one-per <regex>': 'one answer line for each line of the file that looks like this'
}

function help(name) {
  if (name && !COMMANDS[name]) {
    throw new Error(`There is no command "${name}". usagewise help lists them.`)
  }
  if (name) {
    const [what, ...ways] = COMMANDS[name]
    const [saved] = ['ask', 'batch', 'digest'].includes(name) ? savedWorkers() : []
    const job = name === 'batch' ? 'batch' : 'ask'
    const quick = job === 'batch' ? saved?.batch : saved
    const careful = name === 'digest' ? undefined : saved?.careful?.[job]
    const speed = ({ model, seconds }) =>
      `${terminalSafeLine(model)}${seconds && job === 'ask' ? `, about ${Math.ceil(seconds)} s a question` : ''}`
    const options = Object.entries(OPTIONS).filter(([option]) =>
      ways
        .join(' ')
        .split(/[^\w-]+/)
        .includes(option.split(' ')[0])
    )
    return [
      `${bold(`usagewise ${name}`)}  ${what}`,
      '',
      ...ways.map((way) => wrap(way, `  usagewise ${name} `, '      ')),
      ...(options.length ? ['', ...table(options.map(([option, says]) => [option, dim(says)]))] : []),
      ...(quick ? ['', wrap(`Here it uses ${speed(quick)}.${careful ? ` With --careful: ${speed(careful)}.` : ''}`)] : [])
    ].join('\n')
  }
  const list = (...names) => table(names.map((one) => [one.padEnd(6), dim(COMMANDS[one][0])]))
  return [
    `${bold('Usagewise')}  use less of your Claude Code and Codex limits, without repeating yourself`,
    '',
    bold('Use less'),
    ...list('check', 'tune', 'run'),
    '',
    bold('Pick up where you were'),
    ...list('notes'),
    '',
    bold('Let a model on your own computer or network do the reading'),
    ...list('find', 'setup', 'ask', 'batch', 'digest'),
    '',
    'usagewise help <command> shows how to use one.'
  ].join('\n')
}

/** Stops when no way to use this command has all of these options, so none of them is left out without a word. */
function fitting(name, given, words) {
  const flags = given.filter((one) => !['help', 'version'].includes(one)).map((one) => `--${one}`)
  if (['check', 'tune', 'notes', 'find', 'setup'].includes(name) && words.length > 0) {
    throw new Error(`usagewise ${name} takes no "${words[0]}". See usagewise help ${name}.`)
  }
  const ways = COMMANDS[name]?.slice(1).map((way) => way.split(/[^\w-]+/)) ?? []
  if (ways.length > 0 && !ways.some((way) => flags.every((flag) => way.includes(flag)))) {
    throw new Error(
      `usagewise ${name} cannot be used with ${flags.join(' ')}.${name === 'run' ? ' What is for claude or codex itself goes after --.' : ''} See usagewise help ${name}.`
    )
  }
}

const string = { type: 'string' }
const many = { type: 'string', multiple: true }

const when = (date) => new Date(date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', ' ')

function notes() {
  busy('Looking for earlier chats in this folder')
  lookBack(process.cwd())
  const folder = withNotes(process.cwd())
  const found = chats(folder, { most: 10 })
  return found.length === 0
    ? 'No earlier chats from this folder.'
    : [
        bold('Chats in this folder, newest first'),
        short(folder),
        '',
        ...found.flatMap(({ last, messages, first, said, summary }) => [
          wrap(`${bold(when(last))}  ${messages} message${messages === 1 ? '' : 's'}, began "${first}"`, '  ', '    '),
          `    ${short(said)}`,
          ...(summary ? [`    ${short(summary)}`] : []),
          ''
        ]),
        'said.md has your exact words.'
      ].join('\n')
}

export async function main(args) {
  const dash = args.indexOf('--')
  const command = dash < 0 ? [] : args.slice(dash + 1)
  const ours = dash < 0 ? args : args.slice(0, dash)
  // A job can begin with "- ", as a list does. That is no option.
  const job = ours[0] === 'run' && /^-(?!-[\w-]+=)[^]*\s/.test(ours[2] ?? '') ? ours.splice(2, 1, 'job')[0] : undefined
  const { values, positionals } = parseArgs({
    args: ours,
    allowPositionals: true,
    options: {
      days: string,
      here: { type: 'boolean' },
      apply: { type: 'boolean' },
      undo: { type: 'boolean' },
      off: many,
      keep: many,
      'full-descriptions': { type: 'boolean' },
      helpers: { type: 'boolean' },
      rule: { type: 'boolean' },
      cloud: { type: 'string' },
      effort: { type: 'string' },
      model: { type: 'string' },
      models: { type: 'string' },
      check: { type: 'string' },
      'careful-model': { type: 'string' },
      'helpers-only': { type: 'boolean' },
      with: many,
      url: many,
      file: many,
      careful: { type: 'boolean' },
      'prompt-file': string,
      out: string,
      line: string,
      'one-per': string,
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' }
    }
  })
  if (values.version) {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  }
  // Never used for two weeks is too short to turn something off; Claude Code keeps its logs for 30 days.
  const days = Number(values.days ?? (positionals[0] === 'tune' ? 30 : 14))
  if (!(days > 0)) {
    throw new Error('--days needs a number, such as --days 14.')
  }
  const [name = 'help', ...rest] = values.help ? ['help', ...positionals.filter((one) => one !== 'help')] : positionals
  fitting(name, Object.keys(values), rest)
  switch (name) {
    case 'notes':
      return notes()
    case 'check':
      return check(days)
    case 'tune':
      values.fullDescriptions = values['full-descriptions']
      values.helpersOnly = values['helpers-only']
      if (values.undo && ['apply', 'keep', 'off', 'effort', 'model', 'days'].some((one) => values[one] !== undefined)) {
        throw new Error('--undo puts everything back, so it goes with none of the others but --here, --helpers and --rule.')
      }
      if (values.rule) {
        return tuneRule(values)
      }
      if (values.helpers) {
        return tuneHelpers(values)
      }
      if (values.undo) {
        const said = undo(values)
        process.exitCode = said.includes('Not put back') ? 1 : 0
        return said
      }
      return values.here ? tuneHere(values) : tune({ ...values, days })
    case 'run':
      return run(rest[0], (job ? [job, ...rest.slice(2)] : rest.slice(1)).join(' '), values.with ?? [], command, values)
    case 'find':
      return find()
    case 'setup':
      if (values.cloud) {
        return setupCloud(values.cloud)
      }
      return setup(values.url ?? [], (line) => process.stderr.write(`${line}\n`), values['careful-model'])
    case 'ask':
      return ask(rest.join(' '), values.file ?? [], command, values.careful)
    case 'batch':
      return batch({
        prompt: values['prompt-file'],
        out: values.out,
        line: values.line,
        onePer: values['one-per'],
        careful: values.careful,
        files: rest
      })
    case 'digest':
      return digest(command)
    case 'help':
      return help(rest[0])
    default:
      throw new Error(`There is no command "${name}". usagewise help lists them.`)
  }
}
