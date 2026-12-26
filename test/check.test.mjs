import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { claudeChat, codexChat, fastMode, report } from '../src/check.mjs'
import { priceOf } from '../src/prices.mjs'

const chat = (more) => ({
  steps: 40,
  start: 10_000,
  shrinks: [],
  again: 0,
  reread: 100,
  begin: 100,
  added: 100,
  output: 100,
  models: {},
  ...more
})

test('advice appears only when the numbers call for it', () => {
  assert.ok(!report('Codex', [chat(), chat(), chat(), chat()]).join('\n').includes('  1. '))
  const text = report('Claude Code', [
    chat({ start: 40_000, shrinks: Array(6).fill(121_000), reread: 5_000, steps: 8_000 }),
    ...Array(5).fill(chat({ start: 40_000, steps: 3 }))
  ]).join('\n')
  for (const part of [
    'starts at 40,000',
    'about 121,000 tokens',
    'One chat with 8,000 steps',
    '5 of your 6 chats had 15 steps'
  ]) {
    assert.ok(text.includes(part), part)
  }
  assert.deepEqual(report('Codex', []), [])
  assert.match(text, /^ {2}1\. Start smaller\.[^]*^ {2}4\. Do small jobs/m)
  assert.match(report('Codex', [chat({ start: 100 })]).join('\n'), /about 100 tokens a chat/)
})

test('the folders that used the most are named, biggest first', () => {
  const used = (folder, times) => chat({ folder, reread: 100 * times, begin: 0, added: 0, output: 0 })
  const text = report('Codex', [used('/a/b/bots/one', 6), used('/a/b/bots/one', 1), used('/a/two', 2), used('/x', 1)]).join('\n')
  assert.match(text, /By folder {3}bots\/one 70%, a\/two 20%, x 10%$/m)
  assert.ok(
    !report('Codex', [used('/a/two', 3)])
      .join('\n')
      .includes('By folder')
  )
  const same = report('Codex', [used('/x/client-a/app/src', 2), used('/x/client-b/app/src', 2)]).join('\n')
  assert.match(same, /By folder {3}client-a\/app\/src 50%, client-b\/app\/src 50%$/m)
})

test('the models are named, biggest first, when there is more than one', () => {
  const text = report('Claude Code', [chat({ models: { small: 100, big: 300 } }), chat({ models: { big: 396, tiny: 4 } })]).join(
    '\n'
  )
  assert.match(text, /By model {3}big 87%, small 13%$/m)
  assert.ok(
    !report('Codex', [chat({ models: { big: 400 } })])
      .join('\n')
      .includes('By model')
  )
})

const log = (...rows) => {
  const path = join(mkdtempSync(join(tmpdir(), 'check-')), 'chat.jsonl')
  writeFileSync(path, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n{"half":`)
  return path
}

test('it says who used it, how hard they thought, and what of the written text was thinking', async () => {
  const text = report('Claude Code', [
    chat({ efforts: { high: 400 }, thinking: 0 }),
    chat({ helper: true, workflow: true, efforts: { max: 500 }, output: 200, thinking: 180 }),
    chat({ helper: true, efforts: { max: 100 }, reread: 0, begin: 0, added: 0 })
  ]).join('\n')
  assert.match(text, /By whom +helpers in workflows 50%, your chats 40%, other helpers 10%$/m)
  assert.match(text, /By effort +max 60%, high 40%$/m)
  assert.match(text, /Written .*by the model, 45% of it thinking$/m)
  assert.match(text, /^ {2}1\. Let helpers think less\. Helpers used 60%, and 60% of all was theirs at max effort/m)
  const fine = report('Claude Code', [chat({ helper: true, efforts: { high: 400 } }), chat({ efforts: { max: 400 } })])
  assert.ok(!fine.join('\n').includes('Let helpers'))
  assert.ok(
    !report('Codex', [chat()])
      .join('\n')
      .match(/By whom|By effort|thinking/)
  )
  const path = join(mkdtempSync(join(tmpdir(), 'effort-')), 'a.jsonl')
  const usage = { input_tokens: 10, output_tokens: 100, output_tokens_details: { thinking_tokens: 60 } }
  const row = { type: 'assistant', effort: 'max', message: { id: 'a', model: 'claude-opus-5-6', usage } }
  writeFileSync(path, `${JSON.stringify(row)}\n`)
  const { thinking, output, efforts } = await claudeChat(path)
  assert.equal(Math.round((100 * thinking) / output), 60)
  assert.deepEqual(Object.keys(efforts), ['max'])
})

test('a model costs what its maker asks, and a new one is counted like the latest of its kind', () => {
  assert.deepEqual(priceOf('claude-opus-5-6[1m]'), { fresh: 4, read: 0.2, written: 20 })
  assert.deepEqual(priceOf('claude-opus-5-20260301'), { fresh: 5, read: 0.5, written: 25 })
  assert.deepEqual(priceOf('claude-fable-5-2'), { fresh: 8, read: 0.2, written: 40 })
  assert.deepEqual(priceOf('gpt-6.2-sol'), { fresh: 2, read: 0.1, written: 10 })
  assert.deepEqual(priceOf('claude-haiku-5-5', 100_000), { fresh: 0.1, read: 0.01, written: 0.5 })
  assert.deepEqual(priceOf('claude-haiku-5-5', 100_001), { fresh: 0.5, read: 0.05, written: 2.5 })
  assert.equal(priceOf('gpt-6.1-luna').like, 'gpt-6-luna')
  assert.equal(priceOf('gpt-7-sol').like, 'gpt-6-2-sol')
  assert.deepEqual(priceOf('claude-opus-7-1'), { fresh: 4, read: 0.2, written: 20, like: 'opus-5-6' })
  assert.deepEqual(priceOf('something'), { fresh: 4, read: 0.2, written: 20, like: 'opus-5-6' })
})

// Opus 5: 5 dollars for new text, 0.5 for text read again, 25 for text it writes.
const answer = (id, usage, more) => ({ type: 'assistant', message: { id, model: 'claude-opus-5', usage }, ...more })

test('persistent work without a limit is pointed out, and so is what comes back after a shortening', () => {
  const persistent = report('Codex', [chat({ efforts: { persistent: 300, high: 100 } })]).join('\n')
  assert.match(persistent, /1\. Give persistent work a limit\. Persistent mode used 75%\. \/goal turns it on/)
  assert.ok(
    !report('Codex', [chat({ efforts: { high: 400 } })])
      .join('\n')
      .includes('persistent')
  )
  const long = { start: 59_000, shrinks: Array(5).fill(380_000), backs: Array(5).fill(109_000) }
  const back = (more) =>
    report('Claude Code', [chat({ ...long, ...more })])
      .join(' ')
      .replace(/\s+/g, ' ')
  assert.match(back(), /After a shortening about 109,000 tokens come back: usagewise tune --here/)
  assert.match(
    back({ skillsBack: Array(5).fill(15_600) }),
    /come back, 16,000 of them skills the chat used earlier: usagewise tune/
  )
  assert.ok(!back({ backs: Array(5).fill(20_000) }).includes('come back'))
})

test('a Claude Code log: each answer counts once, and what was saved for an hour costs double', async () => {
  const usage = {
    input_tokens: 10,
    cache_creation_input_tokens: 1_000,
    cache_creation: { ephemeral_5m_input_tokens: 400 },
    output_tokens: 7
  }
  const first = answer('a', usage, { timestamp: '2026-01-02', cwd: '/work/shop' })
  const path = log(
    { type: 'attachment', attachment: { type: 'skill_listing', names: ['usagewise:usagewise'] } },
    answer('error', { input_tokens: 0, output_tokens: 0 }), // a failed request says nothing about the chat
    first,
    first,
    { subtype: 'compact_boundary' },
    { type: 'attachment', attachment: { type: 'invoked_skills', skills: [{ name: 'a', content: 'x'.repeat(8) }] } },
    answer('b', { input_tokens: 500, cache_read_input_tokens: 1_010, output_tokens: 1 })
  )
  const seen = new Set()
  assert.deepEqual(await claudeChat(path, seen), {
    steps: 2,
    start: 1_010,
    size: 1_510,
    last: Date.parse('2026-01-02'),
    shrinks: [1_010],
    backs: [1_510],
    skillsBack: [2],
    again: 0,
    reread: 0,
    begin: (10 + 400 * 1.25 + 600 * 2) * 5 + 1_010 * 0.5, // the start-up text is paid for again on every step
    added: 500 * 5,
    output: 8 * 25,
    thinking: 0,
    efforts: {},
    folder: '/work/shop',
    began: '2026-01-02',
    lean: false,
    carried: true,
    models: { 'claude-opus-5': (10 + 400 * 1.25 + 600 * 2) * 5 + 1_010 * 0.5 + 500 * 5 + 8 * 25 }
  })
  // A branch starts with a copy of the chat, under the same ids. Only what came after it counts.
  const branch = await claudeChat(log(first, answer('c', { input_tokens: 90, cache_read_input_tokens: 1_010 })), seen)
  assert.deepEqual([branch.steps, branch.start, branch.begin, branch.added], [1, 1_010, 1_010 * 0.5, 90 * 5])
})

test('an answer that was logged before it was finished counts in full', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'check-')), 'chat.jsonl')
  const model = 'claude-opus-4-6'
  const row = (id, output_tokens) =>
    JSON.stringify({ type: 'assistant', message: { id, model, usage: { input_tokens: 100, output_tokens } } })
  writeFileSync(path, [row('a', 1), row('a', 1), row('a', 500), row('b', 20), row('a', 500)].join('\n'))
  const { output, models, steps } = await claudeChat(path)
  assert.equal(steps, 2)
  assert.equal(output, 520 * priceOf(model).written)
  assert.equal(models[model], 200 * priceOf(model).fresh + output)
})

test('old text that is saved again after a break is not new text', async () => {
  const step = (id, read, saved) => answer(id, { cache_read_input_tokens: read, cache_creation_input_tokens: saved })
  const { begin, reread, added } = await claudeChat(log(step('a', 0, 1_000), step('b', 1_000, 500), step('c', 400, 1_200)))
  assert.equal(begin, (1_000 * 2 + 600 * 2) * 5 + 1_400 * 0.5)
  assert.equal(reread, 500 * 2 * 5)
  assert.equal(added, (500 + 100) * 2 * 5)
})

test('only text that left the cache after a break counts as that, not after a change of model', async () => {
  const at = (id, minute) =>
    answer(id, { cache_creation_input_tokens: 1_000 }, { timestamp: new Date(Date.UTC(2026, 0, 2, 0, minute)).toISOString() })
  assert.equal((await claudeChat(log(at('a', 0), at('b', 1), at('c', 2)))).again, 0)
  assert.equal((await claudeChat(log(at('d', 0), at('e', 70)))).again, 1_000 * 2 * 5)
})

test('advice about your chats does not count the helpers', () => {
  const helpers = Array(10).fill(chat({ helper: true, steps: 5, start: 7_000 }))
  assert.doesNotMatch(report('Claude Code', [chat({ start: 60_000 }), ...helpers]).join('\n'), /Do small jobs/)
  assert.match(report('Claude Code', [chat({ start: 60_000 }), ...helpers]).join('\n'), /starts at 60,000/)
})

test('a Codex log: cached text is taken off the fresh text, and a repeated count is skipped', async () => {
  const count = (input_tokens, cached_input_tokens, output_tokens) => ({
    type: 'event_msg',
    payload: { type: 'token_count', info: { last_token_usage: { input_tokens, cached_input_tokens, output_tokens } } }
  })
  const model = {
    type: 'turn_context',
    timestamp: '2026-01-02',
    payload: { model: 'gpt-6-astra', effort: 'persistent', cwd: '/work/shop' }
  }
  const meta = { type: 'session_meta', payload: { originator: 'codex_exec' } }
  const text = '### Available skills\n- usagewise:usagewise: (file: x)'
  const skills = { type: 'response_item', payload: { role: 'developer', content: [{ text }] } }
  const path = log(meta, skills, model, count(900, 0, 2), count(900, 0, 2), { type: 'compacted' }, count(1_200, 1_000, 1))
  assert.deepEqual(await codexChat(path), {
    steps: 2,
    start: 900,
    size: 1_200,
    last: 0,
    shrinks: [900],
    backs: [1_200],
    skillsBack: [],
    again: 0,
    reread: 100,
    begin: 900 * 10 + 900,
    added: 200 * 10,
    output: 3 * 50,
    thinking: 0,
    efforts: { persistent: 900 * 10 + 900 + 100 + 200 * 10 + 3 * 50 },
    folder: '/work/shop',
    began: '2026-01-02',
    helper: false,
    lean: true,
    carried: true,
    plans: [],
    models: { 'gpt-6-astra': 900 * 10 + 900 + 100 + 200 * 10 + 3 * 50 }
  })
})

test('how much of the Codex plan is used comes from its own log, over all chats of that week', async () => {
  const ends = Math.round(Date.now() / 1_000) + 86_400
  const at = (used_percent, input_tokens, minute, resets_at = ends) => ({
    timestamp: `2026-01-02T00:0${minute}:00Z`,
    payload: {
      type: 'token_count',
      info: { last_token_usage: { input_tokens, output_tokens: 0 } },
      rate_limits: { primary: { used_percent, window_minutes: 10_080, resets_at } }
    }
  })
  const model = { type: 'turn_context', payload: { model: 'gpt-6.2-sol' } }
  const one = await codexChat(log(model, at(90, 7, 0, ends - 604_800), at(4, 1_000_000, 1), at(8, 2_000_000, 4)))
  const other = await codexChat(log(model, at(5, 3_000_000, 2), at(14, 4_000_000, 5, ends + 3)))
  const spent = (10 * priceOf('gpt-6.2-sol').fresh) / 10
  assert.match(
    report('Codex', [one, other]).join('\n'),
    new RegExp(`Your plan +.*14% of the 7-day limit used; 1% went with about \\$${spent.toFixed(2)} at`)
  )
  assert.doesNotMatch(report('Codex', [await codexChat(log(model, at(9, 5, 0, ends - 604_800)))]).join('\n'), /Your plan/)
})

test('a model without a known price is named', () => {
  const text = (model) => report('Claude Code', [chat({ models: { [model]: 400 } })]).join('\n')
  assert.match(text('claude-opus-9'), /No price is known for claude-opus-9, so it is counted like opus-5-6\./)
  assert.ok(!text('claude-opus-5-6').includes('No price is known'))
})

test('after tune, the start of new chats is compared with those before it', () => {
  const chats = (began, start, times, more) => Array(times).fill(chat({ began, start, ...more }))
  const all = [
    ...chats('2026-01-02', 40_000, 5),
    ...chats('2026-01-04', 29_000, 5),
    ...chats('2026-01-04', 5_000, 9, { helper: true }),
    ...chats('2026-01-04', 9_000, 9, { lean: true })
  ]
  const text = (list) => report('Claude Code', list, { tuned: '2026-01-03T10:00:00.000Z' }).join('\n')
  assert.match(text(all), /Since tune {3}a new chat starts at about 29,000 tokens; before 2026-01-03 it was 40,000$/m)
  assert.ok(!text(all.slice(0, 9)).includes('Since tune')) // four chats are too few to tell
})

test('hooks that never ran are pointed out', () => {
  const text = (saved) =>
    report(
      'Codex',
      [...['a', 'b'].map((id) => chat({ began: '2026-01-04', id, carried: true })), chat({ began: '2026-01-04', id: 'c' })],
      {
        installed: Date.parse('2026-01-03'),
        saved: new Set(saved)
      }
    ).join('\n')
  assert.match(
    text([]),
    /1\. Turn on the notes\. No chat since you installed or updated Usagewise \(2 so far\) saved your words\. .*type \/hooks/
  )
  assert.ok(!text(['b']).includes('saved your words'))
  assert.ok(
    !report('Codex', [chat({ began: '2026-01-04' })])
      .join('\n')
      .includes('saved your words')
  ) // not installed
})

const usagewise = (args, env = {}) =>
  spawnSync(process.execPath, [fileURLToPath(new URL('../bin/usagewise', import.meta.url)), ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env }
  })

test('the command line helps, and does not take a typing mistake for something else', () => {
  assert.match(usagewise(['--help']).stdout, /^Usagewise [^]*\n {2}check {4}what used the most/)
  assert.match(usagewise(['tune', '--help']).stdout, /^usagewise tune [^]*\n {2}--undo {2,}put back/)
  assert.equal(usagewise(['help', 'tune']).stdout, usagewise(['tune', '--help']).stdout)
  assert.match(usagewise(['--version']).stdout, /^\d+\.\d+\.\d+\n$/)
  for (const [args, message] of [
    [['tuen', '--apply'], /no command "tuen"/],
    [['help', 'tuen'], /no command "tuen"/],
    [['check', '--days', 'abc'], /--days needs a number/]
  ]) {
    const { status, stderr } = usagewise(args)
    assert.equal(status, 2)
    assert.match(stderr, message)
  }
})

// Nobody can be shut out of a file by its mode as root, or on Windows.
const noModes = process.platform === 'win32' || process.getuid() === 0

test('a log that cannot be read is left out and mentioned', { skip: noModes }, () => {
  const home = mkdtempSync(join(tmpdir(), 'check-'))
  mkdirSync(join(home, 'projects/p'), { recursive: true })
  const path = join(home, 'projects/p/a.jsonl')
  writeFileSync(path, '{}\n')
  chmodSync(path, 0)
  const { stdout, status } = usagewise(['check'], { CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, USAGEWISE_HOME: home })
  assert.equal(status, 0)
  assert.match(stdout, /could not be read: 1\./)
  chmodSync(join(home, 'projects/p'), 0)
  assert.match(
    usagewise(['check'], { CLAUDE_CONFIG_DIR: home, CODEX_HOME: home, USAGEWISE_HOME: home }).stdout,
    /could not be read: 1\./
  )
  chmodSync(join(home, 'projects/p'), 0o700)
})

test('a pipe or a model gets plain text, and a colour only when it is asked for', () => {
  const home = { CLAUDE_CONFIG_DIR: tmpdir(), NO_COLOR: '' }
  assert.ok(!usagewise(['help'], { ...home, FORCE_COLOR: '' }).stdout.includes('\x1b'))
  assert.ok(usagewise(['help'], { ...home, FORCE_COLOR: '1' }).stdout.includes('\x1b[1m'))
  assert.ok(!usagewise(['help'], { ...home, FORCE_COLOR: '1', NO_COLOR: '1' }).stdout.includes('\x1b'))
})

test('the skill downloads the version it belongs to', () => {
  const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
  const { version } = JSON.parse(read('package.json'))
  assert.ok(read('skills/usagewise/SKILL.md').includes(`github:shieldsdigitalventures/usagewise#v${version}`))
  assert.deepEqual(
    [JSON.parse(read('.claude-plugin/plugin.json')).version, JSON.parse(read('.codex-plugin/plugin.json')).version],
    [version, version]
  )
})

test('of a chat that was carried on only the asked days count, and equal steps are two when the total grew', async () => {
  const usage = { input_tokens: 1_000, output_tokens: 10 }
  const old = answer('a', usage, { timestamp: '2026-01-01T00:00:00Z' })
  const path = log(
    old,
    answer('b', { input_tokens: 0, cache_read_input_tokens: 1_000, output_tokens: 10 }, { timestamp: '2026-02-01T00:00:00Z' })
  )
  const { steps, begin, added, output } = await claudeChat(path, new Set(), Date.parse('2026-01-20'))
  assert.deepEqual([steps, begin, added, output], [1, 500, 0, 250])
  assert.equal((await claudeChat(log(old), new Set(), Date.parse('2026-01-20'))).steps, 0)
  const count = (total) => ({
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: { last_token_usage: { ...usage, cached_input_tokens: 0 }, total_token_usage: { total } }
    }
  })
  assert.equal((await codexChat(log(count(1), count(1), count(2)))).steps, 2)
})

test('fast mode is pointed out when the settings turn it on, and only then', () => {
  const folder = mkdtempSync(join(tmpdir(), 'fast-'))
  const before = [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME]
  Object.assign(process.env, { CLAUDE_CONFIG_DIR: folder, CODEX_HOME: folder })
  assert.deepEqual([fastMode(true), fastMode(false)], [false, false])
  writeFileSync(join(folder, 'settings.json'), '{ "fastMode": true }')
  writeFileSync(join(folder, 'config.toml'), 'service_tier = "fast"\n')
  assert.deepEqual([fastMode(true), fastMode(false)], [true, true])
  writeFileSync(join(folder, 'config.toml'), '# service_tier = "fast"\n[profiles.quick]\nservice_tier = "fast"\n')
  assert.equal(fastMode(false), false)
  for (const [i, name] of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME'].entries()) {
    if (before[i] === undefined) delete process.env[name]
    else process.env[name] = before[i]
  }
  assert.match(report('Codex', [chat()], { fast: true }).join('\n'), /1\. Turn off fast mode/)
  assert.ok(!report('Claude Code', [chat()]).join('\n').includes('fast mode'))
})
