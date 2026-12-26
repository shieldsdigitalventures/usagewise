// Shows what used the most on this computer lately. Reads the logs both tools keep; changes and sends nothing.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import { logs, rows, skipped } from './logs.mjs'
import { bar, bold, busy, dim, roomy, short, table, wrap } from './look.mjs'
import { home } from './notes.mjs'
import { claudePlugins, claudeSettings, codexConfig, codexPlugins, tables, text } from './plugins.mjs'
import { priceOf } from './prices.mjs'
import { median, saved } from './tune.mjs'

const sum = (values) => values.reduce((total, value) => total + value, 0)
const n = (value) => Math.round(value).toLocaleString('en-US')
const many = (count, what) => `${n(count)} ${what}${count === 1 ? '' : 's'}`
const k = (value) => (value < 1_000 ? n(value) : `${n(value / 1_000)},000`)

const BREAK = 5 * 60_000 // the shortest time after which a cache is gone

const newChat = () => ({
  steps: 0,
  start: 0,
  size: 0,
  last: 0,
  shrinks: [],
  backs: [],
  skillsBack: [],
  reread: 0,
  begin: 0,
  added: 0,
  output: 0,
  thinking: 0,
  again: 0,
  models: {},
  efforts: {},
  folder: undefined
})

/**
 * Adds what one step cost. `cached` tokens were read from the cache; `fresh` ones were not, and cost `each` with saving them.
 * `begin` is the start-up text: what the first step read, and the same again on every later step. Fresh text is only new as
 * far as the chat grew: the rest is old text that had left the cache, for example during a break.
 */
function step(chat, { model, effort, cached, fresh, each, written, thought = 0, when }) {
  const { read, written: perWritten } = priceOf(model, cached + fresh)
  const first = chat.start === 0
  if (chat.backs.length < chat.shrinks.length) {
    chat.backs.push(cached + fresh) // the first step after a shortening
  }
  const old = first ? fresh : Math.max(0, Math.min(fresh, chat.size - cached))
  chat.start ||= cached + fresh
  chat.size = cached + fresh
  const inStart = Math.min(cached, chat.start)
  const oldInStart = Math.max(0, Math.min(old, chat.start - cached))
  const parts = {
    begin: inStart * read + oldInStart * each,
    reread: (cached - inStart) * read + (old - oldInStart) * each,
    added: (fresh - old) * each,
    output: written * perWritten
  }
  chat.steps += 1
  for (const [part, cost] of Object.entries(parts)) {
    chat[part] += cost
  }
  chat.thinking += thought * perWritten
  // Within minutes it left the cache for another reason, such as a change of model.
  const now = Date.parse(when) || chat.last
  chat.again += !first && now - chat.last >= BREAK ? old * each : 0
  chat.last = now
  const used = sum(Object.values(parts))
  chat.models[model] = (chat.models[model] ?? 0) + used
  if (effort) {
    chat.efforts[effort] = (chat.efforts[effort] ?? 0) + used
  }
}

/** After a shortening only the start-up text is old: the summary and the files that come back are new. */
function shortened(chat, size) {
  chat.shrinks.push(size)
  chat.size = Math.min(chat.size, chat.start)
}

/** A chat that was carried on: what is older than `since` was read to know its size, and does not count. */
function onlySince(chat, since, when) {
  if (since && !chat.inside && when && Date.parse(when) >= since) {
    const { start, size, folder, began } = chat
    Object.assign(chat, newChat(), { start, size, folder, began, inside: true, ...(chat.plans && { plans: [] }) })
  }
}

/** `seen`: the answers counted so far, also from other logs, because a branch of a chat starts with a copy of it. */
export async function claudeChat(path, seen = new Set(), since = 0) {
  const chat = { ...newChat(), lean: true, carried: false }
  let answer = {} // the last one counted
  for await (const row of rows(path, /"usage"|"compact_boundary"|"skill_listing"|"invoked_skills"/)) {
    onlySince(chat, since, row.timestamp)
    if (row.subtype === 'compact_boundary') {
      shortened(chat, row.compactMetadata?.preTokens ?? chat.size)
      continue
    }
    if (row.attachment?.type === 'skill_listing') {
      chat.lean = false // usagewise run and other bare jobs list no skills
      chat.carried ||= row.attachment.names?.some((name) => name.startsWith('usagewise:')) ?? false
      continue
    }
    if (row.attachment?.type === 'invoked_skills') {
      chat.skillsBack.push(sum((row.attachment.skills ?? []).map(({ content = '' }) => content.length)) / 4)
      continue
    }
    const { id, model, usage } = row.message ?? {}
    if (row.type !== 'assistant' || !usage) {
      continue
    }
    const { input_tokens: plain = 0, cache_read_input_tokens: cached = 0, cache_creation_input_tokens: kept = 0 } = usage
    const fresh = plain + kept
    if (cached + fresh === 0) {
      continue // the request failed
    }
    const { output_tokens: written = 0 } = usage
    if (seen.has(id)) {
      chat.start ||= cached + fresh
      chat.size = cached + fresh
      if (id === answer.id && written > answer.written) {
        // Early 2026 versions logged the start of an answer first, with next to nothing written.
        const missed = (written - answer.written) * priceOf(model, cached + fresh).written
        chat.output += missed
        chat.models[model] = (chat.models[model] ?? 0) + missed
        answer.written = written
      }
      continue
    }
    seen.add(id)
    answer = { id, written }
    chat.folder ??= row.cwd
    chat.began ??= row.timestamp
    const short = usage.cache_creation?.ephemeral_5m_input_tokens ?? 0
    const each = fresh ? ((plain + short * 1.25 + (kept - short) * 2) / fresh) * priceOf(model, cached + fresh).fresh : 0
    const thought = usage.output_tokens_details?.thinking_tokens
    step(chat, { model, effort: row.effort, cached, fresh, each, written, thought, when: row.timestamp })
  }
  return since && !chat.inside ? { ...chat, steps: 0 } : chat
}

export async function codexChat(path, seen = new Set(), since = 0) {
  const chat = { ...newChat(), helper: false, lean: false, carried: false, plans: [] }
  let last = ''
  let model
  let effort
  for await (const row of rows(path, /"token_count"|"compacted"|"turn_context"|"session_meta"|- usagewise:/)) {
    onlySince(chat, since, row.timestamp)
    if (row.type === 'session_meta') {
      chat.helper = row.payload?.thread_source === 'subagent'
      chat.lean = row.payload?.originator === 'codex_exec'
      continue
    }
    if (row.type === 'turn_context') {
      model = row.payload?.model
      effort = row.payload?.effort
      chat.folder ??= row.payload?.cwd
      chat.began ??= row.timestamp
      continue
    }
    if (row.type === 'compacted') {
      shortened(chat, chat.size)
      continue
    }
    if (row.payload?.role === 'developer') {
      chat.carried = true
      continue
    }
    const usage = row.payload?.info?.last_token_usage
    const key = JSON.stringify(row.payload?.info?.total_token_usage ?? usage) // the same count is sometimes logged twice
    if (!usage || key === last || !usage.input_tokens) {
      continue
    }
    last = key
    // A branch of a chat can start with a copy of it. Only the first count of two different chats can be the same by chance.
    if (row.payload.info.total_token_usage?.input_tokens > usage.input_tokens) {
      if (seen.has(key)) {
        chat.start ||= usage.input_tokens
        chat.size = usage.input_tokens
        continue
      }
      seen.add(key)
    }
    const cached = usage.cached_input_tokens ?? 0
    const fresh = usage.input_tokens - cached
    const before = cost(chat)
    step(chat, {
      model,
      effort,
      cached,
      fresh,
      each: priceOf(model).fresh,
      written: usage.output_tokens ?? 0,
      when: row.timestamp
    })
    const { used_percent: used, window_minutes: minutes, resets_at: ends } = row.payload.rate_limits?.primary ?? {}
    if (used !== undefined && ends) {
      const id = Math.round(ends / 3600) // the end moves by a few seconds from step to step
      let plan = chat.plans.find((one) => one.id === id)
      if (!plan) {
        plan = { id, ends, minutes, from: used, to: used, when: row.timestamp, spent: 0 }
        chat.plans.push(plan)
      }
      plan.from = Math.min(plan.from, used)
      plan.spent += cost(chat) - before
      if (row.timestamp >= plan.when) {
        Object.assign(plan, { to: used, when: row.timestamp })
      }
    }
  }
  return since && !chat.inside ? { ...chat, steps: 0 } : chat
}

/** How much of the plan Codex says is used, and what one percent of it went with. Claude Code does not log this. */
function planLine(chats, now = Date.now() / 1000) {
  const all = chats.flatMap(({ plans = [] }) => plans)
  const last = all.toSorted((a, b) => a.when.localeCompare(b.when)).at(-1)
  if (!last || last.ends < now) {
    return []
  }
  const same = all.filter(({ id }) => id === last.id)
  const points = last.to - Math.min(...same.map(({ from }) => from))
  const each = sum(same.map(({ spent }) => spent)) / 1e6 / points
  const span = last.minutes >= 1_440 ? `${Math.round(last.minutes / 1_440)}-day` : `${Math.round(last.minutes / 60)}-hour`
  const price = points >= 5 ? `; 1% went with about $${each.toFixed(2)} at API prices` : ''
  return [['Your plan', `${last.to}% of the ${span} limit used${price}`]]
}

const cost = ({ begin, added, reread, output }) => begin + added + reread + output
const line = (ranked) => ranked.map(({ key, share }) => `${key} ${share}`).join(', ')

/** Folders by their last two parts, or more when that would make two of them look the same. */
function shorter(ranked, parts = 2) {
  const named = ranked.map(({ key, share }) => ({ key: key.split(/[\\/]/).filter(Boolean).slice(-parts).join('/'), share }))
  return new Set(named.map(({ key }) => key)).size === ranked.length || parts > 20 ? named : shorter(ranked, parts + 1)
}

const FEW = 5 // chats, before a share or a comparison says anything

/** Whether the user's own settings ask for faster answers, which cost more. */
export const fastMode = (claude) =>
  claude
    ? /"fastMode"\s*:\s*true/.test(text(claudeSettings()))
    : /^[ \t]*service_tier[ \t]*=[ \t]*["'](?:fast|priority)["']/m.test(tables(text(codexConfig())).split(/^[ \t]*\[/m)[0])

/**
 * What there is to say about one tool: where usage went, then only the advice its numbers call for. Nothing without chats.
 * `tuned`: when tune changed the settings. `installed`: when Usagewise came to this tool. `saved`: the chats with notes. `fast`: fast mode is on.
 */
export function facts(name, all, { tuned, installed, saved, fast } = {}) {
  const chats = all.filter(({ steps }) => steps > 0)
  if (chats.length === 0) {
    return
  }
  const own = chats.filter(({ helper, lean }) => !helper && !lean) // jobs that load next to nothing say nothing about a new chat
  const starts = [true, false].map((after) =>
    own.filter(({ began }) => tuned && began > tuned === after).map(({ start }) => start)
  )
  const since = installed ? own.filter(({ began, carried }) => carried && Date.parse(began) > installed) : []
  const total = sum(chats.map(cost))
  const share = (value) => `${Math.round((100 * value) / total)}%`
  const brief = own.filter(({ steps }) => steps <= 15)
  const shrinks = chats.flatMap((chat) => chat.shrinks)
  const biggest = chats.toSorted((a, b) => cost(b) - cost(a))[0]
  const start = median((own.length ? own : chats).map((chat) => chat.start))
  const claude = name === 'Claude Code'
  /** The names with the most, biggest first, from [name, amount] pairs. */
  const ranked = (pairs, least) => {
    const sums = {}
    for (const [key, used] of pairs) {
      sums[key] = (sums[key] ?? 0) + used
    }
    return Object.entries(sums)
      .filter(([, used]) => used >= total * least)
      .toSorted((a, b) => b[1] - a[1])
      .map(([key, used]) => ({ key, share: share(used) }))
  }
  const models = ranked(
    chats.flatMap((chat) => Object.entries(chat.models)),
    0.01
  )
  const unknown = models.filter(({ key }) => priceOf(key).like)
  const efforts = ranked(
    chats.flatMap(({ efforts = {} }) => Object.entries(efforts)),
    0.01
  )
  const whom = ranked(
    chats.map((chat) => [chat.workflow ? 'helpers in workflows' : chat.helper ? 'other helpers' : 'your chats', cost(chat)]),
    0.01
  )
  const thinking = sum(chats.map(({ thinking = 0 }) => thinking)) / sum(chats.map(({ output }) => output))
  const folders = ranked(
    chats.map((chat) => [chat.folder ?? 'unknown', cost(chat)]),
    0.05
  ).slice(0, 4)
  const helpers = chats.filter(({ helper }) => helper)
  const hardest = sum(helpers.map(({ efforts = {} }) => efforts.max ?? 0))
  const inWorkflows = sum(chats.filter(({ workflow }) => workflow).map(cost))
  const again = sum(chats.map(({ again = 0 }) => again))
  const persistent = sum(chats.map(({ efforts = {} }) => efforts.persistent ?? 0))
  const backs = chats.flatMap(({ backs = [] }) => backs)
  const skillsBack = chats.flatMap(({ skillsBack = [] }) => skillsBack)
  const advice = [
    fast && [
      'Turn off fast mode when you do not need it.',
      claude
        ? 'It is on in your settings. Answers come sooner, but each token costs more, and on a plan it is paid from usage credits. /fast turns it off.'
        : 'It is on in ~/.codex/config.toml (service_tier). Answers come sooner, but on most plans they use up your limit faster.'
    ],
    hardest > total * 0.1 && [
      'Let helpers think less.',
      `Helpers used ${share(sum(helpers.map(cost)))}, and ${share(hardest)} of all was theirs at max effort, which they take over from your chat. See usagewise tune --helpers --effort high.`
    ],
    inWorkflows > total * 0.3 && [
      'Keep workflows small.',
      `Helpers in workflows used ${share(inWorkflows)}. In /config, "Dynamic workflow size" set to small makes Claude start fewer of them. ultracode starts workflows by itself.`
    ],
    again > total * 0.08 && [
      'Start a new chat after a long break.',
      `${share(again)} went to old text that had left the cache, and so was paid in full again. That happens after an hour without a message, and after five minutes in some settings.`
    ],
    persistent > total * 0.1 && [
      'Give persistent work a limit.',
      `Persistent mode used ${share(persistent)}. /goal turns it on, and it stays on until you type /persistent. A goal has no limit of its own unless you set max_goal_token_budget under [goals] in ~/.codex/config.toml.`
    ],
    since.length > 0 &&
      !since.some(({ id }) => saved.has(id)) && [
        'Turn on the notes.',
        `No chat since you installed or updated Usagewise (${n(since.length)} so far) saved your words. ${
          claude
            ? 'Type /hooks to see whether its hooks are there.'
            : 'Open Codex, type /hooks and approve the five Usagewise hooks.'
        }`
      ],
    start > 25_000 && [
      'Start smaller.',
      `A chat starts at ${k(start)} tokens before you type much, and every step reads that again. Run usagewise tune to see what each plugin${
        claude ? ' and connector' : ''
      } adds and which ones you never use.${
        backs.length >= FEW && median(backs) > 50_000
          ? ` After a shortening about ${k(median(backs))} tokens come back${
              skillsBack.length >= FEW ? `, ${k(median(skillsBack))} of them skills the chat used earlier` : ''
            }: usagewise tune --here --keep <plugin> loads only what this project needs.`
          : ''
      }`
    ],
    shrinks.length >= 5 &&
      median(shrinks) < 150_000 && [
        'Let chats grow longer.',
        `They are shortened at about ${k(median(shrinks))} tokens, and each time details are lost. ${
          claude
            ? 'Look for a low CLAUDE_CODE_AUTO_COMPACT_WINDOW.'
            : 'Look for a low model_auto_compact_token_limit in ~/.codex/config.toml.'
        }`
      ],
    chats.length > 3 &&
      cost(biggest) > total * 0.3 && [
        'Start a new chat for each job.',
        `One chat with ${n(biggest.steps)} steps used ${share(cost(biggest))} of it all, because every step reads the whole chat again. The smaller a new chat starts, the more this saves. The notes from the last chat stay in reach.`
      ],
    own.length >= FEW &&
      brief.length > own.length / 2 &&
      sum(brief.map(cost)) > total * 0.1 && [
        'Do small jobs in the chat you already have open.',
        `${n(brief.length)} of your ${n(own.length)} chats had 15 steps or fewer and used ${share(sum(brief.map(cost)))}.${
          claude ? ' Or give them to the usagewise:helper agent.' : ''
        }`
      ]
  ].filter(Boolean)
  const parts = [
    ['Reread', 'reread', 'the chat so far, on every step'],
    ['Start-up', 'begin', `about ${k(start)} tokens a chat, on every step too`],
    ['New text', 'added', 'files, command output, messages'],
    ['Written', 'output', `by the model${thinking ? `, ${Math.round(100 * thinking)}% of it thinking` : ''}`]
  ]
    .map(([label, key, what]) => ({ label, what, used: sum(chats.map((chat) => chat[key])) / total }))
    .toSorted((a, b) => b.used - a.used)
  const steps = sum(chats.map((chat) => chat.steps))
  const more = [
    ...planLine(chats),
    ...(whom.length > 1 ? [['By whom', line(whom)]] : []),
    ...(folders.length > 1 ? [['By folder', line(shorter(folders))]] : []),
    ...(models.length > 1 ? [['By model', line(models)]] : []),
    ...(efforts.length > 1 ? [['By effort', line(efforts)]] : []),
    ...(starts.every((side) => side.length >= FEW)
      ? [
          [
            'Since tune',
            `a new chat starts at about ${k(median(starts[0]))} tokens; before ${tuned.slice(0, 10)} it was ${k(median(starts[1]))}`
          ]
        ]
      : [])
  ]
  return {
    name,
    size: `${many(chats.length, 'chat')} and helpers, ${many(steps, 'step')}, shortened ${many(shrinks.length, 'time')}`,
    parts,
    more,
    unknown: unknown.map(({ key }) => `No price is known for ${key}, so it is counted like ${priceOf(key).like}.`),
    advice
  }
}

/** The same as lines for a terminal. */
export function report(...about) {
  const found = facts(...about)
  if (!found) {
    return []
  }
  const { name, size, parts, more, unknown, advice } = found
  return [
    `${bold(name)}  ${dim(size)}`,
    '',
    ...table(
      parts.map(({ label, what, used }) => [label, bold(`${Math.round(100 * used)}%`), ...(roomy ? [bar(used)] : []), dim(what)]),
      [1]
    ),
    '',
    ...(more.length ? [...table(more.map(([label, text]) => [label, dim(text)])), ''] : []),
    ...unknown.map((text) => wrap(text, '  ')),
    ...advice.flatMap(([title, text], i) => [wrap(`${bold(title)} ${text}`, `  ${i + 1}. `), '']),
    ...(advice.length ? [] : ['  Nothing here needs a change.', ''])
  ]
}

function chatsWithNotes() {
  const list = (folder) => {
    try {
      return readdirSync(folder)
    } catch {
      return [] // no notes yet, or a stray file such as .DS_Store
    }
  }
  const root = join(home(), 'notes')
  return new Set(list(root).flatMap((folder) => list(join(root, folder))))
}

/** What `facts` and `report` need to know about each tool, from the logs of these days. */
export async function gather(days) {
  const since = Date.now() - days * 86_400_000
  const read = async (tool, chat) => {
    const chats = []
    const seen = new Set()
    const paths = await logs(tool, days)
    for (const [i, path] of paths.entries()) {
      busy(`Reading the logs of ${tool === 'claude' ? 'Claude Code' : 'Codex'}: ${i + 1} of ${paths.length}`)
      const id = basename(path, '.jsonl').slice(-36) // Codex puts the date in front of it
      const helper = path.includes(`${sep}subagents${sep}`)
      const workflow = helper && path.includes(`${sep}workflows${sep}`)
      chats.push({ id, helper, workflow, ...(await chat(path, seen, since)) }) // one at a time: logs can be hundreds of megabytes
    }
    return chats
  }
  const claude = await read('claude', claudeChat)
  const codex = await read('codex', codexChat)
  const changes = Object.values(saved())
  const about = (tool, plugins) => ({
    tuned: changes.find((change) => change.tool === tool)?.when,
    installed: plugins.find(({ name }) => name === 'usagewise')?.installed,
    saved: chatsWithNotes(),
    fast: fastMode(tool === 'claude')
  })
  return [
    ['Claude Code', claude, about('claude', claudePlugins())],
    ['Codex', codex, about('codex', codexPlugins())]
  ]
}

export async function check(days) {
  const lines = (await gather(days)).flatMap((tool) => report(...tool))
  let errors = ''
  try {
    errors = readFileSync(join(home(), 'errors.log'), 'utf8')
  } catch {}
  return [
    bold(`Last ${days} days on this computer`),
    wrap('Shares are by API price. In our logs the Codex limit moved with that price.'),
    '',
    ...(lines.length ? lines : ['No chats found.']),
    ...(skipped.size ? [`Logs left out because they could not be read: ${skipped.size}.`] : []),
    ...(errors
      ? [`Saving notes failed ${errors.match(/^\d{4}-/gm)?.length ?? 0} times; see ${short(join(home(), 'errors.log'))}`]
      : [])
  ]
    .join('\n')
    .trimEnd()
}
