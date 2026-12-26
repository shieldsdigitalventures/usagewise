import { main } from '../src/cli.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { claudePlugins, mustBeOn, names, withNeeds } from '../src/plugins.mjs'
import { plan } from '../src/run.mjs'
import { DESCRIPTION, helperSettings, tune, tuneHere, undo } from '../src/tune.mjs'

const file = (path, text) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

const codexSkills = '### Available skills\n- used:one: (file: r1/one)\n- idle:one: (file: r2/one)\n- hooked:one: (file: r3/one)'

/** A Claude Code and a Codex home with three plugins each and 25 chats, in which only "used" was called. */
function computer(chats = 25) {
  const root = mkdtempSync(join(tmpdir(), 'tune-'))
  const claude = join(root, 'claude')
  const codex = join(root, 'codex')
  Object.assign(process.env, { CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, USAGEWISE_HOME: join(root, 'usagewise') })
  const plugins = {}
  for (const name of ['used', 'idle', 'hooked']) {
    for (const folder of [join(claude, 'plugins/cache/shop', name, '1.0.0'), join(codex, 'plugins/cache/shop', name, '1.0.0')]) {
      file(join(folder, 'skills/one/SKILL.md'), '---\nname: one\n---\n')
      if (name === 'hooked') file(join(folder, 'hooks/hooks.json'), '{}')
    }
    plugins[`${name}@shop`] = [{ installPath: join(claude, 'plugins/cache/shop', name, '1.0.0') }]
  }
  file(join(claude, 'plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins }))
  const settings = `${JSON.stringify({ theme: 'dark', enabledPlugins: { 'used@shop': true, 'idle@shop': true, 'hooked@shop': true, 'gone@shop': false } }, null, 2)}\n`
  file(join(claude, 'settings.json'), settings)
  const config = `model = "x"\n\n${['used', 'idle', 'hooked'].map((name) => `[plugins."${name}@shop"]\nenabled = true\n`).join('\n')}\n[tui]\nenabled = true\n`
  file(join(codex, 'config.toml'), config)
  for (let i = 0; i < chats; i += 1) {
    const call = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'used:one' } }] } }
    const list = {
      type: 'attachment',
      attachment: { type: 'skill_listing', names: ['used:one', 'idle:one', 'hooked:one', 'hooked:two'] }
    }
    file(join(claude, 'projects/p', `${i}.jsonl`), `${JSON.stringify(list)}\n${JSON.stringify(call)}\n`)
    const skills = {
      type: 'response_item',
      payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: codexSkills }] }
    }
    const read = {
      type: 'response_item',
      payload: { type: 'function_call', arguments: 'cat /x/plugins/cache/shop/used/1.0.0/skills/one/SKILL.md' }
    }
    file(join(codex, 'sessions/2026/01/01', `${i}.jsonl`), `${JSON.stringify(skills)}\n${JSON.stringify(read)}\n`)
  }
  return { claude: join(claude, 'settings.json'), codex: join(codex, 'config.toml'), settings, config, root }
}

/** What tune says about one part: the heading it stands under, its tokens and why. */
function said(shown, name) {
  let heading
  for (const line of shown.split('\n')) {
    const [first, tokens, why] = line.trim().split(/ {3,}/)
    if (tokens === 'Tokens a chat') {
      heading = first
    } else if (first === name) {
      return `${heading}, ${tokens}: ${why}`
    }
  }
}

test('tune shows its plan and changes nothing until it is told to', async () => {
  const { claude, codex, settings, config } = computer()
  const shown = await tune({})
  assert.match(said(shown, 'idle'), /^Turn off, .*: not used in the last 30 days, in 25 chats$/)
  assert.match(said(shown, 'used'), /^Keep, .*: used 25 times$/)
  assert.match(said(shown, 'hooked'), /^Not used, but left on, .*: it may also work by itself$/)
  assert.match(shown, /To turn off one that was left on: --off <name>/)
  assert.match(shown, /Nothing is changed yet/)
  assert.equal(readFileSync(claude, 'utf8'), settings)
  assert.equal(readFileSync(codex, 'utf8'), config)
})

test('tune --apply turns off only what was never used, and --undo restores both files exactly', async () => {
  const { claude, codex, settings, config } = computer()
  const mode = statSync(claude).mode
  await tune({ apply: true })
  const changed = JSON.parse(readFileSync(claude, 'utf8'))
  assert.deepEqual(changed.enabledPlugins, { 'used@shop': true, 'idle@shop': false, 'hooked@shop': true, 'gone@shop': false })
  assert.equal(changed.skillListingMaxDescChars, 120)
  assert.equal(
    readFileSync(codex, 'utf8'),
    config.replace('[plugins."idle@shop"]\nenabled = true', '[plugins."idle@shop"]\nenabled = false')
  )
  assert.match(await tune({}), /Nothing to change/)
  await tune({ apply: true, off: ['hooked'] }) // a second round must not forget the first
  undo()
  assert.equal(readFileSync(claude, 'utf8'), settings)
  assert.equal(readFileSync(codex, 'utf8'), config)
  assert.equal(statSync(claude).mode, mode)
  assert.match(undo(), /has not changed anything/)
})

/** Adds two connectors and a server of the user's own to every chat; only the server was called. */
function connected() {
  const made = computer()
  const { root } = made
  file(
    join(root, 'claude/.claude.json'),
    JSON.stringify({
      claudeAiMcpEverConnected: ['claude.ai Mail Box', 'claude.ai Old'],
      mcpServers: { charts: { env: { KEY: 'secret' } } }
    })
  )
  for (let i = 0; i < 25; i += 1) {
    const attach = (attachment) => ({ type: 'attachment', attachment })
    chat(
      root,
      i,
      attach({
        type: 'skill_listing',
        names: ['used:one', 'idle:one'],
        content: `- used:one: a\n- idle:one: ${'b'.repeat(788)}`
      }),
      attach({ type: 'deferred_tools_delta', addedNames: ['Monitor', 'mcp__claude_ai_Mail_Box__send', 'mcp__charts__draw'] }),
      attach({ type: 'mcp_instructions_delta', addedNames: ['claude.ai Mail Box'], addedBlocks: ['m'.repeat(1_171)] }),
      attach({ type: 'mcp_instructions_delta', addedNames: ['claude.ai Mail Box'], addedBlocks: ['m'.repeat(1_171)] }), // after a shortening
      call('Skill', { skill: 'used:one' }),
      call('mcp__charts__draw')
    )
  }
  return made
}

test('tune finds connectors nobody used, says what each part adds, and undo brings them back', async () => {
  const { claude, settings } = connected()
  const shown = await tune({})
  assert.equal(said(shown, 'claude.ai Mail Box'), 'Turn off, 300: not used in the last 30 days, in 25 chats')
  assert.equal(said(shown, 'idle'), 'Turn off, 200: not used in the last 30 days, in 25 chats')
  assert.match(said(shown, 'charts'), /^Keep, .*: used 25 times$/)
  assert.match(shown, /A new chat would start about 5,800 tokens smaller/)
  assert.ok(!shown.includes('claude.ai Old')) // not in any chat, so there is nothing to turn off
  assert.ok(!shown.includes('secret'))
  await tune({ apply: true })
  assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')).deniedMcpServers, [{ serverName: 'claude.ai Mail Box' }])
  assert.match(await tune({}), /Nothing to change/)
  undo()
  assert.equal(readFileSync(claude, 'utf8'), settings)
  assert.equal(said(await tune({ keep: ['claude.ai Mail Box'] }), 'claude.ai Mail Box'), 'Keep, 300: you said so')
})

test('undo leaves servers the user blocked', async () => {
  const { claude, settings } = connected()
  const mine = `${JSON.stringify({ ...JSON.parse(settings), deniedMcpServers: [{ serverName: 'mine' }, { serverUrl: 'https://x/*' }] }, null, 2)}\n`
  writeFileSync(claude, mine)
  await tune({ apply: true })
  assert.equal(JSON.parse(readFileSync(claude, 'utf8')).deniedMcpServers.length, 3)
  undo()
  assert.equal(readFileSync(claude, 'utf8'), mine)
})

test('what a plugin says at the start of a chat counts as its own', async () => {
  const { root } = computer()
  const command = '"${CLAUDE_PLUGIN_ROOT}/hooks/start" now'
  const hooks = { hooks: { SessionStart: [{ hooks: [{ type: 'command', command, statusMessage: 'Loading' }] }] } }
  file(join(root, 'claude/plugins/cache/shop/hooked/1.0.0/hooks/hooks.json'), JSON.stringify(hooks))
  const hook = (more) => ({
    type: 'attachment',
    attachment: { type: 'hook_success', hookEvent: 'SessionStart', content: '', ...more }
  })
  for (let i = 0; i < 25; i += 1) {
    const stdout = JSON.stringify({ hookSpecificOutput: { additionalContext: 'x'.repeat(4_000) } })
    chat(
      root,
      i,
      hook({ command, stdout }),
      hook({ command: 'Loading', content: 'y'.repeat(2_000), stdout: 'y' }),
      hook({ command: 'other', content: 'z' })
    )
  }
  assert.equal(said(await tune({}), 'hooked'), 'Not used, but left on, 1,500: it may also work by itself')
})

test('undo leaves what the user changed afterwards', async () => {
  const { claude } = computer()
  await tune({ apply: true })
  const mine = JSON.parse(readFileSync(claude, 'utf8'))
  Object.assign(mine, { skillListingMaxDescChars: 300, theme: 'light' })
  writeFileSync(claude, JSON.stringify(mine))
  undo()
  const after = JSON.parse(readFileSync(claude, 'utf8'))
  assert.equal(after.skillListingMaxDescChars, 300)
  assert.equal(after.theme, 'light')
  assert.equal(after.enabledPlugins['idle@shop'], true)
})

test('few chats prove nothing, --keep wins, and a broken settings file is left alone', async () => {
  computer(3)
  assert.match(said(await tune({}), 'idle'), /^Not used, but left on, .*: it was loaded in only 3 chats, too few to tell$/)
  const { claude } = computer()
  assert.match(said(await tune({ keep: ['idle'] }), 'idle'), /^Keep, .*: you said so$/)
  writeFileSync(claude, '{ "theme": ')
  await assert.rejects(tune({ apply: true }), /not valid JSON/)
  assert.equal(readFileSync(claude, 'utf8'), '{ "theme": ')
})

const idle = (root) => join(root, 'claude/plugins/cache/shop/idle/1.0.0')
const chat = (root, i, ...rows) =>
  file(join(root, 'claude/projects/p', `${i}.jsonl`), rows.map((row) => `${JSON.stringify(row)}\n`).join(''))
const call = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })

test('a plugin counts as used under its own name, and once per call', async () => {
  const { root } = computer()
  file(join(idle(root), '.claude-plugin/plugin.json'), '{ "name": "idle-tools" }')
  const used = call('Skill', { skill: 'idle-tools:one' })
  chat(root, 1, used, { ...used, type: 'api-request-blob' })
  assert.match(said((await tune({})).split('Codex  ')[0], 'idle'), /^Keep, .*: used once$/)
})

test('a Codex plugin counts as used by its tools, however the log writes them', async () => {
  for (const payload of [
    { type: 'custom_tool_call', name: 'exec', input: 'await tools.mcp__page_finder__search({})' },
    { type: 'function_call', name: 'search', namespace: 'mcp__page_finder' },
    { type: 'function_call', name: 'mcp__page-finder__search' },
    { type: 'function_call', arguments: 'type C:\\Users\\me\\.codex\\plugins\\cache\\shop\\idle\\1.0.0\\skills\\one\\SKILL.md' }
  ]) {
    const { root } = computer()
    file(join(root, 'codex/plugins/cache/shop/idle/1.0.0/.mcp.json'), '{ "mcpServers": { "page-finder": {} } }')
    file(join(root, 'codex/sessions/2026/01/01/1.jsonl'), `${JSON.stringify({ type: 'response_item', payload })}\n`)
    assert.match(said((await tune({})).split('Codex  ')[1], 'idle'), /^Keep, .*: used once$/)
  }
})

test('chats that did not load the plugin, and helpers, prove nothing', async () => {
  const { root } = computer(3)
  for (let i = 0; i < 30; i += 1) {
    chat(root, `run-${i}`, call('Read')) // like usagewise run, which lists no skills
    chat(root, `before-${i}`, { type: 'attachment', attachment: { type: 'skill_listing', names: ['used:one'] } })
    chat(root, `chat/subagents/${i}`, { type: 'attachment', attachment: { type: 'skill_listing', names: ['idle:one'] } })
  }
  assert.match(said(await tune({}), 'idle'), /^Not used, but left on, .*: it was loaded in only 3 chats/)
})

test('a plugin with a part that may work by itself is kept', () => {
  const { root } = computer()
  const alone = () => claudePlugins().find(({ name }) => name === 'idle').alone
  assert.equal(alone(), false)
  mkdirSync(join(idle(root), 'monitors'))
  assert.equal(alone(), true)
  rmSync(join(idle(root), 'monitors'), { recursive: true })
  file(join(idle(root), '.claude-plugin/plugin.json'), '{ "name": "idle", "somethingNew": {} }')
  assert.equal(alone(), true)
})

test('a setting saved while tune reads the logs is not lost', async () => {
  const { claude } = computer()
  const tuning = tune({ apply: true })
  const mine = JSON.parse(readFileSync(claude, 'utf8'))
  writeFileSync(claude, JSON.stringify({ ...mine, permissions: { deny: ['Read(.env)'] } }, null, 4))
  await tuning
  const after = readFileSync(claude, 'utf8')
  assert.deepEqual(JSON.parse(after).permissions, { deny: ['Read(.env)', ...BUILT_IN] })
  assert.equal(JSON.parse(after).enabledPlugins['idle@shop'], false)
  assert.match(after, /^\{\n {4}"theme"/) // and the file keeps its layout
})

test('two runs at once both count', async () => {
  const { claude, settings } = computer()
  await Promise.all([tune({ apply: true }), tune({ apply: true, off: ['used'] })])
  const { enabledPlugins } = JSON.parse(readFileSync(claude, 'utf8'))
  assert.deepEqual([enabledPlugins['idle@shop'], enabledPlugins['used@shop']], [false, false])
  undo()
  assert.equal(readFileSync(claude, 'utf8'), settings)
})

test('tune changes and records only what is still on when it writes', async () => {
  const { claude, settings } = computer()
  const tuning = tune({ apply: true, off: ['hooked'] })
  const mine = JSON.parse(settings)
  delete mine.enabledPlugins['idle@shop']
  mine.enabledPlugins['hooked@shop'] = false
  writeFileSync(claude, JSON.stringify(mine))
  await tuning
  assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')).enabledPlugins, mine.enabledPlugins)
  undo()
  assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')).enabledPlugins, mine.enabledPlugins)
  const other = computer()
  const again = tune({ apply: true })
  writeFileSync(other.claude, '{}')
  await again // no plugins left to turn off is not an error
})

test(
  'a run that is stopped halfway can be undone',
  { skip: process.platform === 'win32' || process.getuid() === 0 },
  async () => {
    const { claude, codex, settings, config, root } = computer()
    chmodSync(join(root, 'codex'), 0o500)
    await assert.rejects(tune({ apply: true }), /config\.toml could not be changed.*--undo/)
    assert.equal(JSON.parse(readFileSync(claude, 'utf8')).enabledPlugins['idle@shop'], false)
    chmodSync(join(root, 'codex'), 0o700)
    undo()
    assert.equal(readFileSync(claude, 'utf8'), settings)
    assert.equal(readFileSync(codex, 'utf8'), config)
    assert.match(undo(), /has not changed anything/)
  }
)

test('undo waits for a settings file that is missing for a while', async () => {
  const { claude, codex, settings, config } = computer()
  await tune({ apply: true })
  renameSync(codex, `${codex}.away`)
  assert.match(undo(), /Put back: .*settings\.json\nNot there now: .*config\.toml/)
  assert.equal(readFileSync(claude, 'utf8'), settings)
  renameSync(`${codex}.away`, codex)
  undo()
  assert.equal(readFileSync(codex, 'utf8'), config)
})

test('undo puts back the files that were changed, not those of another profile', async () => {
  const one = computer()
  await tune({ apply: true })
  const notes = process.env.USAGEWISE_HOME
  const two = computer()
  process.env.USAGEWISE_HOME = notes
  const mine = two.settings.replace('"idle@shop": true', '"idle@shop": false')
  writeFileSync(two.claude, mine)
  undo()
  assert.equal(readFileSync(two.claude, 'utf8'), mine)
  assert.equal(readFileSync(one.claude, 'utf8'), one.settings)
  assert.equal(readFileSync(one.codex, 'utf8'), one.config)
})

test('a lock stops a second run and says where it is', async () => {
  const { root, claude, settings } = computer()
  file(join(root, 'usagewise/tune.lock'), '')
  await assert.rejects(tune({ apply: true }), /If none is, delete .*tune\.lock/)
  assert.equal(readFileSync(claude, 'utf8'), settings)
})

test('the skill list stays as it is when the user says so or chose a length', async () => {
  const { claude } = computer()
  await tune({ apply: true, fullDescriptions: true })
  const settings = JSON.parse(readFileSync(claude, 'utf8'))
  assert.equal(settings.skillListingMaxDescChars, undefined)
  writeFileSync(claude, JSON.stringify({ ...settings, skillListingMaxDescChars: 900 }))
  assert.match(await tune({}), /Nothing to change/)
})

const BUILT_IN = ['Workflow', 'ScheduleWakeup', 'ReportFindings', 'ListAgents']

/** Runs `work` inside a new git project, then goes back. */
function inProject(root, work) {
  const before = process.cwd()
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'project-')))
  const git = (...args) => spawnSync('git', ['-C', project, '-c', 'user.name=x', '-c', 'user.email=x@x', ...args])
  git('init', '-q')
  git('commit', '-q', '--allow-empty', '-m', 'x')
  git('worktree', 'add', '-q', join(root, 'worktree'))
  process.chdir(project)
  try {
    work(join(project, '.claude/settings.local.json'))
  } finally {
    process.chdir(before)
  }
}

test(
  'tune --here lets one project keep only what it needs, from its worktrees too, and undo removes the file',
  { skip: Boolean(spawnSync('git', ['--version']).error) },
  () => {
    const { root, claude, settings } = computer()
    inProject(root, (path) => {
      assert.match(
        tuneHere({ keep: ['used'] }),
        /Start without {3}idle, hooked, Workflow, ScheduleWakeup, ReportFindings, ListAgents\n {2}Keep {12}used\n[^]*Nothing is changed yet/
      )
      assert.equal(existsSync(path), false)
      process.chdir(join(root, 'worktree'))
      tuneHere({ keep: ['used'], apply: true })
      assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
        skillListingMaxDescChars: 120,
        disableClaudeAiConnectors: true,
        permissions: { deny: BUILT_IN },
        enabledPlugins: { 'idle@shop': false, 'hooked@shop': false }
      })
      assert.equal(readFileSync(claude, 'utf8'), settings)
      undo()
      assert.equal(existsSync(path), false)
      assert.throws(() => tuneHere({ off: ['idle'] }), /--off is not needed/)
    })
  }
)

test('tune --here keeps a connector on request, and gives helpers the cheaper cache only when asked', () => {
  const { root } = connected()
  inProject(root, (path) => {
    assert.match(tuneHere({ keep: ['claude.ai Mail Box', 'used'] }), /Keep {12}used, claude\.ai Mail Box/)
    tuneHere({ keep: ['claude.ai Mail Box', 'used'], apply: true })
    const one = JSON.parse(readFileSync(path, 'utf8'))
    assert.equal(one.disableClaudeAiConnectors, undefined)
    assert.deepEqual(one.deniedMcpServers, [{ serverName: 'claude.ai Old' }, { serverName: 'charts' }])
    assert.equal(one.promptCacheTtl, undefined)
    undo()
    tuneHere({ helpersOnly: true, apply: true })
    const two = JSON.parse(readFileSync(path, 'utf8'))
    assert.deepEqual([two.promptCacheTtl, two.disableClaudeAiConnectors], ['5m', true])
    assert.deepEqual(two.deniedMcpServers, [{ serverName: 'charts' }])
    undo()
    assert.equal(existsSync(path), false)
  })
})

test('tune --here leaves what the project file already says', () => {
  const { root } = computer()
  inProject(root, (path) => {
    const mine = `${JSON.stringify({ permissions: { allow: ['Bash(npm test)'] }, enabledPlugins: { 'idle@shop': true } }, null, 2)}\n`
    file(path, mine)
    tuneHere({ apply: true, fullDescriptions: true })
    const { enabledPlugins, permissions } = JSON.parse(readFileSync(path, 'utf8'))
    assert.deepEqual(enabledPlugins, { 'idle@shop': true, 'used@shop': false, 'hooked@shop': false })
    assert.deepEqual(permissions, { allow: ['Bash(npm test)'], deny: BUILT_IN })
    undo()
    assert.equal(readFileSync(path, 'utf8'), mine)
    writeFileSync(path, '{ oops')
    assert.throws(() => tuneHere({ apply: true }), /settings\.local\.json is not valid JSON/)
    assert.equal(readFileSync(path, 'utf8'), '{ oops')
  })
})

test('a mistyped plugin name stops it', async () => {
  computer()
  await assert.rejects(
    tune({ apply: true, off: ['idel'] }),
    /No plugin or connector called idel is turned on. These are: used, idle, hooked/
  )
  assert.doesNotThrow(() => mustBeOn(['idle@shop', 'used'], claudePlugins()))
})

const plugins = [
  { id: 'ui-ux-pro-max@a', name: 'ui-ux-pro-max' },
  { id: 'supabase@b', name: 'supabase' }
]

test('a job names a plugin the way people write it', () => {
  assert.ok(names('Use UI UX Pro Max for this', 'ui-ux-pro-max'))
  assert.ok(names('ask supabase, then stop', 'supabase'))
  assert.ok(!names('improvements only', 'improve'))
})

test('run loads only what the job names, and the user has the last word', () => {
  const bare = plan('claude', 'Fix the login test', { plugins, extra: ['--model', 'haiku'] })
  assert.equal(bare.args[bare.args.indexOf('--tools') + 1], 'Bash,Read,Edit,Write')
  assert.deepEqual(JSON.parse(bare.args[bare.args.indexOf('--settings') + 1]).enabledPlugins, {
    'ui-ux-pro-max@a': false,
    'supabase@b': false
  })
  assert.ok(bare.args.includes('--strict-mcp-config'))
  assert.deepEqual(bare.args.slice(-4), ['--model', 'haiku', '--', 'Fix the login test'])
  const named = plan('claude', 'Check the tables', { plugins, wanted: ['supabase'] })
  assert.deepEqual(JSON.parse(named.args[named.args.indexOf('--settings') + 1]).enabledPlugins, { 'ui-ux-pro-max@a': false })
  assert.match(named.args[named.args.indexOf('--tools') + 1], /Skill/)
  assert.ok(!named.args.includes('--strict-mcp-config'))
  assert.equal(plan('claude', 'Use the Gmail connector', { plugins }).env.ENABLE_CLAUDEAI_MCP_SERVERS, undefined)
})

test('for Codex it is all plugins or none', () => {
  assert.ok(plan('codex', 'Fix the login test', { plugins }).args.includes('plugins'))
  assert.deepEqual(plan('codex', 'Ask supabase', { plugins }).args, ['exec', '--', 'Ask supabase'])
})

/** Puts something in the user's own Claude Code settings. */
const settle = (path, more) =>
  writeFileSync(path, `${JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), ...more }, null, 2)}\n`)
const listed = (...addedNames) => ({ type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames } })
const claudePart = async (options = {}) => (await tune(options)).split('Codex  ')[0]

test('a connector counts as used whatever signs its name has', async () => {
  const { root } = computer()
  const connectors = ['claude.ai Mail (Work)', 'claude.ai Q&A: Docs', 'claude.ai Mail Box']
  file(join(root, 'claude/.claude.json'), JSON.stringify({ claudeAiMcpEverConnected: connectors }))
  const tools = ['mcp__claude_ai_Mail_Work__send', 'mcp__claude_ai_Q_A_Docs__find', 'mcp__claude_ai_Mail_Box__send']
  for (let i = 0; i < 25; i += 1) {
    chat(root, i, listed(...tools), ...tools.map((tool) => call(tool)))
  }
  const shown = await tune({})
  for (const name of connectors) {
    assert.match(said(shown, name) ?? '', /^Keep, .*: used 25 times$/, name)
  }
})

test('a plugin that a used one needs stays on', async () => {
  const { root } = computer()
  const manifest = join(root, 'claude/plugins/cache/shop/used/1.0.0/.claude-plugin/plugin.json')
  for (const one of ['idle', 'idle@shop', { name: 'idle', version: '1' }]) {
    file(manifest, JSON.stringify({ name: 'used', dependencies: [one] }))
    assert.match(said(await claudePart(), 'idle'), /^Keep, .*: not used in the last 30 days, but a plugin you keep needs it$/)
  }
  assert.match(said(await claudePart({ off: ['idle'] }), 'idle'), /^Turn off, .*: you said so$/)
  inProject(root, () =>
    assert.match(tuneHere({ keep: ['used'] }), /Start without {3}hooked, Workflow, .*\n {2}Keep {12}used, idle\n/)
  )
  const { args } = plan('claude', 'Do it', { plugins: claudePlugins(), wanted: ['used'] })
  assert.deepEqual(JSON.parse(args[args.indexOf('--settings') + 1]).enabledPlugins, { 'hooked@shop': false })
})

test('a Codex skill that the user names with $ counts as used', async () => {
  const { root } = computer()
  const text = '<skill>\n<name>idle:one</name>\n<path>/x/plugins/cache/shop/idle/1.0.0/skills/one/SKILL.md</path>\n</skill>'
  const row = { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }
  file(join(root, 'codex/sessions/2026/01/01/1.jsonl'), `${JSON.stringify(row)}\n`)
  assert.match(said((await tune({})).split('Codex  ')[1], 'idle'), /^Keep, .*: used once$/)
})

test('a server read as a resource, or named in the settings, is kept', async () => {
  const wiki = () => {
    const made = computer()
    file(join(made.root, 'claude/.claude.json'), '{ "mcpServers": { "wiki": {} } }')
    for (let i = 0; i < 25; i += 1) {
      chat(made.root, i, listed('mcp__wiki__find'))
    }
    return made
  }
  const read = wiki()
  assert.match(said(await tune({}), 'wiki'), /^Turn off, .*: not used/)
  chat(read.root, 1, listed('mcp__wiki__find'), call('ReadMcpResourceTool', { server: 'wiki', uri: 'a' }))
  assert.match(said(await tune({}), 'wiki'), /^Keep, .*: used once$/)
  settle(wiki().claude, { hooks: { Stop: [{ hooks: [{ type: 'mcp_tool', server: 'wiki', tool: 'log' }] }] } })
  assert.match(said(await tune({}), 'wiki'), /^Keep, .*: your settings name it$/)
  settle(computer().claude, { agent: 'idle:one' })
  assert.match(said(await claudePart(), 'idle'), /^Keep, .*: your settings name it$/)
})

test('tune works before there is a settings file', async () => {
  const { claude, root } = connected()
  rmSync(claude)
  rmSync(join(root, 'codex/config.toml'))
  await tune({ apply: true })
  assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')), { deniedMcpServers: [{ serverName: 'claude.ai Mail Box' }] })
  undo()
  assert.equal(existsSync(claude), false)
})

test('undo keeps the line endings of the file', async () => {
  const { claude, settings } = computer()
  const windows = settings.replaceAll('\n', '\r\n')
  writeFileSync(claude, windows)
  await tune({ apply: true })
  undo()
  assert.equal(readFileSync(claude, 'utf8'), windows)
})

test('a second tune --here replaces the first', () => {
  const { root, claude } = connected()
  inProject(root, (path) => {
    tuneHere({ apply: true })
    tuneHere({ keep: ['idle', 'claude.ai Mail Box', 'charts', 'Workflow'], apply: true })
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
      skillListingMaxDescChars: 120,
      deniedMcpServers: [{ serverName: 'claude.ai Old' }],
      permissions: { deny: BUILT_IN.slice(1) },
      enabledPlugins: { 'used@shop': false, 'hooked@shop': false }
    })
    undo()
    assert.equal(existsSync(path), false)
    settle(claude, { skillListingMaxDescChars: 60 })
    tuneHere({ apply: true })
    assert.equal(JSON.parse(readFileSync(path, 'utf8')).skillListingMaxDescChars, undefined) // the user's 60 is shorter
  })
})

test('tune --here --undo leaves other projects and your own settings alone', async () => {
  const { root, claude, settings } = computer()
  await tune({ apply: true })
  let other
  inProject(root, (path) => {
    tuneHere({ apply: true })
    other = path
  })
  mkdirSync(join(root, 'two'))
  inProject(join(root, 'two'), (path) => {
    assert.match(undo({ here: true }), /has not changed anything in this project/)
    tuneHere({ apply: true })
    undo({ here: true })
    assert.equal(existsSync(path), false)
  })
  assert.ok(existsSync(other))
  assert.notEqual(readFileSync(claude, 'utf8'), settings)
  undo()
  assert.equal(existsSync(other), false)
  assert.equal(readFileSync(claude, 'utf8'), settings)
})

test('one file that cannot be put back does not stop the others', async () => {
  const { root, claude, settings } = computer()
  inProject(root, (path) => {
    tuneHere({ apply: true })
    writeFileSync(path, '{ oops')
  })
  await tune({ apply: true })
  assert.match(undo(), /Not put back: .*settings\.local\.json is not valid JSON[^]*Put back: .*settings\.json/)
  assert.equal(readFileSync(claude, 'utf8'), settings)
  assert.match(undo(), /Not put back/) // it is still remembered
  const gone = computer()
  inProject(gone.root, (path) => {
    tuneHere({ apply: true })
    process.chdir(gone.root)
    rmSync(join(path, '../..'), { recursive: true })
    assert.match(undo(), /That project is gone/)
    assert.match(undo(), /has not changed anything/)
  })
})

test('undo puts back every character, also of an odd file, and settings of its own [agents] part survive', () => {
  const { claude, codex } = computer(0)
  const odd = '{"env": {},\n   "theme":"dark"}'
  const agents = 'model = "x"\n\n[agents]' // no new line at the end
  file(claude, odd)
  file(codex, agents)
  helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' }, agents: { default_subagent_model: 'gpt-6.2-sol' } })
  assert.equal(readFileSync(codex, 'utf8'), `${agents}\ndefault_subagent_model = "gpt-6.2-sol"\n`)
  helperSettings()
  assert.deepEqual([readFileSync(claude, 'utf8'), readFileSync(codex, 'utf8')], [odd, agents])
  helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } })
  undo()
  assert.equal(readFileSync(claude, 'utf8'), odd)
})

test('a skill that is logged only by its folder counts as used', async () => {
  const { root } = computer()
  const text = `Base directory for this skill: ${join(root, 'claude/plugins/cache/shop/idle/1.0.0/skills/one')}\n\nDo it.`
  file(
    join(root, 'claude/projects/p/more.jsonl'),
    `${JSON.stringify({ type: 'user', isMeta: true, message: { content: [{ type: 'text', text }] } })}\n`
  )
  assert.match(said(await tune({}), 'idle'), /^Keep, .*: used once$/)
})

const effort = { agents: { default_subagent_reasoning_effort: 'high' } }
const ours = 'default_subagent_reasoning_effort = "high"'

test('an [agents] part written in another way is left alone', () => {
  const { codex } = computer()
  for (const text of [
    'agents = { max_threads = 4 }\n',
    'agents.max_threads = 4\n',
    '[ agents ]\nmax_threads = 4\n',
    '["agents"]\nmax_threads = 4\n'
  ]) {
    file(codex, text)
    assert.throws(() => helperSettings(effort), /left alone/, text)
    assert.equal(readFileSync(codex, 'utf8'), text)
  }
})

test('undo finds its own line after the file was edited, and never takes the same line of the user', () => {
  for (const [before, edit, after] of [
    ['a = 1\r\n', (text) => `${text}b = 2\r\n`, 'a = 1\r\n\r\n[agents]\r\nb = 2\r\n'],
    ['a = 1\n', (text) => text.replace(ours, `${ours} # note`), 'a = 1\n'],
    [`[profiles.a]\n${ours}\n`, (text) => `# mine\n${text}`, `# mine\n[profiles.a]\n${ours}\n`]
  ]) {
    const { codex } = computer()
    file(codex, before)
    helperSettings(effort)
    const changed = readFileSync(codex, 'utf8')
    assert.equal(changed.split(ours).length, before.split(ours).length + 1)
    assert.ok(!before.includes('\r\n') || !/[^\r]\n/.test(changed))
    file(codex, edit(changed))
    undo()
    assert.equal(readFileSync(codex, 'utf8').trimEnd(), after.trimEnd())
  }
})

test('undo turns a plugin on again although a list was added above its line', async () => {
  const { codex, config } = computer()
  await tune({ apply: true })
  const list = (text) => text.replace('[plugins."idle@shop"]\n', '[plugins."idle@shop"]\nskills = ["one"]\n')
  file(codex, list(readFileSync(codex, 'utf8')))
  undo()
  assert.equal(readFileSync(codex, 'utf8'), list(config))
})

test('a value the user set is reported, not called done', () => {
  const { claude } = computer()
  file(claude, JSON.stringify({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'low' } }))
  assert.deepEqual(helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'max' } }), ['CLAUDE_CODE_SUBAGENT_EFFORT'])
})

test('a file we made and the user deleted is no reason to get stuck', () => {
  const { claude } = computer()
  rmSync(claude)
  helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } })
  rmSync(claude)
  assert.match(undo(), /Already gone/)
  assert.match(undo(), /has not changed anything/)
})

test(
  'a read-only file and a link that leads nowhere are left alone',
  { skip: process.platform === 'win32' || process.getuid() === 0 },
  () => {
    const { claude, codex } = computer()
    chmodSync(claude, 0o444)
    assert.throws(() => helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } }), /could not be changed/)
    rmSync(codex)
    symlinkSync(join(tmpdir(), 'not-there-at-all'), codex)
    assert.throws(() => helperSettings(effort), /link to a file that is not there/)
  }
)

test('the command that is offered keeps what the user asked for', async () => {
  computer()
  assert.match(await tune({ keep: ['idle'], days: 60 }), /usagewise tune --keep idle --days 60 --apply/)
  assert.match(await tune({ off: ['hooked'], fullDescriptions: true }), /usagewise tune --off hooked --full-descriptions --apply/)
})

test(
  'a folder of settings that is a link, and a file that was not there, come back as they were',
  { skip: process.platform === 'win32' },
  () => {
    const { root, claude } = computer()
    rmSync(claude)
    renameSync(dirname(claude), join(root, 'dots'))
    symlinkSync(join(root, 'dots'), join(root, 'claude'))
    helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'max' } })
    assert.match(readFileSync(join(root, 'dots/settings.json'), 'utf8'), /max/)
    helperSettings()
    assert.ok(!existsSync(join(root, 'dots/settings.json')))
  }
)

test('a mark in front of a settings file, as Windows editors put it, stays and changes nothing', async () => {
  const { claude, codex, settings } = computer()
  writeFileSync(claude, `\uFEFF${settings}`)
  writeFileSync(codex, '\uFEFF[agents]\nmax_threads = 4\n')
  await tune({ apply: true })
  helperSettings({ agents: { default_subagent_model: 'gpt-6.2-sol' } })
  assert.equal(readFileSync(codex, 'utf8'), '\uFEFF[agents]\ndefault_subagent_model = "gpt-6.2-sol"\nmax_threads = 4\n')
  undo()
  assert.equal(readFileSync(claude, 'utf8'), `\uFEFF${settings}`)
  assert.equal(readFileSync(codex, 'utf8'), '\uFEFF[agents]\nmax_threads = 4\n')
})

test('what only looks like a table of Codex is left alone', async () => {
  const { codex } = computer()
  const list = '[agents]\nl = [\n  ["a"],\n]\ndefault_subagent_reasoning_effort = "low"\n'
  file(codex, list)
  assert.deepEqual(helperSettings({ agents: { default_subagent_reasoning_effort: 'high' } }), [
    'default_subagent_reasoning_effort'
  ])
  assert.equal(readFileSync(codex, 'utf8'), list)
  const text = 'x = """\n[agents]\n"""\n'
  file(codex, text)
  helperSettings({ agents: { default_subagent_reasoning_effort: 'high' } })
  assert.equal(readFileSync(codex, 'utf8'), `${text}\n[agents]\ndefault_subagent_reasoning_effort = "high"\n`)
  helperSettings()
  assert.equal(readFileSync(codex, 'utf8'), text)
  const odd = '[plugins."idle@shop"]\nnote = """\nenabled = true\n"""\n [mcp_servers.z]\nenabled = true\n'
  file(codex, odd)
  assert.match(await tune({}).catch(({ message }) => message), /./)
  await tune({ off: [], apply: true })
  assert.equal(readFileSync(codex, 'utf8'), odd)
})

test('a settings file in another encoding is left alone, bytes and all', async () => {
  const { claude } = computer()
  const bytes = Buffer.concat([
    Buffer.from('{ "enabledPlugins": { "idle@shop": true }, "name": "Jos'),
    Buffer.from([0xe9]),
    Buffer.from('" }')
  ])
  writeFileSync(claude, bytes)
  await assert.rejects(tune({ apply: true }), /not UTF-8/)
  assert.deepEqual(readFileSync(claude), bytes)
})

test(
  'undo also finds a file that took the place of the link',
  { skip: process.platform === 'win32' && 'links need rights' },
  async () => {
    const { claude, settings, root } = computer()
    const real = join(root, 'dotfiles.json')
    renameSync(claude, real)
    symlinkSync(real, claude)
    await tune({ apply: true })
    const changed = readFileSync(claude, 'utf8')
    rmSync(claude)
    writeFileSync(claude, changed)
    undo()
    assert.equal(readFileSync(real, 'utf8'), settings)
    assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')), JSON.parse(settings))
  }
)

test(
  'undo of the helpers also finds a file that took the place of the link, and one that is gone for now',
  { skip: process.platform === 'win32' && 'links need rights' },
  () => {
    const { claude, settings, root } = computer()
    const real = join(root, 'dotfiles.json')
    renameSync(claude, real)
    symlinkSync(real, claude)
    helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } })
    const changed = readFileSync(claude, 'utf8')
    assert.match(changed, /SUBAGENT_EFFORT/)
    rmSync(claude)
    writeFileSync(claude, changed)
    helperSettings()
    assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')), JSON.parse(settings))
    assert.equal(readFileSync(real, 'utf8'), settings)

    helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } })
    const away = readFileSync(claude)
    rmSync(claude)
    helperSettings()
    writeFileSync(claude, away)
    undo()
    assert.deepEqual(JSON.parse(readFileSync(claude, 'utf8')), JSON.parse(settings))
  }
)

test('a project file the user deleted is no reason to get stuck either', () => {
  computer()
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'tune-gone-')))
  const path = join(project, '.claude', 'settings.local.json')
  file(path, '{ "theme": "light" }')
  const before = process.cwd()
  process.chdir(project)
  try {
    tuneHere({ apply: true })
    rmSync(path)
    assert.match(undo({ here: true }), /Already gone/)
    assert.match(undo({ here: true }), /has not changed anything/)
  } finally {
    process.chdir(before)
  }
})

test('a change that could not be written leaves nothing to undo', { skip: process.getuid?.() === 0 }, () => {
  const { claude, settings } = computer()
  chmodSync(claude, 0o444)
  assert.throws(() => helperSettings({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'high' } }), /could not be changed/)
  chmodSync(claude, 0o644)
  assert.equal(readFileSync(claude, 'utf8'), settings)
  assert.match(undo(), /has not changed anything/)
})

test('tune --here refuses the home folder', () => {
  const { root } = computer()
  const before = { cwd: process.cwd(), HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  const folder = join(root, 'me')
  mkdirSync(folder)
  process.chdir(folder)
  process.env.HOME = process.env.USERPROFILE = folder
  try {
    assert.throws(() => tuneHere({}), /home folder/)
  } finally {
    process.chdir(before.cwd)
    for (const key of ['HOME', 'USERPROFILE']) {
      if (before[key] === undefined) delete process.env[key]
      else process.env[key] = before[key]
    }
  }
})

test('tune looks 30 days back unless told otherwise, and refuses an option it would ignore', async () => {
  computer()
  assert.match(await main(['tune']), /not used in the last 30 days/)
  await assert.rejects(main(['tune', '--careful']), /cannot be used with --careful/)
})

test('what a needed plugin needs is kept too', () => {
  const all = [
    { name: 'a', needs: ['b'] },
    { name: 'b', needs: ['c'] },
    { name: 'c', needs: [] }
  ]
  assert.deepEqual(withNeeds([all[0]], all), all)
})

test('tune turns off built-in tools nobody calls, and leaves used, kept, allowed and refused ones alone', async () => {
  const { claude: path, root, settings } = computer()
  const denied = () => JSON.parse(readFileSync(path, 'utf8')).permissions?.deny
  assert.match(await tune({}), /Workflow +2,100 +built in, not used/)
  assert.equal(readFileSync(path, 'utf8'), settings)
  await tune({ apply: true })
  assert.deepEqual(denied(), BUILT_IN)
  undo()
  assert.equal(readFileSync(path, 'utf8'), settings)

  const call = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Workflow', input: {} }] } }
  file(join(root, 'claude/projects/p/w.jsonl'), `${JSON.stringify(call)}\n`)
  const own = { ...JSON.parse(settings), permissions: { allow: ['ScheduleWakeup'], deny: ['WebFetch'] } }
  writeFileSync(path, JSON.stringify(own))
  await tune({ apply: true, keep: ['ListAgents'] })
  assert.deepEqual(denied(), ['WebFetch', 'ReportFindings'])
  assert.match(await tune({ keep: ['ListAgents'] }), /Nothing to change/)
  // What the user refuses later stays when ours goes.
  const now = JSON.parse(readFileSync(path, 'utf8'))
  now.permissions.deny.push('Monitor')
  writeFileSync(path, JSON.stringify(now))
  undo()
  assert.deepEqual(denied(), ['WebFetch', 'Monitor'])
})

test('a built-in tool stays when anything of the user names it, and --keep and --off have the last word', async () => {
  const { claude: path, root, settings } = computer(3)
  const config = join(root, 'claude')
  const own = JSON.parse(settings)
  const denied = async (more, choices) => {
    writeFileSync(path, JSON.stringify({ ...own, ...more }))
    await tune({ apply: true, keep: ['used', 'idle', 'hooked'], ...choices })
    const { deny } = JSON.parse(readFileSync(path, 'utf8')).permissions ?? {}
    undo()
    assert.equal(readFileSync(path, 'utf8'), JSON.stringify({ ...own, ...more }))
    return deny
  }
  const rest = BUILT_IN.slice(1)
  assert.match(await tune({}), /Workflow .*built in, and few people use it/) // 3 chats prove nothing
  assert.deepEqual(await denied({}), BUILT_IN)
  assert.deepEqual(await denied({ permissions: null }), BUILT_IN)
  for (const more of [
    { enableWorkflows: true },
    { ultracode: true },
    { env: { CLAUDE_CODE_DISABLE_WORKFLOWS: '1' } },
    { hooks: { PreToolUse: [{ matcher: 'Workflow', hooks: [] }] } }
  ]) {
    assert.deepEqual(await denied(more), rest, JSON.stringify(more))
  }
  assert.deepEqual(await denied({ permissions: { deny: ['Workflow(deploy)'] } }), ['Workflow(deploy)', ...rest])
  assert.equal(await denied({ permissions: { deny: 'WebFetch' } }), 'WebFetch')
  assert.deepEqual(await denied({ permissions: { allow: ['Workflow'] } }, { off: ['Workflow'] }), BUILT_IN)
  file(join(config, 'workflows/release.js'), '')
  file(join(config, 'agents/mine.md'), '---\ntools: ListAgents\n---\n')
  assert.deepEqual(await denied({}), ['ScheduleWakeup', 'ReportFindings'])
})

test('--keep brings a built-in tool back that tune turned off', async () => {
  const { claude: path, root, settings } = computer()
  await tune({ apply: true })
  inProject(root, () =>
    assert.throws(() => tuneHere({ keep: ['Workflow'] }), /Workflow is off in .*tune --keep Workflow --apply/)
  )
  await tune({ apply: true, keep: ['Workflow'] })
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).permissions.deny, BUILT_IN.slice(1))
  undo()
  assert.equal(readFileSync(path, 'utf8'), settings)
})

test('tune --here leaves a built-in tool that the project allows, and says what it keeps', () => {
  const { root } = computer()
  inProject(root, (path) => {
    file(join(path, '../settings.json'), JSON.stringify({ permissions: { allow: ['Workflow', 'ListAgents'] } }))
    assert.match(tuneHere({ keep: ['ScheduleWakeup'] }), /Keep .*ScheduleWakeup/)
    tuneHere({ apply: true })
    tuneHere({ apply: true })
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).permissions, { deny: ['ScheduleWakeup', 'ReportFindings'] })
    undo()
    assert.equal(existsSync(path), false)
  })
})

test('our own skill still says all it can do after tune has shortened the descriptions', () => {
  const skill = readFileSync(new URL('../skills/usagewise/SKILL.md', import.meta.url), 'utf8')
  assert.ok(/^description: (.*)$/m.exec(skill)[1].length <= DESCRIPTION)
})
