// Lets the helpers a chat starts by itself begin with only what their job names, on a model and an effort that fit the job.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { choose, inWorkflow, kindOf, lastEffort, lastModel } from './choose.mjs'
import { claudeHome, codexHome } from './logs.mjs'
import { bold, dim, table, wrap } from './look.mjs'
import { home } from './notes.mjs'
import { claudePlugins, claudeServers, codexConfig, codexPlugins, names, text } from './plugins.mjs'
import { ladder } from './run.mjs'
import { helperSettings } from './tune.mjs'

/** The tool that starts a helper in Codex, by both names it has. Not a connector's tool that ends the same. */
export const SPAWN = /^(?:collaboration)?spawn_agent$/

const off = () => join(home(), 'helpers-off')
const OURS = /^(?:general-purpose|usagewise:(?:tools-)?helper)$/
// What the small helper has no tool for. Better one too many here than a helper that cannot do its job.
const TOOLS = /\b(?:mcp\w*|connectors?|browser|chrome|playwright|screenshots?|(?:sub-?)?agents?|artifacts?|notebooks?|ipynb)\b/i
const COMMAND = /(?<=^|\s)\/([a-z][\w:-]+)(?=[\s.,;]|$)/gi

/** Every skill that is a file here. The user's and the project's own come first, as in Claude Code. */
function skills(project, plugins) {
  const folders = [
    { folder: join(claudeHome(), 'skills') },
    { folder: join(project, '.claude', 'skills') },
    ...plugins.flatMap(({ name, folders }) => folders.map((root) => ({ folder: join(root, 'skills'), plugin: name, root })))
  ]
  return folders.flatMap(({ folder, plugin, root }) => {
    try {
      return readdirSync(folder)
        .map((name) => ({ name, plugin, root, path: join(folder, name, 'SKILL.md') }))
        .filter(({ path }) => existsSync(path))
    } catch {
      return []
    }
  })
}

/** The skills a job names: "the run skill", "house-style", "shop:env" or "/run", but not the word "run" or a path. */
function named(job, all) {
  const labels = all
    .flatMap((skill) => [
      { label: skill.name, skill },
      ...(skill.plugin ? [{ label: `${skill.plugin}:${skill.name}`, skill }] : [])
    ])
    .toSorted((a, b) => b.label.length - a.label.length) // so "env-vars" is not taken for "env"
  const found = new Map()
  for (const part of job.split(/(?<=[.!?])\s|\n/)) {
    let left = part
    for (const { label, skill } of labels) {
      // A name in another alphabet is taken as it is: its letters are no gaps between words.
      const plain = /^[\x20-\x7e]+$/.test(label)
        ? label.split(/[^a-z0-9]+/i).join('[^a-z0-9]+')
        : label.replace(/[^\p{L}\p{N}]/gu, '\\$&')
      const written = /\bskills?\b/i.test(part)
        ? new RegExp(`(?<![\\w/-])${plain}(?![\\w/-])`, 'gi')
        : /[-:]/.test(label) && new RegExp(`(?<![\\w/-])${label.replace(/[^\w:-]/g, '\\$&')}(?![\\w/-])`, 'gi')
      const without = (written ? left.replace(written, '|') : left).replace(COMMAND, (all, name) => (name === label ? '|' : all))
      if (without !== left) {
        left = without
        found.set(skill.name, found.get(skill.name) ?? skill)
      }
    }
  }
  return [...found.values()]
}

/** A skill's text as the Skill tool gives it, or null when it has parts that only that tool can fill in. */
function textOf({ name, root, path }) {
  const [, head = '', body] = readFileSync(path, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/) ?? []
  if (
    body === undefined ||
    /!`|\$ARGUMENTS|\$\d/.test(body) ||
    /^(?:context:\s*fork|disable-model-invocation:\s*["']?(?:true|yes|on)\b)/im.test(head)
  ) {
    return null
  }
  const folder = dirname(path)
  const text = body.replaceAll('${CLAUDE_SKILL_DIR}', folder).replaceAll('${CLAUDE_PLUGIN_ROOT}', root ?? folder)
  return `<skill name="${name}" folder="${folder}">\n${text.trim()}\n</skill>`
}

/** The input for a helper with only what its job names, or null when it has to load everything. */
function lighter(input, cwd) {
  const { subagent_type: type = 'general-purpose', description = '', prompt = '' } = input
  if (!OURS.test(type)) {
    return null
  }
  const job = `${description}\n${prompt}`
  const plugins = claudePlugins(process.env.CLAUDE_PROJECT_DIR || cwd)
  if (type === 'general-purpose' && restricted(cwd, plugins)) {
    return null
  }
  const asked = named(job, skills(process.env.CLAUDE_PROJECT_DIR || cwd, plugins))
  if (asked.length > 0 && blocked(asked, cwd)) {
    return null
  }
  const texts = asked.map(textOf)
  // A path is not a command. /tmp is not there on Windows, but Git Bash knows it.
  const unknown = [...job.matchAll(COMMAND)].some(([all, name]) => {
    return all !== '/tmp' && !existsSync(all) && !asked.some((one) => [one.name, `${one.plugin}:${one.name}`].includes(name))
  })
  // "Without the run skill": leave it to Claude Code what then loads.
  const refused =
    asked.length > 0 &&
    /\b(?:do not|don['’]?t|never|without|avoid|not)\b[^.\n]*\bskills?\b|\bskills?\b[^.\n]*\b(?:not|never)\b|n['’]t\b/i.test(job)
  // A skill or command that is not a file here, such as one that comes with Claude Code, needs the full helper.
  if (unknown || refused || texts.includes(null) || (texts.length === 0 && /\bskills?\b/i.test(job))) {
    return null
  }
  const servers = [
    ...plugins.flatMap(({ servers }) => servers),
    ...claudeServers(process.env.CLAUDE_PROJECT_DIR || cwd).map(({ name }) => name.replace('claude.ai ', ''))
  ]
  const kind = TOOLS.test(job) || servers.some((name) => names(job, name)) ? 'tools-helper' : 'helper'
  return {
    ...input,
    subagent_type: `usagewise:${kind}`,
    ...(texts.length ? { prompt: [prompt, 'Follow this for the job:', ...texts].join('\n\n') } : {})
  }
}

// Where an organisation puts its own settings and helpers.
const MANAGED = ['/Library/Application Support/ClaudeCode', '/etc/claude-code', 'C:/Program Files/ClaudeCode']
const CODEX_MANAGED = ['/etc/codex', join(process.env.ProgramData ?? 'C:/ProgramData', 'OpenAI', 'Codex')]
const files = (folder) => {
  try {
    return readdirSync(folder, { recursive: true }).map((name) => join(folder, name))
  } catch {
    return [] // no such folder
  }
}

/** The settings files of the organisation, the user and the project, as text. */
const settingsTexts = (cwd) => {
  const project = join(process.env.CLAUDE_PROJECT_DIR || cwd, '.claude')
  return [
    ...MANAGED.flatMap((folder) => [join(folder, 'managed-settings.json'), ...files(join(folder, 'managed-settings.d'))]),
    join(claudeHome(), 'settings.json'),
    join(project, 'settings.json'),
    join(project, 'settings.local.json')
  ].map(text)
}

/** Whether there is a permission rule or a hook for the general helper. Under another name those would no longer hold. */
const restricted = (cwd, plugins) =>
  settingsTexts(cwd)
    .concat(plugins.map(({ hooks }) => hooks))
    .some((one) => /"(?:Agent|Task)\(general-purpose\)"|"matcher"\s*:\s*"[^"]*general-purpose/.test(one))

/** Those settings, read. One that cannot be read counts as empty: Claude Code ignores it too. */
const settings = (cwd) =>
  settingsTexts(cwd).flatMap((one) => {
    try {
      return [JSON.parse(one.replace(/^\uFEFF/, '')) ?? {}]
    } catch {
      return []
    }
  })

/** Whether a rule for skills or a switched-off skill stands in the way. Then Claude Code decides, not we. */
const blocked = (asked, cwd) =>
  settings(cwd).some(
    ({ permissions, skillOverrides }) =>
      [permissions?.deny, permissions?.ask].flat().some((rule) => /^Skill\b/.test(rule)) ||
      asked.some(({ name, plugin }) =>
        [name, `${plugin}:${name}`].some((one) => /^(?:off|user-invocable-only)$/.test(skillOverrides?.[one]))
      )
  )

/** This folder and every one above it. */
const upward = (folder) => [folder, ...(dirname(folder) === folder ? [] : upward(dirname(folder)))]

/** The helpers with a file here: their name, and the settings at the top of that file. A plugin's come as "plugin:name". */
const agentFiles = (cwd) => {
  const project = process.env.CLAUDE_PROJECT_DIR || cwd
  const own = [...new Set([...[project, cwd].flatMap(upward).map((folder) => join(folder, '.claude')), claudeHome()])]
  const folders = [
    ...own.map((folder) => ({ folder })),
    ...MANAGED.map((folder) => ({ folder: join(folder, '.claude') })),
    ...claudePlugins(project).flatMap(({ name, folders }) => folders.map((folder) => ({ folder, plugin: `${name}:` })))
  ]
  return folders.flatMap(({ folder, plugin = '' }) =>
    files(join(folder, 'agents'))
      .filter((file) => file.endsWith('.md'))
      .flatMap((file) => {
        const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text(file))?.[1] ?? text(file)
        const name = /^name:\s*["']?([\w-]+)/m.exec(head)?.[1]
        return name ? [{ name: plugin + name, head, plugin }] : []
      })
  )
}

const ownFiles = (cwd) => agentFiles(cwd).flatMap(({ name, plugin }) => (plugin ? [] : name))

// Roles whose work is thinking, by the name of the helper. The words for hard work are in choose.mjs.
const SENIOR =
  /planner|architect|research|troubleshoot|expert|lead|senior|principal|orchestrat|manager|owner|scientist|review|audit|secur|debug|verif|valid|test/i

/**
 * A helper with a file of its own keeps the chat's model when that file names none, so nobody chose one. For a clear change it
 * then gets the same model as any other helper; everything else about it stays.
 */
function forOwnFile(input, type, mine, cwd) {
  const same = agentFiles(cwd).filter(({ name }) => name === type)
  if (same.length === 0 || SENIOR.test(type) || same.some(({ head }) => /^(?:model|effort)\s*:/m.test(head))) {
    return {}
  }
  const picked = choose({ ...input, subagent_type: 'general-purpose' }, mine)
  return picked.kind === 'make' && kindOf({ description: `fix ${type}` }) === 'make' ? picked : {}
}

/** On another cloud or behind a gateway a model may not be there, unless the user has said which one it is. */
function claudeModels(env, cwd) {
  const elsewhere =
    ['BEDROCK', 'VERTEX', 'FOUNDRY', 'MANTLE', 'GATEWAY', 'ANTHROPIC_AWS', 'ANTHROPIC_GOOGLE_CLOUD'].some(
      (cloud) => env[`CLAUDE_CODE_USE_${cloud}`]
    ) || !/^(?:https:\/\/api\.anthropic\.com\/?)?$/.test(env.ANTHROPIC_BASE_URL ?? '')
  const allowed = settings(cwd).flatMap(({ availableModels: list }) => (Array.isArray(list) ? [list.join(' ')] : []))
  return ['haiku', 'sonnet'].filter(
    (name) => (!elsewhere || env[`ANTHROPIC_DEFAULT_${name.toUpperCase()}_MODEL`]) && allowed.every((list) => list.includes(name))
  )
}

/** Whether the user's settings leave the model and the effort of helpers open. */
const open = (env) => ({
  anyModel: !env.CLAUDE_CODE_SUBAGENT_MODEL && !env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE,
  anyEffort: !env.CLAUDE_CODE_SUBAGENT_EFFORT && !env.CLAUDE_CODE_EFFORT_LEVEL
})

/** The input a helper gets in place of the chat's, with a line for the user; null when nothing changes. */
export function helperInput({ tool_name: tool, tool_input: input = {}, cwd = process.cwd(), ...chat }) {
  if (existsSync(off()) || input.isolation === 'remote') {
    return null
  }
  if (SPAWN.test(tool)) {
    return codexHelper(input, cwd, chat)
  }
  if (chat.permission_mode === 'auto') {
    return null // Claude Code can refuse a call that was changed after auto mode looked at it; `autoHint` asks the chat instead
  }
  const env = process.env
  const { anyModel, anyEffort } = open(env)
  // What a helper starts itself stays: only the chat's own model is known here, and that can be a stronger one.
  const mine = {
    model: chat.agent_id ? undefined : (chat.model ?? lastModel(chat.transcript_path)),
    effort: chat.effort?.level,
    offered: claudeModels(env, cwd)
  }
  if (tool === 'Workflow') {
    const script = input.script && inWorkflow(input.script, mine, { model: anyModel, effort: anyEffort, own: ownFiles(cwd) })
    return script
      ? {
          updatedInput: { ...input, script },
          note: 'Usagewise: each helper in this workflow runs on a model and effort that fit its label.'
        }
      : null
  }
  const type = input.subagent_type ?? 'general-purpose'
  const own = ownFiles(cwd).includes(type)
  const light = own ? null : lighter(input, cwd)
  const ours = !own && (OURS.test(type) || /^(?:Explore|Plan|claude)$/.test(type))
  const picked = ours ? choose(input, mine) : forOwnFile(input, type, mine, cwd)
  // What the person or Claude chose stays.
  const model = !input.model && anyModel && picked.model
  const effort = !input.effort && anyEffort && picked.effort
  if (!light && !model && !effort) {
    return null
  }
  return {
    updatedInput: { ...(light ?? input), ...(model && { model }), ...(effort && { effort }) },
    note: note(model, effort, picked)
  }
}

/** Codex hides the job from hooks. Only the name that the chat gave it, such as find_port, can be read. */
function codexHelper(input, cwd, chat) {
  if (!['default', 'worker', 'explorer', undefined, null].includes(input.agent_type)) {
    return null // a role of the user's own, with its own model and effort
  }
  const folders = [codexHome(), ...upward(cwd).map((folder) => join(folder, '.codex')), ...CODEX_MANAGED]
  const config = folders
    .flatMap((folder) => [join(folder, 'config.toml'), join(folder, 'managed_config.toml')])
    .map(text)
    .join('\n')
  const role = input.agent_type ?? 'default'
  if (
    new RegExp(`^\\s*\\[\\s*agents\\.["']?${role}["']?\\s*\\]`, 'm').test(config) ||
    folders
      .flatMap((folder) => files(join(folder, 'agents')))
      .some(
        (file) =>
          file.endsWith('.toml') &&
          (basename(file, '.toml') === role || new RegExp(`^name\\s*=\\s*["']${role}["']`, 'm').test(text(file)))
      )
  ) {
    return null // they gave one of Codex's own names a file of theirs
  }
  const job = { description: String(input.task_name ?? '').replaceAll('_', ' ') }
  // Another provider may not have the models of OpenAI.
  const offered = /^\s*model_provider\s*=\s*["'](?!openai["'])/m.test(config) ? [] : ladder('codex', undefined, true)
  const picked = choose(job, { model: chat.model, effort: lastEffort(chat.transcript_path), offered })
  // With the whole chat as its start, a helper on another model has to read all of that anew. Only the cheapest is worth it then.
  const whole = input.fork_context === true || ('task_name' in input && ['all', undefined, null].includes(input.fork_turns))
  const model =
    !input.model && !/^[^#\n]*\bdefault_subagent_model\s*=/m.test(config) && (!whole || picked.kind === 'look') && picked.model
  const effort = !input.reasoning_effort && !/^[^#\n]*\bdefault_subagent_reasoning_effort\s*=/m.test(config) && picked.effort
  return model || effort
    ? {
        updatedInput: { ...input, ...(model && { model }), ...(effort && { reasoning_effort: effort }) },
        note: note(model, effort, picked)
      }
    : null
}

const WHY = { look: 'something to look up', make: 'a clear change', hard: 'hard work', again: 'a second try' }
const note = (model, effort, { kind }) =>
  (model || effort) &&
  `Usagewise: this helper runs ${[model && `on ${model}`, effort && `at ${effort} effort`].filter(Boolean).join(' ')}${WHY[kind] ? ` (${WHY[kind]})` : ''}.`

/**
 * What a chat has to know while this is on. In our tests, advice to hand work to cheaper models only added cost: the chats did all
 * of it themselves. So it is not here; `usagewise run --check` is for that.
 */
export const hint = (codex) =>
  existsSync(off())
    ? null
    : codex
      ? '[Usagewise] Agents you spawn get a model and effort that fit their task_name, so name the work in it: find_, fix_, review_. With fork_turns "none" an agent does not read this whole chat, so use that when its message says all it needs. If the result is not good enough, spawn it again with second_try in the task_name: it then gets your own model.'
      : '[Usagewise] Agents you start get only what their job asks for, on a model that fits it; in a workflow the label decides, so let it say the work: find, fix, review. If one needs a skill, name the skill in its prompt ("use the <name> skill"); say so too if it needs a connector or another tool. If its work is not good enough, start it again with "second try" in the description: it then gets your own model.'

/** For auto mode, where nothing is changed on the way: the chat makes the same choice itself. */
export const autoHint = (cwd = process.cwd()) => {
  const env = process.env
  const { anyModel, anyEffort } = open(env)
  if (existsSync(off()) || !anyModel || claudeModels(env, cwd).length < 2) {
    return ''
  }
  const [high, most] = anyEffort ? [', effort "high" at most', ', and an effort of "xhigh" at most'] : ['', '']
  return `[Usagewise] In auto mode, choose the model${anyEffort ? ' and effort' : ''} of each agent you start yourself, also in workflow scripts (\`agent(prompt, { label, model${anyEffort ? ', effort' : ''} })\`). Never a stronger model or more effort than your own. Only looking something up: model "haiku", or "sonnet" in a workflow${high}. A clear change: "sonnet"${high}. Hard, risky or unclear work, finding bugs, and judging or combining the work of others: leave the model out${most}.`
}

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']

/** `tune --helpers`: shows what it does, and does it only with `apply`. */
export function tuneHelpers({ apply = false, undo = false, effort, model }) {
  if (effort && !LEVELS.includes(effort)) {
    throw new Error(`--effort is one of these: ${LEVELS.join(', ')}.`)
  }
  if (model && !/^[\w.:/@[\]-]+$/.test(model)) {
    throw new Error('--model is a name such as sonnet, or a full model name.')
  }
  if (/^(?:luna|terra|sol|astra)$/i.test(model ?? '')) {
    throw new Error('A Codex model needs its full name, such as gpt-6-luna.')
  }
  if (undo) {
    mkdirSync(home(), { recursive: true, mode: 0o700 })
    writeFileSync(off(), '', { mode: 0o600 })
    helperSettings()
    return 'Chats start their own helpers again as they come: with everything loaded, on the model and effort of the chat.'
  }
  const on = !existsSync(off())
  const codexModel = /^(?:gpt-|codex|o\d)/.test(model ?? '')
  // Behind a server of their own, people name models as they like.
  if (
    model &&
    !codexModel &&
    !process.env.ANTHROPIC_BASE_URL &&
    !/^(?:haiku|sonnet|opus|fable|best|inherit)\b|claude|^arn:/.test(model)
  ) {
    throw new Error(`Neither Claude Code nor Codex has a model called "${model}". Use a name such as sonnet, or a full one.`)
  }
  // Someone with only Codex gets no settings file for Claude Code.
  const inClaude = (effort || model) && !codexModel && existsSync(claudeHome())
  const inCodex = codexModel || (effort && existsSync(codexConfig()))
  const needed = [...claudePlugins(), ...codexPlugins()].some(({ name }) => name === 'usagewise')
    ? []
    : [wrap('It works with the Usagewise plugin, which is not installed here. The skill alone cannot do it.')]
  const shown = [
    bold('The helpers a chat starts by itself'),
    '',
    ...table([
      ['It loads', 'Bash, Read, Edit, Write, web search and page reading, your CLAUDE.md, and the skills its job names'],
      ['Everything else', 'only when the job asks for it, such as a connector, a browser or other agents'],
      ['To look something up', "Haiku; Sonnet inside a workflow. Your chat's effort, up to high"],
      ['A clear change', "Sonnet. Your chat's effort, up to high"],
      ['Hard or unclear', "your chat's own model and effort, up to xhigh"],
      ['A second try', "your chat's own model at xhigh"],
      ...(effort && inClaude ? [['Effort', `${effort}, also for the helpers in a workflow, whatever your chat uses`]] : []),
      ...(model && inClaude ? [['Model', `${model}, unless Claude or the helper's own file names another one`]] : []),
      ['Workflows', 'the same choice by the label of each helper, also with ultracode'],
      ['Auto mode', 'nothing is changed on the way; the chat is asked to choose this way itself'],
      ['Stays as it is', 'a model or effort that you, Claude or Codex chose, also in the file of a helper of your own'],
      [
        'Helpers of your own',
        'with no model in their file: Sonnet for a clear change, unless their name says they review or plan'
      ],
      [
        'Codex',
        inCodex
          ? `${[codexModel && model, effort && `effort ${effort}`].filter(Boolean).join(', ')}, unless Codex chooses for one job. What its helpers load stays the same`
          : 'the same with Luna and Sol, by the name of the helper. What its helpers load stays the same'
      ]
    ]),
    ''
  ]
  if (on && !effort && !model) {
    return [...shown, ...needed, `${bold('This is on.')} To turn it off: usagewise tune --helpers --undo`].join('\n')
  }
  if (!apply) {
    return [
      ...shown,
      bold('Nothing is changed yet.'),
      ...table([
        [`usagewise tune --helpers ${effort ? `--effort ${effort} ` : ''}${model ? `--model ${model} ` : ''}--apply`, 'does it'],
        ['usagewise tune --helpers --undo', 'puts it back']
      ])
    ].join('\n')
  }
  let left = []
  if (effort || model) {
    left = helperSettings({
      ...(inClaude && {
        env: {
          ...(effort && { CLAUDE_CODE_SUBAGENT_EFFORT: effort }),
          ...(model && { CLAUDE_CODE_SUBAGENT_MODEL: model })
        }
      }),
      ...(inCodex && {
        agents: {
          ...(codexModel && { default_subagent_model: model }),
          ...(effort && { default_subagent_reasoning_effort: effort })
        }
      })
    })
  }
  rmSync(off(), { force: true }) // last, because the settings above can refuse
  return [
    ...shown,
    ...needed,
    ...(left.length ? [wrap(`${bold('Left as it is:')} you have set ${left.join(' and ')} yourself, and that counts.`)] : []),
    `${bold('Done.')} It works in every new chat with the Usagewise plugin, bots too.`,
    wrap(dim('To put it back: usagewise tune --helpers --undo'))
  ].join('\n')
}
