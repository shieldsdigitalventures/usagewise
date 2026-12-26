// Which plugins and connectors are on, what they add, and which of them a job names.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeHome, codexHome } from './logs.mjs'

export const claudeSettings = () => join(claudeHome(), 'settings.json')
export const codexConfig = () => join(codexHome(), 'config.toml')
const claudeState = () => join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json')

/** A file's text, or '' when it is not there. */
export const text = (path) => {
  try {
    return readFileSync(path, 'utf8').replace('\uFEFF', '')
  } catch {
    return ''
  }
}

const json = (path) => {
  try {
    return JSON.parse(text(path)) ?? {}
  } catch {
    return {}
  }
}

// Parts that only do something when they are called, and manifest fields that do nothing.
const CALLED = ['skills', 'commands', 'agents']
const QUIET = new Set([
  ...['name', 'displayName', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords'],
  ...['category', 'tags', '$schema', 'dependencies', 'userConfig', 'interface', 'mcpServers', ...CALLED]
])
const ACTS_ALONE = [
  ...['hooks', '.lsp.json', 'output-styles', 'themes', 'monitors', 'bin', 'settings.json'],
  '.app.json' // Codex apps are called by an id, so their use cannot be seen in the logs
]

/** What one installed copy of a plugin is called in the logs, and whether it may act without being called. */
function parts(folder) {
  const has = (path) => existsSync(join(folder, path))
  const manifests = ['.claude-plugin', '.codex-plugin'].map((name) => json(join(folder, name, 'plugin.json')))
  const servers = manifests
    .flatMap(({ mcpServers = [] }) => mcpServers)
    .concat('.mcp.json')
    .map((from) => (typeof from === 'string' ? json(join(folder, from)) : from))
    .flatMap((from) => Object.keys(from.mcpServers ?? from))
  const callable = servers.length > 0 || CALLED.some((part) => has(part) || manifests.some((one) => one[part]))
  return {
    names: manifests.flatMap(({ name = [] }) => name),
    needs: manifests.flatMap(({ dependencies = [] }) => dependencies).map((one) => one?.name ?? one),
    servers,
    hooks: ['hooks/hooks.json', ...manifests.flatMap(({ hooks = [] }) => hooks)]
      .map((from) => (typeof from === 'string' ? text(join(folder, from)) : JSON.stringify(from)))
      .join('\n'),
    alone: !callable || ACTS_ALONE.some(has) || manifests.some((one) => Object.keys(one).some((key) => !QUIET.has(key)))
  }
}

/** `alone` is also true when the plugin's folder is missing, because then nothing is known about it. */
function plugin(id, folders) {
  const at = id.lastIndexOf('@')
  const name = id.slice(0, at)
  const found = folders.filter((folder) => existsSync(folder))
  const known = found.map(parts)
  return {
    id,
    name,
    market: id.slice(at + 1),
    names: [...new Set([name, ...known.flatMap(({ names }) => names)])],
    needs: known.flatMap(({ needs }) => needs),
    servers: known.flatMap(({ servers }) => servers),
    hooks: known.map(({ hooks }) => hooks).join('\n'),
    folders: found,
    installed: Math.max(0, ...found.map((folder) => statSync(folder).ctimeMs)), // an update gets a new folder
    alone: known.length === 0 || known.some(({ alone }) => alone)
  }
}

/** The plugins that are on for this user; with `project` as that project sets them. */
export function claudePlugins(project) {
  const { plugins = {} } = json(join(claudeHome(), 'plugins', 'installed_plugins.json'))
  const more = project ? ['settings.json', 'settings.local.json'].map((name) => join(project, '.claude', name)) : []
  return Object.entries(Object.assign({}, ...[claudeSettings(), ...more].map((path) => json(path).enabledPlugins)))
    .filter(([, on]) => on === true)
    .map(([id]) => {
      const copies = [plugins[id] ?? []].flat()
      return plugin(
        id,
        copies.map(({ installPath }) => installPath ?? '')
      )
    })
}

const CONNECTOR = 'claude.ai '
export const isConnector = ({ name }) => name.startsWith(CONNECTOR)

/** A server's name the way Claude Code writes it in the names of its tools. */
export function inTools(server) {
  const plain = server.replace(/[^\w-]/g, '_')
  return isConnector({ name: server }) ? plain.replace(/_+/g, '_').replace(/^_|_$/g, '') : plain
}

/** `kept` with every plugin that one of them needs: Claude Code does not load a plugin when one it needs is off. */
export function withNeeds(kept, all) {
  const more = all.filter(
    (one) => !kept.includes(one) && kept.some(({ needs = [] }) => needs.includes(one.id) || needs.includes(one.name))
  )
  return more.length ? withNeeds([...kept, ...more], all) : kept
}

/** The connectors of the user's claude.ai account and the servers they added themselves, as far as they are on; with `project` its own too. */
export function claudeServers(project) {
  const { claudeAiMcpEverConnected: connectors = [], mcpServers = {}, projects = {} } = json(claudeState())
  const here = project ? { ...json(join(project, '.mcp.json')).mcpServers, ...projects[project]?.mcpServers } : {}
  const { disableClaudeAiConnectors: none, deniedMcpServers: denied = [] } = json(claudeSettings())
  const { disabledMcpjsonServers: refused = [] } = project ? json(join(project, '.claude', 'settings.local.json')) : {}
  refused.forEach((name) => delete here[name])
  return [...(none ? [] : connectors), ...Object.keys({ ...mcpServers, ...here })]
    .filter((name) => !denied.some(({ serverName }) => serverName === name))
    .map((name) => ({ id: name, name, server: true, names: [], servers: [name], hooks: '', alone: false }))
}

export function codexPlugins() {
  return [...tables(text(codexConfig())).matchAll(CODEX_PLUGIN)].map(([, , id]) => {
    const versions = join(codexHome(), 'plugins', 'cache', id.slice(id.lastIndexOf('@') + 1), id.slice(0, id.lastIndexOf('@')))
    const newest = existsSync(versions) ? readdirSync(versions).toSorted().at(-1) : undefined
    return plugin(id, newest ? [join(versions, newest)] : [])
  })
}

const PARTS = /"""(?:\\[^]|[^\\])*?"""|'''[^]*?'''|"(?:\\.|[^"\\\n])*"|'[^'\n]*'|#[^\n]*|=[ \t]*\[|[^]/g

/** config.toml with blanks for all that only looks like a table: texts over several lines, and lists. Every other sign keeps its place. */
export function tables(toml) {
  let depth = 0
  return toml.replace(PARTS, (part) => {
    const blank = depth > 0 || /^(?:"""|''')/.test(part)
    if (depth > 0) {
      depth += { '[': 1, ']': -1 }[part] ?? (/^=.*\[$/.test(part) ? 1 : 0)
    } else if (/^=[ \t]*\[$/.test(part)) {
      depth = 1
    }
    return blank ? part.replace(/[^\r\n]/g, ' ') : part
  })
}

/** One plugin's table in config.toml, up to its `enabled = true`. */
export const CODEX_PLUGIN = /^(\[plugins\."([^"\n]+)"\](?:(?!\n[ \t]*\[)[^])*?\nenabled[ \t]*=[ \t]*)true\b/gm

const words = (value) =>
  ` ${value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `

/** Whether a job's text names the plugin: "ui ux pro max" and "ui-ux-pro-max:design" both name ui-ux-pro-max. */
export const names = (job, name) => words(job).includes(words(name))

/** Stops at a name that is not turned on, so a typing mistake is not taken for "done". */
export function mustBeOn(asked, plugins) {
  const wrong = asked.filter((one) => !plugins.some(({ id, name }) => one === id || one === name))
  if (wrong.length > 0) {
    const on = [...new Set(plugins.map(({ name }) => name))].join(', ')
    throw new Error(`No plugin or connector called ${wrong.join(' or ')} is turned on. These are: ${on || 'none'}.`)
  }
}
