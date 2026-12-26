// Turns off plugins nobody used and shortens the skill list. Shows first, writes only with --apply, and --undo puts it back.
import { isUtf8 } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import { claudeHome, logs, rows, skipped } from './logs.mjs'
import { home } from './notes.mjs'
import {
  CODEX_PLUGIN,
  claudePlugins,
  claudeServers,
  claudeSettings,
  codexConfig,
  codexPlugins,
  inTools,
  isConnector,
  mustBeOn,
  tables,
  text as textOf,
  withNeeds
} from './plugins.mjs'
import { bold, busy, dim, short, table, wrap } from './look.mjs'
import { start } from './start.mjs'

const ENOUGH_CHATS = 20
export const DESCRIPTION = 120 // characters; whole descriptions made up half of a 9,000-token list
const SHORTER = { skillListingMaxDescChars: DESCRIPTION }
const backups = () => join(home(), 'backup')

// Built-in tools of Claude Code that take room in every chat and that hardly anybody calls. Tokens measured with 2.1.358.
export const TOOLS = [
  ['Workflow', 2070, 'ultracode and other workflows'],
  ['ScheduleWakeup', 1600, '/loop without a fixed time'],
  ['ReportFindings', 940, 'the list /code-review shows'],
  ['ListAgents', 650, 'messages between chats']
].map(([name, tokens, use]) => ({
  ...{ id: name, name, tokens, use, builtin: true, names: [], servers: [], hooks: [] },
  called: new RegExp(`"name":"${name}"`)
}))

const BUILT_IN = TOOLS.map(({ name }) => name)
const listOf = (value) => (Array.isArray(value) ? value : [])

/** What the user's own workflows, agents and skills in these folders say, because they can need a tool the logs do not show yet. */
function ownFiles(folders) {
  const list = (path) => {
    try {
      return readdirSync(path)
    } catch {
      return []
    }
  }
  return folders.flatMap((folder) => [
    ...list(join(folder, 'workflows')).map(() => 'Workflow'),
    ...list(join(folder, 'agents')).map((name) => textOf(join(folder, 'agents', name))),
    ...list(join(folder, 'skills')).map((name) => textOf(join(folder, 'skills', name, 'SKILL.md')))
  ])
}

/** The built-in tools that are still there and that nothing of the user's names. `off`: named by the user, so they go anyway. */
function builtins(all, folders, off = []) {
  if (all.some((settings) => settings?.permissions?.deny != null && !Array.isArray(settings.permissions.deny))) {
    return [] // Claude Code cannot read that list either, so it is left alone
  }
  const refused = all.flatMap((settings) => listOf(settings?.permissions?.deny))
  const named = JSON.stringify([
    all.map(({ permissions, hooks, agent, statusLine }) => [{ ...permissions, deny: undefined }, hooks, agent, statusLine]),
    refused.filter((rule) => String(rule).includes('(')), // who blocks one workflow uses others
    ownFiles(folders)
  ])
  // Turned on by the user, or already off.
  const decided = all.some(
    ({ enableWorkflows, disableWorkflows, ultracode, env }) =>
      enableWorkflows !== undefined || disableWorkflows || ultracode || env?.CLAUDE_CODE_DISABLE_WORKFLOWS
  )
  return TOOLS.filter(
    ({ name }) => !refused.includes(name) && (off.includes(name) || !(named.includes(name) || (name === 'Workflow' && decided)))
  )
}

export const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Matches a use of the plugin: "vercel:deploy" as a skill, command or agent, one of its tools, servers or files. */
function callOf({ name, market, names, servers }) {
  const any = names.map(escape).join('|')
  // Codex writes the server chrome-devtools as chrome_devtools, sometimes apart from the tool's name.
  const tools = servers.map((server) => inTools(server).replace(/[-_]/g, '[-_]'))
  const server = [...servers.map(escape), ...(any ? [`plugin:(?:${any}):[^"]*`] : [])].join('|') // as in { "server": "wiki" }
  return new RegExp(
    [
      ...(any ? [`["/](?:${any}):`, `"skill":"(?:${any})"`, `mcp__plugin_(?:${any})_`] : []),
      ...(market ? [`[/\\\\]${escape(market)}[/\\\\]+${escape(name)}[/\\\\]`] : []),
      ...tools.map((tool) => `mcp__${tool}(?:__|")`),
      ...(server ? [`server\\\\?": ?\\\\?"(?:${server})\\\\?"`] : [])
    ].join('|')
  )
}

const lines = (text) => [...text.matchAll(/^- (\S+?): .*$/gm)].map(([line, name]) => [name, line])

/** What a row says was loaded into the chat, as [name, text] pairs such as ["vercel:deploy", "- vercel:deploy: ..."]. */
function loaded({ attachment, payload }) {
  const { type, names = [], content = '', addedNames = [], addedLines = [], addedBlocks = [] } = attachment ?? {}
  switch (type) {
    case 'skill_listing': {
      const text = new Map(lines(content))
      return names.map((name) => [name, text.get(name) ?? ''])
    }
    case 'agent_listing_delta':
      return lines(addedLines.join('\n'))
    case 'deferred_tools_delta':
      return addedNames.map((name) => [name, name])
    case 'mcp_instructions_delta':
      return addedNames.map((name, i) => [name, addedBlocks[i] ?? ''])
    case 'hook_success':
      return attachment.hookEvent === 'SessionStart'
        ? [[`hook ${attachment.command}`, content || hookText(attachment.stdout)]]
        : []
  }
  return payload?.role === 'developer'
    ? lines(
        [payload.content]
          .flat()
          .map((part) => part?.text ?? '')
          .join('\n')
      )
    : null
}

function hookText(stdout) {
  try {
    return JSON.parse(stdout).hookSpecificOutput?.additionalContext ?? ''
  } catch {
    return ''
  }
}

/** Whether something loaded comes from this plugin or server. */
function owns({ name, names, servers, server, hooks }) {
  const tools = server ? servers.map((one) => `mcp__${inTools(one)}__`) : names.map((one) => `mcp__plugin_${one}_`)
  return (loaded) =>
    loaded.startsWith('hook ')
      ? hooks.includes(JSON.stringify(loaded.slice(5))) // a hook is logged by its command, or by its status message
      : (server && loaded === name) ||
        tools.some((start) => loaded.startsWith(start)) ||
        names.some((one) => loaded.startsWith(`${one}:`) || loaded.startsWith(`plugin:${one}:`))
}

const SKILL_FILE = 'Base directory for this skill: ' // Claude Code logs some skills only by their folder
const WANTED =
  /"tool_use"|<command-name>|<skill>|_call"|"skill_listing"|vailable skills|"(?:agent_listing|deferred_tools|mcp_instructions)_delta"|"hook_success"|Base directory for this skill: /

/** Adds to each plugin how often it was called, in how many chats it was loaded, and how many tokens it put in each. */
export async function uses(tool, plugins, days) {
  const seen = plugins.map((plugin) => ({
    ...plugin,
    called: plugin.called ?? callOf(plugin),
    owns: owns(plugin),
    count: 0,
    sizes: []
  }))
  const paths = await logs(tool, days)
  for (const [i, path] of paths.entries()) {
    busy(`Reading the logs of ${tool === 'claude' ? 'Claude Code' : 'Codex'}: ${i + 1} of ${paths.length}`)
    const here = new Map() // a shortening loads everything again, so each name counts once
    for await (const row of rows(path, WANTED)) {
      const parts = loaded(row)
      if (parts) {
        for (const [name, text] of parts) {
          here.set(name, Math.max(text.length, here.get(name) ?? 0))
        }
      } else if (['assistant', 'user', 'response_item'].includes(row.type)) {
        // Other rows repeat what these say, so counting them would count a call twice.
        const content = row.message?.content ?? row.payload ?? ''
        for (const call of Array.isArray(content)
          ? content.filter(({ type, text }) => type === 'tool_use' || (type === 'text' && text?.startsWith(SKILL_FILE)))
          : [content]) {
          const said = JSON.stringify(call)
          for (const plugin of seen) {
            plugin.count += plugin.called.test(said) ? 1 : 0
          }
        }
      }
    }
    // A plugin that was off, or not installed yet, is not loaded, so that chat says nothing about it.
    for (const plugin of path.includes(`${sep}subagents${sep}`) ? [] : seen) {
      const own = [...here].filter(([name]) => plugin.owns(name))
      if (own.length > 0) {
        plugin.sizes.push(own.reduce((sum, [, size]) => sum + size, 0))
      }
    }
  }
  return seen.map(({ sizes, ...plugin }) => ({ ...plugin, chats: sizes.length, tokens: plugin.tokens ?? median(sizes) / 4 }))
}

const n = (count) => count.toLocaleString('en-US')
const about = (tokens) => n(Number(tokens.toPrecision(2)))

/** Says for each plugin whether to turn it off, and why. `settings`: the part of the user's settings that can use one. */
export function judge(plugins, { off = [], keep = [], days, settings = '' }) {
  const asked = (list, { id, name }) => list.includes(id) || list.includes(name)
  const judged = plugins.map((plugin) => {
    const { count, chats, alone, called } = plugin
    if (asked(keep, plugin) || asked(off, plugin)) {
      return { ...plugin, why: 'you said so', off: !asked(keep, plugin) }
    }
    const named = !count && called.test(settings)
    const why = count
      ? `used ${count === 1 ? 'once' : `${n(count)} times`}`
      : named
        ? 'your settings name it'
        : alone
          ? 'it may also work by itself'
          : chats === 0
            ? 'the logs do not show whether it was loaded'
            : chats < ENOUGH_CHATS
              ? `it was loaded in only ${chats} chat${chats === 1 ? '' : 's'}, too few to tell`
              : `not used in the last ${days} days, in ${n(chats)} chats`
    const unused = !count && !named && !alone && chats >= ENOUGH_CHATS
    return { ...plugin, why, off: unused, unsure: !count && !named && !unused }
  })
  const on = withNeeds(
    judged.filter((one) => !one.off),
    judged
  )
  return judged.map((one) =>
    one.off && on.includes(one) && !asked(off, one)
      ? { ...one, off: false, why: `not used in the last ${days} days, but a plugin you keep needs it` }
      : one
  )
}

const BOM = '\uFEFF' // some editors on Windows put it in front

const parse = (text, path = claudeSettings()) => {
  let settings = null
  try {
    settings = JSON.parse(text.replace(BOM, '').trim() || '{}')
  } catch {}
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
    throw new Error(`${path} is not valid JSON, or no list of settings, so it was left alone.`)
  }
  return settings
}

const write = (text, settings) => {
  const indent = /^\s*\{\r?\n([ \t]+)/.exec(text)?.[1] ?? 2
  const after = JSON.stringify(settings, null, indent) + (!text || text.endsWith('\n') ? '\n' : '')
  return text.includes('\r\n') ? after.replaceAll('\n', '\r\n') : after
}

/** Sets (or takes out again) single settings and blocked servers. What the user chose stays. Returns what really changed. */
function choose(settings, { set = {}, env = {}, servers = [], deny = [] }, on) {
  const keys = Object.keys(set).filter((key) => settings[key] === (on ? set[key] : undefined))
  for (const key of keys) {
    settings[key] = on ? undefined : set[key]
  }
  const variables = Object.fromEntries(
    Object.entries(env).filter(([key, value]) => settings.env?.[key] === (on ? value : undefined))
  )
  if (Object.keys(variables).length > 0) {
    const left = { ...settings.env, ...(on ? {} : variables) }
    Object.keys(on ? variables : {}).forEach((key) => delete left[key])
    settings.env = Object.keys(left).length ? left : undefined
  }
  const denied = settings.deniedMcpServers ?? []
  const changed = servers.filter((name) => denied.some(({ serverName }) => serverName === name) === on)
  if (changed.length > 0) {
    const left = on
      ? denied.filter(({ serverName }) => !changed.includes(serverName))
      : [...denied, ...changed.map((serverName) => ({ serverName }))]
    settings.deniedMcpServers = left.length ? left : undefined
  }
  const refused = listOf(settings.permissions?.deny)
  const tools = deny.filter((name) => refused.includes(name) === on)
  if (tools.length > 0) {
    const left = on ? refused.filter((name) => !tools.includes(name)) : [...refused, ...tools]
    const permissions = { ...settings.permissions, deny: left.length ? left : undefined }
    settings.permissions = Object.values(permissions).some((value) => value !== undefined) ? permissions : undefined
  }
  return { set: Object.fromEntries(keys.map((key) => [key, set[key]])), env: variables, servers: changed, deny: tools }
}

/** The file as it was before the first change, when only we have changed it; otherwise `after`, which takes out just ours. */
const backTo = ({ original, wrote }, now, after) => (original !== undefined && wrote === now ? original : after)

const isEmpty = (text) => ['', '{}'].includes(text.trim())

const nothing = ({ plugins = [], set = {}, env = {}, agents = {}, servers = [], deny = [] }) =>
  [plugins, set, env, agents, servers, deny].every((part) => Object.keys(part).length === 0)

/** Where the [agents] part of Codex's settings (after `tables`) begins and ends. Null without one; an error when it is written in another way. */
function agentsPart(text) {
  const heads = [...text.matchAll(/^[ \t]*(?:\[[ \t]*["']?agents["']?[ \t]*\]|["']?agents["']?[ \t]*[.=])[^\n]*(?:\n|$)/gm)]
  if (heads.some(([line]) => !/^\[agents\]/.test(line))) {
    throw new Error(
      `${codexConfig()} writes its [agents] part in a way that Usagewise cannot change safely, so it was left alone.`
    )
  }
  if (heads.length === 0) {
    return null
  }
  const start = heads[0].index + heads[0][0].length
  const next = text.slice(start).search(/^[ \t]*\[/m)
  return { head: heads[0].index, start, end: next < 0 ? text.length : start + next }
}

/** Adds lines to the [agents] part of Codex's settings, or takes them out again. A line the user wrote stays. */
function codexAgents(text, agents, on) {
  const changed = {}
  const end = text.includes('\r\n') ? '\r\n' : '\n'
  let after = text
  for (const [key, value] of Object.entries(agents)) {
    const seen = tables(after)
    const at = agentsPart(seen)
    const inside = at ? seen.slice(at.start, at.end) : ''
    if (on) {
      const ours = new RegExp(`^${key} = ${escape(JSON.stringify(value))}[ \\t]*(?:#[^\\n]*)?(?:\\n|\\r\\n|$)`, 'm')
      const mine = ours.exec(inside)
      if (mine) {
        const all = after.slice(at.start, at.end)
        const left = all.slice(0, mine.index) + all.slice(mine.index + mine[0].length)
        const empty = left.trim() === ''
        after = after.slice(0, empty ? at.head : at.start).replace(empty ? /\r?\n$/ : /$^/, '') + left + after.slice(at.end)
        changed[key] = value
      }
    } else if (!new RegExp(`^[ \\t]*["']?${key}["']?[ \\t]*=`, 'm').test(inside)) {
      const line = `${key} = ${JSON.stringify(value)}${end}`
      const closed = after === '' || after.endsWith('\n') ? after : after + end
      after = at
        ? closed.slice(0, Math.max(at.start, closed.indexOf('\n', at.head) + 1)) +
          line +
          closed.slice(Math.max(at.start, closed.indexOf('\n', at.head) + 1))
        : `${closed}${end}[agents]${end}${line}`
      changed[key] = value
    }
  }
  return { after, changed }
}

/** One settings file as text: turns plugins from on to off (or back) and returns the new text with what really changed. */
const FILES = {
  claude(text, wanted, on) {
    const settings = parse(text || '{}')
    const plugins = wanted.plugins.filter((id) => settings.enabledPlugins?.[id] === !on)
    for (const id of plugins) {
      settings.enabledPlugins[id] = on
    }
    const done = { plugins, ...choose(settings, wanted, on) }
    return { after: nothing(done) ? text : write(text, settings), ...done }
  },
  /** A project's own file holds only what differs from the user's settings, so "back" means taking it out. */
  project(text, wanted, on, path) {
    const { enabledPlugins = {}, ...settings } = parse(text || '{}', path)
    const plugins = wanted.plugins.filter((id) => enabledPlugins[id] === (on ? false : undefined))
    for (const id of plugins) {
      if (on) {
        delete enabledPlugins[id]
      } else {
        enabledPlugins[id] = false
      }
    }
    const done = { plugins, ...choose(settings, wanted, on) }
    const all = Object.keys(enabledPlugins).length ? { ...settings, enabledPlugins } : settings
    return { after: nothing(done) ? text : write(text, all), ...done }
  },
  codex(text, { plugins = [], agents = {} }, on) {
    const changed = []
    const line = new RegExp(CODEX_PLUGIN.source.replace('true\\b', `${!on}\\b`), 'gm')
    let switched = text
    for (const { 0: all, 2: id, index } of [...tables(text).matchAll(line)].reverse()) {
      if (plugins.includes(id)) {
        changed.unshift(id)
        const end = index + all.length
        switched = switched.slice(0, end - String(!on).length) + on + switched.slice(end)
      }
    }
    const helpers = codexAgents(switched, agents, on)
    return { after: helpers.after, plugins: changed, agents: helpers.changed }
  }
}

/** The change for one file, with the mark some editors put in front left where it is. */
function change(tool, text, ...how) {
  const mark = text.startsWith(BOM) ? BOM : ''
  const done = FILES[tool](text.slice(mark.length), ...how)
  return { ...done, after: mark + done.after }
}

/** Keeps a copy of a settings file and replaces it in one step. */
function replace(path, before, after) {
  const temporary = `${path}.usagewise-${process.pid}`
  try {
    mkdirSync(backups(), { recursive: true, mode: 0o700 })
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(join(backups(), `${new Date().toISOString().replace(/[:.]/g, '-')}-${basename(path)}`), before, { mode: 0o600 })
    const mode = statSync(path, { throwIfNoEntry: false })?.mode
    if (mode !== undefined) {
      accessSync(path, constants.W_OK) // a file made read-only was made so for a reason
    }
    writeFileSync(temporary, after)
    chmodSync(temporary, mode ?? 0o644)
    renameSync(temporary, path)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw new Error(`${path} could not be changed (${error.message}). usagewise tune --undo puts back anything that was.`)
  }
}

// What --undo has to put back: { "<settings file>": { tool, when, plugins, set, servers, created } }
const record = () => join(home(), 'tuned.json')
export function saved() {
  try {
    return JSON.parse(readFileSync(record(), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {}
    }
    throw new Error(`${record()} cannot be read (${error.message}). Copies of your settings are in ${backups()}.`)
  }
}

function save(done) {
  if (Object.keys(done).length === 0) {
    rmSync(record(), { force: true })
    return
  }
  writeFileSync(`${record()}.new`, `${JSON.stringify(done, null, 2)}\n`, { mode: 0o600 })
  renameSync(`${record()}.new`, record())
}

/** One change at a time, so two runs cannot undo each other's work. */
function locked(work) {
  const lock = join(home(), 'tune.lock')
  mkdirSync(home(), { recursive: true, mode: 0o700 })
  try {
    writeFileSync(lock, '', { flag: 'wx' })
  } catch (error) {
    throw error.code === 'EEXIST' ? new Error(`Another usagewise tune is running. If none is, delete ${lock}.`) : error
  }
  try {
    return work()
  } finally {
    rmSync(lock, { force: true })
  }
}

/** Bytes that are no UTF-8 would be lost for good, in the copy too. */
function settingsText(path) {
  const bytes = readFileSync(path)
  if (!isUtf8(bytes)) {
    throw new Error(`${path} has signs that are not UTF-8, so it was left alone. Save it as UTF-8 first.`)
  }
  return bytes.toString('utf8')
}

/** Settings are often links into a dotfiles folder. */
function real(path) {
  if (existsSync(path)) {
    return realpathSync(path)
  }
  if (lstatSync(path, { throwIfNoEntry: false })) {
    throw new Error(`${path} is a link to a file that is not there, so it was left alone.`)
  }
  return join(real(dirname(path)), basename(path)) // the folder can be a link too
}

/** Reads the file again right before the change, since the user or the tool may have saved something meanwhile. */
function turnOff(tool, settingsPath, wanted) {
  const path = real(settingsPath)
  const found = existsSync(path)
  const before = found ? settingsText(path) : ''
  const done = saved()
  let earlier = done[path] ?? { when: new Date().toISOString(), plugins: [], servers: [], created: !found }
  let text = before
  if (tool === 'project' && done[path]) {
    // A project says anew what it keeps, so what the last time turned off comes back first.
    text = change('project', before, earlier, true, path).after
    earlier = { ...earlier, plugins: [], servers: [], deny: [], set: {} }
  }
  const back = (wanted.back ?? []).filter((name) => earlier.deny?.includes(name))
  if (back.length > 0) {
    text = change(tool, text, { plugins: [], deny: back }, true, path).after
    earlier = { ...earlier, deny: earlier.deny.filter((name) => !back.includes(name)) }
  }
  const { after, plugins, set, env, agents, servers = [], deny = [] } = change(tool, text, wanted, false, path)
  const changed = { ...env, ...agents }
  if (after === before) {
    return changed
  }
  // Written before the settings, so --undo knows about a change that stopped halfway.
  save({
    ...done,
    [path]: {
      ...earlier,
      tool,
      ...(lstatSync(settingsPath, { throwIfNoEntry: false })?.isSymbolicLink() ? { link: settingsPath } : {}),
      plugins: [...new Set([...earlier.plugins, ...plugins])],
      set: { ...earlier.set, ...set },
      env: { ...earlier.env, ...env },
      agents: { ...earlier.agents, ...agents },
      servers: [...new Set([...earlier.servers, ...servers])],
      deny: [...new Set([...(earlier.deny ?? []), ...deny])],
      // To put back every character, as long as nobody else has changed the file.
      original: !done[path] ? before : done[path].wrote === before ? done[path].original : undefined,
      wrote: after
    }
  })
  try {
    replace(path, before, after)
  } catch (error) {
    save(done) // the file is still as it was, so what it needs to be put back is too
    throw error
  }
  return changed
}

export async function tune({ days = 30, apply = false, off = [], keep = [], fullDescriptions = false }) {
  const here = { claude: [...claudePlugins(), ...claudeServers()], codex: codexPlugins() }
  mustBeOn([...off, ...keep], [...here.claude, ...here.codex, ...TOOLS])
  let settings = null
  try {
    settings = parse(readFileSync(claudeSettings(), 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
  // A length the user chose stays as it is.
  const shortened = settings !== null && !fullDescriptions && settings.skillListingMaxDescChars === undefined
  const { hooks, agent, statusLine } = settings ?? {}
  const named = JSON.stringify({ hooks, agent, statusLine })
  // A connector the logs never show, such as one removed from the account, is left out, unless the user named it.
  const seen = await uses('claude', [...here.claude, ...(settings ? builtins([settings], [claudeHome()], off) : [])], days)
  const enough = (await logs('claude', days)).filter((path) => !path.includes(`${sep}subagents${sep}`)).length >= ENOUGH_CHATS
  // Those an earlier run turned off and that the user wants after all.
  const back = settings
    ? BUILT_IN.filter((name) => keep.includes(name) && saved()[real(claudeSettings())]?.deny?.includes(name))
    : []
  const claude = judge(
    seen.filter(({ builtin }) => !builtin),
    { off, keep, days, settings: named }
  ).filter(({ server, chats, name }) => !server || chats > 0 || off.includes(name) || keep.includes(name))
  const tools = seen
    .filter(({ builtin }) => builtin)
    .map(({ name, count, use, ...one }) => {
      const asked = keep.includes(name) || off.includes(name)
      const why = asked
        ? 'you said so'
        : count
          ? `used ${count === 1 ? 'once' : `${n(count)} times`}`
          : `built in, ${enough ? `not used in the last ${days} days` : 'and few people use it'}; it is for ${use}`
      return { ...one, name, off: !keep.includes(name) && (off.includes(name) || !count), why }
    })
    .concat(TOOLS.filter(({ name }) => back.includes(name)).map((one) => ({ ...one, off: false, why: 'you said so' })))
  const codex = judge(await uses('codex', here.codex, days), { off, keep, days })
  const section = (tool, path, all, first = []) => {
    const off = all.filter((one) => one.off)
    const less = off.reduce((sum, { tokens }) => sum + tokens, 0)
    const groups = [
      ['Turn off', off],
      ['Keep', all.filter((one) => !one.off && !one.unsure)],
      ['Not used, but left on', all.filter((one) => one.unsure)]
    ].filter(([, members]) => members.length > 0)
    const listed = groups.flatMap(([title, members]) => [
      [bold(title), dim('Tokens a chat'), ''],
      ...members
        .toSorted((a, b) => b.tokens - a.tokens)
        .map(({ name, tokens, why }) => [name, tokens >= 50 ? about(tokens) : '-', dim(why)]),
      ['', '', '']
    ])
    return all.length || first.length
      ? [
          `${bold(tool)}  ${dim(short(path))}`,
          '',
          ...first,
          ...table(listed, [1]),
          ...(less >= 50 ? [wrap(`A new chat would start about ${bold(about(less))} tokens smaller.`, '  '), ''] : [])
        ]
      : []
  }
  const shorten = [
    wrap(`${bold('Shorten')} each skill's description in the list to ${DESCRIPTION} characters.`, '  '),
    `  ${dim('To leave them: --full-descriptions')}`,
    ''
  ]
  const shown = [
    ...section('Claude Code', claudeSettings(), [...claude, ...tools], shortened ? shorten : []),
    ...section('Codex', codexConfig(), codex),
    ...([...claude, ...codex].some(({ unsure }) => unsure) ? [wrap('To turn off one that was left on: --off <name>'), ''] : []),
    ...(skipped.size ? [wrap(`Logs that could not be read: ${skipped.size}. A plugin used only there looks unused.`), ''] : [])
  ]
  const ids = (all, server) => all.filter((one) => one.off && one.server === server).map(({ id }) => id)
  const wanted = {
    plugins: ids(claude),
    servers: ids(claude, true),
    deny: tools.filter((one) => one.off).map(({ id }) => id),
    back,
    set: shortened ? SHORTER : {}
  }
  if (nothing(wanted) && back.length === 0 && ids(codex).length === 0) {
    const none = settings === null && existsSync(claudeHome())
    return [
      ...shown,
      none
        ? wrap(
            'Nothing to change yet: Claude Code has no settings file. Install the Usagewise plugin first, then run this again.'
          )
        : 'Nothing to change.'
    ].join('\n')
  }
  if (!apply) {
    return [
      ...shown,
      bold('Nothing is changed yet.'),
      ...table([
        [`usagewise tune${typed({ off, keep, days, fullDescriptions })} --apply`, 'does it'],
        ['usagewise tune --undo', 'puts it back'],
        ['usagewise tune --helpers', 'is about the helpers Claude Code starts by itself']
      ])
    ].join('\n')
  }
  locked(() => {
    turnOff('claude', claudeSettings(), wanted)
    turnOff('codex', codexConfig(), { plugins: ids(codex) })
  })
  return [
    ...shown,
    `${bold('Done.')} Every new chat on this computer starts with these settings, also those that another app or a script starts.`,
    ...table([
      ['To put it back', 'usagewise tune --undo'],
      ['Copies from before', short(backups())]
    ])
  ].join('\n')
}

/** The user's own choices as they typed them, so the command we show does what the screen says. */
const typed = ({ keep = [], off = [], days, fullDescriptions, helpersOnly }) => {
  const name = (one) => (/^[\w@.:/-]+$/.test(one) ? one : `"${one}"`)
  return [
    ...off.map((one) => ` --off ${name(one)}`),
    ...keep.map((one) => ` --keep ${name(one)}`),
    ...(days && days !== 30 ? [` --days ${days}`] : []),
    ...(fullDescriptions ? [' --full-descriptions'] : []),
    ...(helpersOnly ? [' --helpers-only'] : [])
  ].join('')
}

/** Puts back what an earlier run wrote for helpers in one settings file, then writes the new values. Returns those the user had set. */
function helperPart(tool, settingsPath, part, values) {
  const path = real(settingsPath)
  const all = saved()
  // An editor put a file in the place of a link: what we wrote is in that file and in the one the link led to.
  const linked = Object.keys(all).find((one) => one !== path && all[one].link === settingsPath && all[one][part])
  const earlier = (all[path] ?? all[linked])?.[part]
  if (linked) {
    const before = existsSync(path) ? settingsText(path) : ''
    const { after } = change(tool, before, { plugins: [], [part]: earlier }, true)
    if (after !== before) {
      replace(path, before, after)
    }
    helperPart(tool, linked, part)
  }
  const { [path]: ours, ...others } = saved()
  // A file that is gone for now, such as one from a dotfiles folder, can come back with our change in it.
  if (ours?.[part] && (existsSync(path) || ours.created)) {
    const before = existsSync(path) ? settingsText(path) : ''
    const { after } = change(tool, before, { plugins: [], [part]: ours[part] }, true)
    const { [part]: _, ...left } = ours
    const back = nothing(left) ? backTo(ours, before, after) : after
    const gone = nothing(left) && left.created && isEmpty(back)
    if (gone) {
      rmSync(path, { force: true })
    } else if (back !== before) {
      replace(path, before, back)
    }
    const rest = { ...left, ...(ours.wrote === before && { wrote: back }) }
    save({ ...others, ...(nothing(left) && (gone || !left.created) ? {} : { [path]: rest }) })
  }
  if (values) {
    const changed = turnOff(tool, settingsPath, { plugins: [], [part]: { ...earlier, ...values } })
    return Object.keys(values).filter((key) => !(key in changed))
  }
  return []
}

/** Gives helpers their own effort level or model: `env` for Claude Code, `agents` for Codex. Without either, takes ours out again. */
export const helperSettings = ({ env, agents } = {}) =>
  locked(() => [
    ...(env || !agents ? helperPart('claude', claudeSettings(), 'env', env) : []),
    ...(agents || !env ? helperPart('codex', codexConfig(), 'agents', agents) : [])
  ])

/** The project's main folder, also when this is one of its git worktrees: Claude Code reads the file there for all of them. */
function projectFolder() {
  const git = (...args) => {
    const [file, list, options] = start('git', ['rev-parse', '--path-format=absolute', ...args])
    return spawnSync(file, list, { ...options, encoding: 'utf8' }).stdout?.trim()
  }
  const shared = git('--git-common-dir')
  const folder = shared && basename(shared) === '.git' ? dirname(shared) : git('--show-toplevel') || process.cwd()
  if (realpathSync(folder) === realpathSync(homedir())) {
    throw new Error('This is your home folder. Go to the project first.')
  }
  return realpathSync(folder)
}

const projectSettings = () => join(projectFolder(), '.claude', 'settings.local.json')

/** The length of skill descriptions in the user's own settings, if there is one. */
function userLength() {
  try {
    return JSON.parse(readFileSync(claudeSettings(), 'utf8')).skillListingMaxDescChars
  } catch {
    return undefined
  }
}

/** Lets every Claude Code chat and helper in this project start with only what the user keeps. */
export function tuneHere({ apply = false, off = [], keep = [], fullDescriptions = false, helpersOnly = false }) {
  const all = [...claudePlugins(), ...claudeServers()]
  mustBeOn(keep, [...all, ...TOOLS])
  if (off.length > 0) {
    throw new Error('With --here everything is turned off except what you --keep, so --off is not needed.')
  }
  const asked = all.filter(({ id, name }) => keep.includes(id) || keep.includes(name) || name === 'usagewise')
  const on = withNeeds(asked, all)
  const kept = (one) => on.includes(one)
  const path = projectSettings()
  const project = existsSync(path) ? parse(readFileSync(path, 'utf8'), path) : {}
  const { enabledPlugins: chosen = {} } = project
  const mine = saved()[existsSync(path) ? real(path) : path]?.deny ?? [] // from the last time, so it does not look like the project's
  const user = existsSync(claudeSettings()) ? parse(settingsText(claudeSettings())) : {}
  const gone = keep.find((name) => BUILT_IN.includes(name) && listOf(user.permissions?.deny).includes(name))
  if (gone) {
    throw new Error(
      `${gone} is off in ${short(claudeSettings())}, for every chat. If tune did that: usagewise tune --keep ${gone} --apply`
    )
  }
  const shared = join(dirname(path), 'settings.json')
  const denied = project.permissions?.deny
  const own = Array.isArray(denied)
    ? { ...project, permissions: { ...project.permissions, deny: denied.filter((name) => !mine.includes(name)) } }
    : project
  const settings = [user, own, existsSync(shared) ? parse(settingsText(shared), shared) : {}]
  const tools = builtins(settings, [claudeHome(), dirname(path)]).filter(({ name }) => !keep.includes(name))
  const left = all.filter((one) => !kept(one) && chosen[one.id] !== true) // what the project itself turns on stays on
  // One setting turns off every connector, also new ones. It cannot spare one, so then they are blocked by name.
  const none = !all.some((one) => isConnector(one) && kept(one))
  const shorter = !fullDescriptions && !(userLength() <= DESCRIPTION)
  const wanted = {
    plugins: left.filter(({ server }) => !server).map(({ id }) => id),
    servers: left.filter((one) => one.server && !(none && isConnector(one))).map(({ id }) => id),
    deny: tools.map(({ id }) => id),
    set: {
      ...(shorter ? SHORTER : {}),
      ...(none ? { disableClaudeAiConnectors: true } : {}),
      ...(helpersOnly ? { promptCacheTtl: '5m' } : {})
    }
  }
  const names = (all) => all.map(({ name }) => name).join(', ') || 'none'
  const shown = [
    `${bold('This project')}  ${dim(short(dirname(dirname(path))))}`,
    '',
    ...table([
      ['Start without', names([...left, ...tools])],
      ['Keep', names([...all.filter((one) => !left.includes(one)), ...TOOLS.filter(({ name }) => keep.includes(name))])],
      ...(shorter ? [['Skill list', `at most ${DESCRIPTION} characters for each description`]] : []),
      ...(helpersOnly
        ? [['Cache', 'text is kept ready for five minutes, not an hour: cheaper for helpers, dearer after a break of yours']]
        : []),
      ['Written to', `${short(path)}, for you alone; keep it out of git`]
    ]),
    ''
  ]
  if (!apply) {
    return [
      ...shown,
      bold('Nothing is changed yet.'),
      ...table([
        [`usagewise tune --here${typed({ keep, fullDescriptions, helpersOnly })} --apply`, 'does it'],
        ['usagewise tune --here --undo', 'puts it back']
      ])
    ].join('\n')
  }
  locked(() => turnOff('project', path, wanted))
  return [
    ...shown,
    `${bold('Done.')} New Claude Code chats and helpers here start with these settings.`,
    '  To put it back: usagewise tune --here --undo'
  ].join('\n')
}

/** Puts back only what tune changed, in the files it changed, and only where nobody has changed it since. `here`: this project's. */
export function undo({ here = false } = {}) {
  const only = here ? real(projectSettings()) : null
  if (!Object.keys(saved()).some((path) => !only || path === only)) {
    return `usagewise tune has not changed anything ${only ? 'in this project' : 'here'}.`
  }
  return locked(() => {
    const left = saved()
    let back = false
    const putBack = (path, { tool, created, link, ...changes }) => {
      if (tool === 'project' && !existsSync(dirname(dirname(path)))) {
        return `That project is gone, so there is nothing to put back: ${path}`
      }
      if ((created || tool === 'project') && !existsSync(path)) {
        return `Already gone: ${path}`
      }
      const before = settingsText(path)
      const after = backTo(changes, before, change(tool, before, changes, true, path).after)
      if (created && isEmpty(after)) {
        rmSync(path)
      } else if (after !== before) {
        replace(path, before, after)
      }
      back = true
      if (link && existsSync(link) && real(link) !== path) {
        // Some editors put a file in the place of the link, with what we changed in it.
        return `Put back: ${path}\n${putBack(real(link), { ...changes, tool, original: undefined })}`
      }
      return `Put back: ${path}`
    }
    const report = Object.entries(left)
      .filter(([path]) => !only || path === only)
      .map(([path, change]) => {
        if (!change.created && change.tool !== 'project' && !existsSync(path)) {
          // It may come back, for example with a dotfiles folder, so what we changed stays written down.
          return `Not there now: ${path}. If you deleted it, nothing is left to put back. If it comes back, run this again.`
        }
        try {
          const said = putBack(path, change)
          delete left[path]
          save(left)
          return said
        } catch (error) {
          const why = error.code ? `${path} cannot be read now (${error.code}).` : error.message
          return `Not put back: ${why} Run this again when that is solved.`
        }
      })
    return [...report, ...(back ? ['New chats start with these settings.'] : [])].join('\n')
  })
}
