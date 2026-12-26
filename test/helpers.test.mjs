import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { choose, inWorkflow, kindOf, lastEffort } from '../src/choose.mjs'

const root = mkdtempSync(join(tmpdir(), 'helpers-'))
const env = {
  ...process.env,
  USAGEWISE_HOME: join(root, 'notes'),
  CLAUDE_CONFIG_DIR: join(root, 'claude'),
  CODEX_HOME: join(root, 'codex'),
  CLAUDE_PROJECT_DIR: root
}
const put = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}
const skill = (path, text) => put(`${path}/SKILL.md`, `---\nname: x\ndescription: Use when needed.\n---\n\n${text}\n`)
put('claude/settings.json', JSON.stringify({ enabledPlugins: { 'shop@market': true } }))
put('claude/.claude.json', JSON.stringify({ claudeAiMcpEverConnected: ['claude.ai Google Drive'] }))
put(
  'claude/plugins/installed_plugins.json',
  JSON.stringify({ plugins: { 'shop@market': [{ installPath: join(root, 'shop') }] } })
)
put('shop/.mcp.json', JSON.stringify({ mcpServers: { 'shop-floor': {} } }))
skill('shop/skills/env', 'ENV of the shop')
skill('shop/skills/env-vars', 'ENV-VARS, see ${CLAUDE_PLUGIN_ROOT}/list.txt and ${CLAUDE_SKILL_DIR}/more.md')
skill('shop/skills/live', 'Today is !`date`')
skill('claude/skills/run', 'RUN of the user')
skill('.claude/skills/house-style', 'HOUSE of the project')
put('claude/skills/README.md', 'a stray file')
if (process.platform !== 'win32') skill('claude/skills/c++(old)', 'CPP') // signs that mean something in a pattern

put(
  'codex/models_cache.json',
  JSON.stringify({ models: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'].map((slug) => ({ slug })) })
)
// These would say that the models are somewhere else.
for (const name of Object.keys(env)) if (/^(?:ANTHROPIC_|CLAUDE_CODE_)/.test(name)) delete env[name]

const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const usagewise = (...args) => spawnSync(process.execPath, [file('../bin/usagewise'), ...args], { env, encoding: 'utf8' }).stdout
function hook(input, more) {
  const { stdout, status } = spawnSync(process.execPath, [file('../src/hook.mjs')], {
    env: { ...env, ...more },
    input: JSON.stringify({ session_id: 's', cwd: root, ...input }),
    encoding: 'utf8'
  })
  assert.equal(status, 0)
  return stdout ? JSON.parse(stdout).hookSpecificOutput : null
}
/** What the hook answers when Claude starts an agent with this input. */
const agent = (tool_input) => hook({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input })
const job = {
  description: 'Fix the test',
  prompt: 'Fix parse() in src/date.mjs so that its test runs.',
  subagent_type: 'general-purpose'
}
const given = (prompt) => agent({ ...job, prompt })?.updatedInput
const start = () => hook({ hook_event_name: 'SessionStart', source: 'startup' })?.additionalContext ?? ''

const log = (name, line) => (put(name, `${JSON.stringify(line)}\n`), join(root, name))
const opus = log('opus.jsonl', { message: { model: 'claude-opus-5-6' } })
/** The model and effort a helper of an Opus chat gets; the chat itself thinks at `level`. */
const picked = (tool_input, level = 'max', transcript_path = opus) => {
  const input = { ...job, ...tool_input }
  const { model, effort } =
    hook({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: input, transcript_path, effort: { level } })
      ?.updatedInput ?? input
  return [model, effort]
}

test('helpers load less and get a fitting model from the start, until tune --helpers --undo', () => {
  assert.equal(agent(job).updatedInput.subagent_type, 'usagewise:helper')
  assert.match(start(), /name the skill/) // the chat has the list of skills, so it says which one a helper needs
  assert.match(usagewise('tune', '--helpers'), /This is on/)
  assert.match(usagewise('tune', '--helpers', '--undo'), /with everything loaded/)
  assert.equal(agent(job), null)
  assert.doesNotMatch(start(), /skill/)
  usagewise('tune', '--helpers', '--apply')
  assert.equal(agent(job).updatedInput.subagent_type, 'usagewise:helper')
})

test('tune --rule shows the rule and turns it off and on', () => {
  assert.match(start(), /less work/)
  assert.match(usagewise('tune', '--rule'), /less work[^]*This is on/)
  usagewise('tune', '--rule', '--undo')
  assert.doesNotMatch(start(), /less work/)
  assert.match(usagewise('tune', '--rule'), /This is off/)
  usagewise('tune', '--rule', '--apply')
  assert.match(start(), /less work/)
})

test('the first chat offers tune, and no other chat does', () => {
  const notes = mkdtempSync(join(tmpdir(), 'new-'))
  const first = () =>
    spawnSync(process.execPath, [file('../src/hook.mjs')], {
      env: { ...env, USAGEWISE_HOME: join(notes, 'new') },
      input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', session_id: 's', cwd: root }),
      encoding: 'utf8'
    }).stdout
  const { systemMessage, hookSpecificOutput } = JSON.parse(first())
  assert.match(systemMessage, /set up Usagewise/) // for the person, so it costs no tokens
  assert.doesNotMatch(hookSpecificOutput.additionalContext, /never use/)
  assert.doesNotMatch(first(), /never use/)
})

test('what is not ours to change stays, and nothing is allowed that was not', () => {
  const { hookEventName, updatedInput, ...rest } = agent({ ...job, model: 'haiku', effort: 'low', run_in_background: true })
  assert.equal(hookEventName, 'PreToolUse')
  assert.deepEqual(updatedInput, {
    ...job,
    model: 'haiku',
    effort: 'low',
    run_in_background: true,
    subagent_type: 'usagewise:helper'
  })
  assert.deepEqual(rest, {})
  const { subagent_type: _, ...unnamed } = job
  assert.equal(agent(unnamed).updatedInput.subagent_type, 'usagewise:helper')
  for (const subagent_type of ['my-own-agent', 'fork']) {
    assert.equal(agent({ ...job, subagent_type }), null, subagent_type)
  }
  assert.equal(agent({ ...job, isolation: 'remote' }), null) // the cloud does not have this plugin
})

test('the job decides the model and the effort: jobs that people really gave', () => {
  const [look, make, hard] = [
    ['haiku', 'high'],
    ['sonnet', 'high'],
    [undefined, 'xhigh']
  ]
  for (const [description, want, subagent_type] of [
    ['Find unused Python imports', look],
    ['Fetch GitHub issues', look],
    ['Explore codebase structure', look, 'Explore'],
    ['Find tests missing t.Parallel', look],
    ['Find and fix the port', make],
    ['Add missing API endpoint tests', make],
    ['Fix date portability in script', make],
    ['Investigate slow integration tests', hard, 'Explore'],
    ['Audit and fix production unwraps', hard],
    ['Front-end architect review', hard],
    ['Add the search', hard, 'Plan'],
    ['Reorder sponsor sections in 9 locales', hard], // no word we know, so nothing gets cheaper
    ['Fix the date, second try', hard]
  ]) {
    assert.deepEqual(picked({ description, subagent_type: subagent_type ?? 'general-purpose' }), want, description)
  }
})

test('what Explore only has to find goes to the cheapest model, also when it is about something risky', () => {
  const model = (description, subagent_type = 'Explore') => picked({ subagent_type, description, prompt: 'Report the files.' })[0]
  for (const job of [
    'Find proxy auth middleware',
    'Explore Drizzle migration setup',
    'Explore codebase architecture',
    'Explore the review pipeline',
    'Check the CI workflow configs'
  ])
    assert.equal(model(job), 'haiku', job)
  for (const job of [
    'Find bugs in the login code',
    'Search for security holes',
    'Find why the login fails',
    'Find vulnerabilities in the login',
    'Review the auth module',
    'Investigate the migration',
    'Trace a race condition in auth',
    'Find the login code and review it',
    'Check docs vs code',
    'Check the impact of the new cache'
  ])
    assert.equal(model(job), undefined, job)
  assert.equal(model('Find proxy auth middleware', 'general-purpose'), undefined, 'this one could change it')
})

test('a helper is never on a stronger model than its chat, and only a second try thinks harder', () => {
  const sonnet = log('sonnet.jsonl', { message: { model: 'claude-sonnet-5-6' } })
  assert.deepEqual(picked({}, 'max', sonnet), [undefined, 'high'])
  assert.deepEqual(picked({ description: 'Find the test' }, 'medium', sonnet), ['haiku', 'medium'])
  assert.deepEqual(picked({ description: 'Review the test' }, 'medium'), [undefined, undefined])
  assert.deepEqual(picked({ description: 'Second try: fix the test' }, 'medium'), [undefined, 'xhigh'])
  assert.deepEqual(picked({}, 'high', join(root, 'none.jsonl')), [undefined, undefined]) // the chat's model is not known
  put('.claude/agents/Explore.md', '---\nname: Explore\nmodel: opus\n---\n')
  assert.deepEqual(picked({ subagent_type: 'Explore' }), [undefined, undefined]) // it has a file of its own
})

test('Codex helpers get a model and an effort by their name, because Codex hides their job', () => {
  const transcript_path = log('rollout-1.jsonl', { type: 'turn_context', payload: { effort: 'max' } })
  const spawn = (tool_input, model = 'gpt-6.3-astra') =>
    hook({ hook_event_name: 'PreToolUse', tool_name: 'collaborationspawn_agent', tool_input, model, transcript_path })
  const { permissionDecision, updatedInput } = spawn({ task_name: 'find_port', message: 'gAAAA' })
  assert.equal(permissionDecision, 'allow') // Codex takes a new input only with this
  assert.deepEqual(updatedInput, { task_name: 'find_port', message: 'gAAAA', model: 'gpt-6-luna', reasoning_effort: 'high' })
  assert.equal(spawn({ task_name: 'fix_dates', fork_turns: 'none' }).updatedInput.model, 'gpt-6.2-sol')
  assert.equal(spawn({ task_name: 'fix_dates' }).updatedInput.model, undefined) // it would read the whole chat anew
  assert.equal(spawn({ task_name: 'fix_dates' }, 'gpt-6.2-sol').updatedInput.model, undefined)
  assert.deepEqual(spawn({ task_name: 'review_auth' }).updatedInput, { task_name: 'review_auth', reasoning_effort: 'xhigh' })
  assert.equal(spawn({ task_name: 'find_port', model: 'gpt-6.3-astra', reasoning_effort: 'max' }), null)
  for (const own of [
    '[agents]\ndefault_subagent_model = "gpt-6.3-astra"\ndefault_subagent_reasoning_effort = "max"\n',
    'agents = { default_subagent_model = "gpt-6.3-astra", default_subagent_reasoning_effort = "max" }\n'
  ]) {
    put('codex/config.toml', own)
    assert.equal(spawn({ task_name: 'find_port' }), null) // the user's own choice
  }
  put('codex/config.toml', 'model_provider = "azure"\n')
  assert.equal(spawn({ task_name: 'find_port' }).updatedInput.model, undefined)
})

test('a helper gets the skills its job names, and no others', () => {
  for (const [prompt, has, not] of [
    ['Use the run skill to start the app.', ['RUN of'], ['HOUSE', 'ENV']],
    ['Write the notes. Follow house-style.', ['HOUSE'], ['RUN of', 'ENV']],
    ['Use the skills house style and shop:env.', ['HOUSE', 'ENV of'], ['ENV-VARS', 'RUN of']],
    ['Use the env vars skill.', ['ENV-VARS'], ['ENV of', 'RUN of']],
    ['Do /run and report.', ['RUN of'], ['HOUSE', 'ENV']],
    ['Use the run skill to write README.md.', ['RUN of'], ['stray']],
    ['Run the tests in src/house-style/index.mjs and set the env.', [], ['RUN of', 'HOUSE', 'ENV']]
  ]) {
    const { prompt: sent, subagent_type } = given(prompt)
    assert.equal(subagent_type, 'usagewise:helper', prompt)
    assert.ok(sent.startsWith(prompt))
    has.forEach((text) => assert.ok(sent.includes(text), `${prompt}: ${text} is missing`))
    not.forEach((text) => assert.ok(!sent.includes(text), `${prompt}: ${text} is too much`))
  }
  const { prompt } = given('Use the env-vars skill.')
  assert.ok(
    prompt.includes(`${join(root, 'shop')}/list.txt`) && prompt.includes(`${join(root, 'shop', 'skills', 'env-vars')}/more.md`)
  )
  assert.ok(!prompt.includes('description:'))
})

test('web access and connectors only come with a job that asks for them', () => {
  for (const [prompt, kind] of [
    ['Read https://example.com/docs and sum it up.', 'helper'],
    ['Search the web for the newest version.', 'helper'],
    ['Find the plan in Google Drive.', 'tools-helper'],
    ['Ask the shop floor server.', 'tools-helper'],
    ['Use the MCP tools you have.', 'tools-helper'],
    ['Open the page in the browser.', 'tools-helper'],
    ['Start three subagents, one for each folder.', 'tools-helper'],
    ['List the files in /tmp and stop.', 'helper']
  ]) {
    assert.equal(given(prompt)?.subagent_type, `usagewise:${kind}`, prompt)
  }
})

test('what cannot be handed over keeps the helper that has everything', () => {
  for (const prompt of ['Use the security skill on src/.', 'Run /code-review on this branch.', 'Use the shop:live skill.']) {
    assert.equal(agent({ ...job, prompt }), null, prompt)
  }
})

test('--effort gives helpers their own level in the settings, and only --undo of the helpers takes it out', () => {
  const settings = () => readFileSync(join(root, 'claude/settings.json'), 'utf8')
  const before = settings()
  const level = () => JSON.parse(settings()).env?.CLAUDE_CODE_SUBAGENT_EFFORT
  assert.match(usagewise('tune', '--helpers', '--effort', 'high'), /tune --helpers --effort high --apply/)
  assert.equal(settings(), before)
  usagewise('tune', '--helpers', '--effort', 'high', '--apply')
  assert.equal(level(), 'high')
  usagewise('tune', '--helpers', '--effort', 'medium', '--apply')
  assert.equal(level(), 'medium')
  usagewise('tune', '--helpers', '--apply') // says nothing about the level, so it stays
  assert.equal(level(), 'medium')
  usagewise('tune', '--undo') // puts every setting back, this one too
  assert.deepEqual(JSON.parse(settings()), JSON.parse(before))
  usagewise('tune', '--helpers', '--effort', 'high', '--apply')
  usagewise('tune', '--helpers', '--undo')
  assert.deepEqual(JSON.parse(settings()), JSON.parse(before))
  assert.equal(usagewise('tune', '--helpers', '--effort', 'huge', '--apply'), '')
  assert.equal(usagewise('tune', '--helpers', '--model', 'a b', '--apply'), '')
  usagewise('tune', '--helpers', '--effort', 'high', '--apply')
  assert.match(
    usagewise('tune', '--helpers', '--model', 'sonnet'),
    /Model +sonnet, unless[^]*tune --helpers --model sonnet --apply/
  )
  usagewise('tune', '--helpers', '--model', 'sonnet', '--apply') // adds the model and leaves the level
  assert.deepEqual(JSON.parse(settings()).env, {
    ...JSON.parse(before).env,
    CLAUDE_CODE_SUBAGENT_EFFORT: 'high',
    CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet'
  })
  usagewise('tune', '--helpers', '--undo')
  assert.deepEqual(JSON.parse(settings()), JSON.parse(before))
  writeFileSync(join(root, 'claude/settings.json'), JSON.stringify({ env: { CLAUDE_CODE_SUBAGENT_EFFORT: 'low', MINE: '1' } }))
  usagewise('tune', '--helpers', '--effort', 'high', '--apply')
  assert.equal(level(), 'low') // the user's own choice
  usagewise('tune', '--helpers', '--undo')
  assert.deepEqual(JSON.parse(settings()).env, { CLAUDE_CODE_SUBAGENT_EFFORT: 'low', MINE: '1' })
  writeFileSync(join(root, 'claude/settings.json'), before)
})

test('--effort and a Codex model go to the [agents] part of its settings, and nothing else there changes', () => {
  const settings = () => readFileSync(join(root, 'codex/config.toml'), 'utf8')
  const part = (...lines) => `[agents]\n${lines.join('\n')}\n`
  const model = 'default_subagent_model = "gpt-6.2-sol"'
  const effort = 'default_subagent_reasoning_effort = "high"'
  const change = (...args) => usagewise('tune', '--helpers', ...args)
  for (const before of [
    'model = "gpt-6.3-astra"\n\n[tui]\nx = 1\n',
    'model = "x"\n\n[agents]\nmax_depth = 1\n\n[tui]\nx = 1\n'
  ]) {
    put('codex/config.toml', before)
    change('--model', 'gpt-6.2-sol')
    assert.equal(settings(), before) // only shown
    change('--model', 'gpt-6.2-sol', '--apply')
    change('--effort', 'high', '--apply')
    assert.equal(settings().match(/^\[agents\]$/gm).length, 1)
    assert.ok(settings().includes(`\n${model}\n`) && settings().includes(`\n${effort}\n`))
    assert.ok(!readFileSync(join(root, 'claude/settings.json'), 'utf8').includes('gpt-6.2-sol'))
    change('--undo')
    assert.equal(settings(), before)
  }
  const own = `model = "x"\n\n${part('default_subagent_model = "gpt-6-luna"')}`
  put('codex/config.toml', own)
  change('--model', 'gpt-6.2-sol', '--apply')
  assert.equal(settings(), own) // the user's own choice
  change('--undo')
  assert.equal(settings(), own)
})

test('one hook file serves both tools, with the names they really use for starting a helper', () => {
  const read = (path) => JSON.parse(readFileSync(file(path), 'utf8'))
  const [{ matcher }] = read('../hooks/hooks.json').hooks.PreToolUse
  for (const name of ['Agent', 'Task', 'Workflow', 'spawn_agent', 'collaborationspawn_agent']) {
    assert.match(name, new RegExp(matcher))
  }
  for (const name of ['TaskStop', 'wait_agent', 'Bash', 'mcp__jobs__spawn_agent']) {
    assert.doesNotMatch(name, new RegExp(matcher))
  }
  for (const tool of ['claude', 'codex']) {
    assert.equal(read(`../.${tool}-plugin/plugin.json`).hooks, undefined)
  }
  for (const name of ['helper', 'tools-helper']) {
    assert.ok(existsSync(file(`../agents/${name}.md`)))
  }
})

test('in a workflow each agent gets what fits its label, and what the script chose stays', async () => {
  usagewise('tune', '--helpers', '--apply') // a test above turned it off
  const flow = (script, more) =>
    hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'Workflow',
      tool_input: { script },
      transcript_path: opus,
      effort: { level: 'max' },
      ...more
    })
  const script = `export const meta = { name: 'x', description: 'agent (one)' }
for (const [label, more] of jobs) await agent('Do it.', { label, ...more })
await agent('No label')
return 'done'`
  const { updatedInput, permissionDecision } = flow(script)
  assert.equal(permissionDecision, undefined) // the user is asked as always
  const asked = []
  const AsyncFunction = (async () => {}).constructor
  const body = updatedInput.script.replace('export const meta', 'const meta')
  await new AsyncFunction('agent', 'jobs', body)(
    (_, options) => asked.push([options.label, options.model, options.effort]),
    [
      ['read:rules'],
      ['fix the date'],
      ['check:claims'],
      ['find:own', { model: 'opus', effort: 'low' }],
      ['find:custom', { agentType: 'my-own' }]
    ]
  )
  assert.deepEqual(asked, [
    ['read:rules', 'sonnet', 'high'], // these are often long jobs
    ['fix the date', 'sonnet', 'high'],
    ['check:claims', undefined, 'xhigh'], // it judges the others, so it keeps the chat's model
    ['find:own', 'opus', 'low'],
    ['find:custom', undefined, undefined],
    [undefined, undefined, 'xhigh']
  ])
  assert.equal(flow(updatedInput.script), null) // Claude Code saves the script and may run it again
  assert.equal(flow('return 1'), null)
  assert.equal(hook({ hook_event_name: 'PreToolUse', tool_name: 'Workflow', tool_input: { scriptPath: '/x.js' } }), null)
})

test('ultra and persistent never go on to a Codex helper', () => {
  put('codex/config.toml', '')
  for (const effort of ['ultra', 'persistent']) {
    const transcript_path = log(`rollout-${effort}.jsonl`, { type: 'turn_context', payload: { effort } })
    const spawn = (task_name) =>
      hook({
        hook_event_name: 'PreToolUse',
        tool_name: 'spawn_agent',
        tool_input: { task_name },
        model: 'gpt-6.3-astra',
        transcript_path
      })
    assert.equal(spawn('review_auth').updatedInput.reasoning_effort, 'xhigh')
    assert.equal(spawn('find_port').updatedInput.reasoning_effort, 'high')
  }
})

test('a Codex helper only gets a model this account has, and the project may choose for itself', () => {
  const transcript_path = log('rollout-2.jsonl', { type: 'turn_context', payload: { effort: 'high' } })
  const spawn = () =>
    hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'spawn_agent',
      tool_input: { task_name: 'find_port' },
      model: 'gpt-6.3-astra',
      transcript_path
    })
  put('codex/models_cache.json', JSON.stringify({ models: [{ slug: 'gpt-6.2-sol' }] }))
  assert.equal(spawn(), null)
  put('codex/models_cache.json', JSON.stringify({ models: [{ slug: 'gpt-6-luna' }, { slug: 'gpt-7-luna' }] }))
  assert.equal(spawn().updatedInput.model, 'gpt-7-luna')
  put('.codex/config.toml', '[agents]\ndefault_subagent_model = "gpt-6.2-sol"\n')
  assert.equal(spawn().updatedInput.model, undefined)
  put('.codex/config.toml', '')
})

test('what the user set up for helpers keeps its limits', () => {
  skill('claude/skills/deploy-prod', 'DEPLOY')
  put('claude/skills/deploy-prod/SKILL.md', '---\nname: deploy-prod\ndisable-model-invocation: true\n---\n\nDEPLOY\n')
  assert.equal(given('Use the deploy-prod skill.')?.subagent_type ?? job.subagent_type, 'general-purpose') // only the user may start it
  assert.equal(given('Fix it without the run skill.')?.subagent_type ?? job.subagent_type, 'general-purpose')
  put('.mcp.json', JSON.stringify({ mcpServers: { 'team-tracker': {} } }))
  assert.equal(given('Find ticket 42 in Team Tracker.').subagent_type, 'usagewise:tools-helper')
  put('.claude/agents/ours/any-name.md', '---\nname: general-purpose\ntools: Read\n---\nRead only.\n')
  assert.equal(agent(job), null)
  put('.claude/agents/ours/any-name.md', '')
})

test('finding faults and risky work keep the model of the chat, whatever the job is called', () => {
  for (const description of [
    ...[
      'Check SQL for injection',
      'Check order-sizing code for bugs',
      'Find races in the scheduler',
      'Find exploits in upload handler'
    ],
    ...[
      'List ways a user can bypass login',
      'Trace data corruption in ledger',
      'Fix deadlocks in job queue',
      'Fix double-charge on checkout'
    ],
    ...['find:correctness', 'find:data-loss', 'summarize results', 'collect and merge results']
  ]) {
    assert.equal(kindOf({ description }), 'hard', description)
  }
  assert.equal(kindOf({ description: 'Get the failing tests passing' }), 'make')
  assert.equal(kindOf({ description: 'Fix retry so second try works' }), 'make')
  assert.equal(kindOf({ description: 'fix dates second try' }), 'again')
})

test('a workflow does exactly what it did, apart from the models', async () => {
  const chat = { model: 'claude-opus-5-6', effort: 'max', offered: ['haiku', 'sonnet'] }
  const AsyncFunction = (async () => {}).constructor
  const did = async (script) => {
    const calls = []
    const agent = async (prompt, options) => (calls.push([prompt, { ...options, model: undefined, effort: undefined }]), prompt)
    const result = await new AsyncFunction('agent', script.replace('export const meta', 'const meta'))(agent)
    return { calls: calls.map(([prompt, options]) => [prompt, JSON.stringify(options)]), result }
  }
  const meta = "// a } here\nexport const meta = { name: 'x{', description: \"an agent (one) }\", phases: [{ title: 'A' }] }"
  for (const body of [
    "\nreturn await agent('You are a review agent (read-only).', { label: 'find agent()' })",
    '\nreturn `callers of agent() ${await agent(`agent(x)`)}`',
    "\nreturn /agent\\(/.test('agent(') + await agent('p', null)",
    "\nconst o = { agent(p) { return 'mine' + p } }; return o.agent('z') + o. agent('y')",
    "\nconst f = async (agent) => agent('mine'); return f(() => 'local')",
    "\n{ const agent = () => 'own'; return agent('a') }",
    "\nreturn (await Promise.all(['a', 'b'].map(agent))).join()",
    "; const run = agent; return run('Scan', { label: 'find' }) // the end"
  ]) {
    const script = meta + body
    const changed = inWorkflow(script, chat)
    assert.deepEqual(await did(changed), await did(script), body)
    assert.ok(changed.startsWith(meta), 'meta stays first')
    assert.equal(
      changed.split('\n').findIndex((line) => line.includes('return')),
      script.split('\n').findIndex((line) => line.includes('return'))
    )
  }
  assert.equal(inWorkflow(`${meta}\nfunction agent() {}\nagent('a')`, chat), null)
})

test('a helper with a file of its own gets a cheaper model only for a clear change, and only when its file names none', () => {
  put('.claude/agents/dev.md', '---\nname: dev\ndescription: Builds things.\n---\nThe model: opus is good.\n')
  put('.claude/agents/fixed.md', '---\nname: fixed\nmodel: inherit\n---\n')
  put('.claude/agents/quick.md', '---\nname: quick\neffort: max\n---\n')
  put('.claude/agents/code-reviewer.md', '---\nname: code-reviewer\n---\n')
  put('.claude/agents/login-helper.md', '---\nname: login-helper\n---\n')
  const model = (subagent_type, description = 'Fix the date format') =>
    hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'Agent',
      tool_input: { subagent_type, description, prompt: 'x' },
      model: 'claude-opus-5-6',
      effort: { level: 'max' }
    })?.updatedInput
  assert.deepEqual(model('dev'), { subagent_type: 'dev', description: 'Fix the date format', prompt: 'x', model: 'sonnet', effort: 'high' })
  for (const job of ['Find the port', 'Review the change', 'Second try: fix the date format', 'Phase 2']) {
    assert.equal(model('dev', job)?.model, undefined, job)
  }
  for (const type of ['fixed', 'quick', 'code-reviewer', 'login-helper', 'not-here']) assert.equal(model(type), undefined, type)
})

test('an agent file of the user counts inside a workflow too', () => {
  const script = "export const meta = { name: 'x' }\nawait agent('p', { label: 'find x', agentType: 'Explore' })"
  const chat = { model: 'claude-opus-5-6', effort: 'max', offered: ['haiku', 'sonnet'] }
  assert.match(inWorkflow(script, chat), /\["general-purpose","Explore"/)
  assert.doesNotMatch(inWorkflow(script, chat, { own: ['Explore'] }), /\["general-purpose","Explore"/)
})

test('behind another cloud or a gateway no model is chosen, unless the user has named it', () => {
  const model = (more) =>
    hook(
      { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { ...job, description: 'Find x' }, transcript_path: opus },
      more
    ).updatedInput.model
  assert.equal(model(), 'haiku')
  for (const elsewhere of [{ CLAUDE_CODE_USE_BEDROCK: '1' }, { ANTHROPIC_BASE_URL: 'https://proxy.example.com' }]) {
    assert.equal(model(elsewhere), undefined)
    assert.equal(model({ ...elsewhere, ANTHROPIC_DEFAULT_HAIKU_MODEL: 'my-haiku' }), 'haiku')
  }
})

test('a rule about the general helper, and a skill that is only for the user, stay in force', () => {
  put('.claude/settings.local.json', JSON.stringify({ permissions: { deny: ['Agent(general-purpose)'] } }))
  assert.equal(agent(job), null)
  put('.claude/settings.local.json', '{}')
  put('claude/skills/deploy/SKILL.md', '---\nname: deploy\ndisable-model-invocation: yes\n---\n\nDEPLOY\n')
  for (const prompt of ['Use the deploy skill.', 'Do it. The run skill must not be used.'])
    assert.equal(given(prompt), undefined, prompt)
})

test('risky work and work with other tools gets what it needs', () => {
  for (const label of [
    'Fix XSS in comments',
    'Implement OAuth token refresh',
    'Fix production outage',
    'Find what broke the deploy',
    'Fix permission checks'
  ]) {
    assert.equal(kindOf({ description: label }), 'hard', label)
  }
  assert.equal(kindOf({ description: 'Update the author name' }), 'make')
  const kind = (prompt) => given(prompt)?.subagent_type
  assert.equal(kind('Use WebSearch to find the newest zod version.'), 'usagewise:helper')
  for (const prompt of [
    'Start two agents, one a folder.',
    'Take a screenshot with Chrome.',
    'Edit the plot in analysis.ipynb.',
    'Call mcp__shop__order.'
  ]) {
    assert.equal(kind(prompt), 'usagewise:tools-helper', prompt)
  }
})

test('in auto mode no call is changed, and the chat only hears what holds for its settings', () => {
  const input = {
    hook_event_name: 'PreToolUse',
    tool_name: 'Agent',
    tool_input: { ...job, description: 'Find the port' },
    transcript_path: opus
  }
  assert.ok(hook(input))
  assert.equal(hook({ ...input, permission_mode: 'auto' }), null)
  const told = (more) =>
    hook({ hook_event_name: 'SessionStart', source: 'startup', permission_mode: 'auto', session_id: JSON.stringify(more) }, more)
      .additionalContext
  assert.match(told({}), /In auto mode[^]*"haiku"[^]*xhigh/)
  assert.doesNotMatch(told({ CLAUDE_CODE_USE_BEDROCK: '1' }), /In auto mode/)
  assert.doesNotMatch(told({ CLAUDE_CODE_SUBAGENT_MODEL: 'opus' }), /In auto mode/)
  assert.doesNotMatch(told({ CLAUDE_CODE_SUBAGENT_EFFORT: 'max' }), /xhigh/)
})

test('a model or effort in the settings of the user wins over the choice', () => {
  const input = {
    hook_event_name: 'PreToolUse',
    tool_name: 'Agent',
    tool_input: { ...job, description: 'Find the port' },
    transcript_path: opus,
    effort: { level: 'max' }
  }
  assert.equal(hook(input, { CLAUDE_CODE_SUBAGENT_MODEL: 'opus' }).updatedInput.model, undefined)
  assert.equal(hook(input, { CLAUDE_CODE_SUBAGENT_EFFORT: 'max' }).updatedInput.effort, undefined)
})

test("an agent file further up, a role in Codex and a hook for the general helper are the user's own", () => {
  put('claude/settings.json', JSON.stringify({ enabledPlugins: { 'shop@market': true } })) // an earlier test put a rule there
  put('mono/.claude/agents/claude.md', '---\nname: claude\nmodel: opus\n---\nx')
  mkdirSync(join(root, 'mono/pkg'), { recursive: true })
  const own = {
    hook_event_name: 'PreToolUse',
    tool_name: 'Agent',
    tool_input: { description: 'Find it', prompt: 'x', subagent_type: 'claude' },
    transcript_path: opus
  }
  assert.ok(hook(own).updatedInput.model)
  assert.equal(hook({ ...own, cwd: join(root, 'mono/pkg') }, { CLAUDE_PROJECT_DIR: '' }), null)
  const spawn = (more) =>
    hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'spawn_agent',
      model: 'gpt-6.3-astra',
      tool_input: { task_name: 'find_port', fork_turns: 'none', ...more }
    })
  assert.match(spawn({ agent_type: 'worker' }).updatedInput.model, /luna/)
  assert.equal(spawn({ agent_type: 'reviewer' }), null)
  put('.claude/settings.json', JSON.stringify({ hooks: { SubagentStart: [{ matcher: 'general-purpose', hooks: [] }] } }))
  assert.notEqual(given('Fix parse().')?.subagent_type, 'usagewise:helper')
  put('.claude/settings.json', JSON.stringify({ enabledPlugins: { 'depot@market': true } }))
  put(
    'claude/plugins/installed_plugins.json',
    JSON.stringify({
      plugins: { 'shop@market': [{ installPath: join(root, 'shop') }], 'depot@market': [{ installPath: join(root, 'depot') }] }
    })
  )
  put('depot/.mcp.json', JSON.stringify({ mcpServers: { 'depot-stock': {} } }))
  assert.equal(given('Ask the depot stock for item 4.').subagent_type, 'usagewise:tools-helper')
  put('.claude/settings.json', '{}')
})

test('a script that would get too long for Claude Code stays as it is', () => {
  const script = `export const meta = { name: 'x', description: 'y' }\nawait agent('a', { label: 'find it' })\n//`
  const chat = { model: 'claude-opus-5-6', effort: 'max', offered: ['haiku', 'sonnet'] }
  assert.ok(inWorkflow(script, chat))
  assert.equal(inWorkflow(script + 'x'.repeat(524_288 - script.length), chat), null)
})

test('what the words do not say, and what cannot be brought back, stays on the model of the chat', () => {
  const kind = (description, prompt, subagent_type) => kindOf({ description, prompt, subagent_type })
  for (const description of ['修复并发问题', 'Users randomly signed out', ''])
    assert.equal(kind(description, '', 'Explore'), null)
  assert.equal(kind('Find the port', '', 'Explore'), 'look')
  for (const description of ['Fix it', 'Do step 3', 'Run']) assert.equal(kind(description), null)
  assert.equal(kind('Add a column', 'Add `plan` to users, NOT NULL, and backfill the rows in production.'), 'hard')
  assert.equal(kind('Clean up old users', 'Delete all accounts that did nothing for a year.'), 'hard')
  assert.equal(kind('Edit the header', 'Make the title blue.'), 'make')
  for (const description of ['Find cause of slow query', 'Fix RLS policies', 'Fix thread safety', 'Force push the fix'])
    assert.equal(kind(description), 'hard')
})

test('a name that begins like a search does not hide a change, and "check" is a review', () => {
  const kind = (description, prompt, subagent_type) => kindOf({ description, prompt, subagent_type })
  for (const description of [
    'Find and drop old tables',
    'Get rid of old user accounts',
    'List and purge stale accounts',
    'Remove user accounts'
  ])
    assert.notEqual(kind(description), 'look', description)
  for (const description of ['Find & resolve TS errors', 'Locate and repair the parser'])
    assert.notEqual(kind(description), 'look', description)
  assert.equal(kind('Find stale users', 'List them, then delete these accounts from the database.'), 'hard')
  assert.equal(
    kind('Find stale users', 'Where do we delete accounts from the database?', 'Explore'),
    'look',
    'Explore cannot delete'
  )
  for (const description of [
    'Check the changes',
    'Check my fix',
    'review:check the port',
    'Find issues in the parser',
    'Fix CVE-2026-1234'
  ])
    assert.equal(kind(description), 'hard', description)
  for (const description of [
    'Implement Raft leader election',
    'Implement lock-free queue',
    'Implement kernel driver',
    'Fix the scheduler hang',
    'Delete old S3 buckets',
    'Add a distributed cache'
  ])
    assert.equal(kind(description), 'hard', description)
  assert.equal(kind('Bump version'), 'make')
  assert.equal(kind('Update the draft of the driver docs'), 'make')
  assert.equal(kind('Which files import lodash'), 'look')
})

test('a long label in another alphabet does not hold up a workflow', () => {
  const started = performance.now()
  kindOf({ description: `${'修'.repeat(900)}a` })
  kindOf({ description: `${'-'.repeat(900)} fix parser` })
  assert.ok(performance.now() - started < 500)
})

test('a skill that is blocked is not handed over, and a model the organisation does not allow is not chosen', () => {
  const before = readFileSync(join(root, 'claude/settings.json'), 'utf8')
  const find = { description: 'Find the port', prompt: 'Where is it set?', subagent_type: 'Explore' }
  try {
    assert.ok(given('Use the run skill.').prompt.includes('RUN'))
    for (const more of [
      { permissions: { deny: ['Skill(run)'] } },
      { permissions: { deny: ['Skill'] } },
      { permissions: { ask: ['Skill(run:*)'] } },
      { skillOverrides: { run: 'off' } }
    ]) {
      put('claude/settings.json', JSON.stringify({ ...JSON.parse(before), ...more }))
      assert.ok(!given('Use the run skill.')?.prompt.includes('RUN'), JSON.stringify(more))
    }
    put('claude/settings.json', JSON.stringify({ ...JSON.parse(before), availableModels: ['opus', 'sonnet'] }))
    assert.equal(picked(find)[0], undefined)
    assert.equal(picked({ description: 'Fix the date' })[0], 'sonnet')
  } finally {
    put('claude/settings.json', before)
  }
})

test('the effort of a chat is found however much came after it, and only names we know are passed on', () => {
  const rest = `${JSON.stringify({ type: 'x', text: 'y'.repeat(1_000) })}\n`.repeat(2_500)
  put('long.jsonl', `${JSON.stringify({ payload: { effort: 'low' } })}\n${rest}`)
  assert.equal(lastEffort(join(root, 'long.jsonl')), 'low')
  const job = { description: 'Fix the date' }
  assert.equal(choose(job, { model: 'claude-opus-5-6', effort: 'ultracode', offered: ['sonnet'] }).effort, 'high')
})

test('odd scripts neither hang the hook nor break', () => {
  const chat = { model: 'claude-opus-5-6', effort: 'high', offered: ['haiku', 'sonnet'] }
  const began = Date.now()
  assert.equal(inWorkflow(`${'/'.repeat(5_000)}\nconst meta = {}\nawait agent('x')`, chat), null)
  assert.ok(Date.now() - began < 1_000)
  assert.equal(inWorkflow("export const meta = { name: 'x' }, K = 3\nawait agent('x', { label: 'fix it now' })", chat), null)
})

test("a helper's own helpers, a role under Codex's own name and a hook of a plugin stay as they are", () => {
  usagewise('tune', '--helpers', '--apply')
  const call = {
    hook_event_name: 'PreToolUse',
    tool_name: 'Agent',
    tool_input: job,
    transcript_path: opus,
    effort: { level: 'high' }
  }
  assert.equal(hook(call).updatedInput.model, 'sonnet')
  assert.equal(hook({ ...call, agent_id: 'a1' })?.updatedInput.model, undefined)
  put('codex/models_cache.json', JSON.stringify({ models: [{ slug: 'gpt-6-luna' }, { slug: 'gpt-6.2-sol' }] }))
  const spawn = (more) =>
    hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'spawn_agent',
      model: 'gpt-6.3-astra',
      tool_input: { task_name: 'fix_date', message: 'gAAAA', fork_turns: 'none', ...more }
    })
  assert.match(spawn({ agent_type: 'explorer' }).updatedInput.model, /sol/)
  assert.equal(spawn({ fork_turns: null })?.updatedInput.model, undefined)
  put('codex/agents/explorer.toml', 'model = "gpt-6.3-astra"\n')
  assert.equal(spawn({ agent_type: 'explorer' }), null)
  put('shop/hooks/hooks.json', JSON.stringify({ hooks: { SubagentStart: [{ matcher: 'general-purpose', hooks: [] }] } }))
  assert.notEqual(hook(call).updatedInput.subagent_type, 'usagewise:helper')
  put('shop/hooks/hooks.json', '{}')
})

test('a model Claude chose for an agent stays', () => {
  assert.equal(picked({ model: 'opus' })[0], 'opus')
})
