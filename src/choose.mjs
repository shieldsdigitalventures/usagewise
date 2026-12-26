// Picks a model and an effort for a helper from what its job asks for. Rules instead of a model: free, and the same every time.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs'

const words = (list) => new RegExp(`(?<!\\w)(?:${list})(?!\\w)`, 'i')

const AGAIN = /^\W*second try\b|\bsecond try\W*$/i
// Words of work where a mistake is expensive or hard to see. They count wherever they stand.
const HARD = words(
  'review\\w*|audit\\w*|secur\\w+|vulnerab\\w+|threat|architect\\w*|design|plan|planning|debug\\w*|diagnos\\w+|investigat\\w+|root cause|why|races?|deadlocks?|concurren\\w+|migrat\\w+|o?auth(?!ors?\\b)\\w*|login|passwords?|payments?|billing|charg\\w+|refunds?|ledger|encrypt\\w+|crypto\\w*|proof|prove|critique|critic|evaluat\\w+|assess\\w*|analy[sz]\\w+|compare|decide|judge|rank|score|skeptic\\w*|refut\\w+|adversar\\w+|strategy|trade ?offs?|validat\\w+|verif\\w+|correctness|inject\\w*|exploit\\w*|bypass\\w*|corrupt\\w*|data loss|leak\\w*|backdoors?|sandbox\\w*|crash\\w*|flaky|intermittent|outage|incident|regress\\w*|hangs?|hung|broke|bottom of|prod|production|permissions?|tenan\\w+|xss|csrf|ssrf|double.?spend\\w*|secrets?|privacy|synthes\\w+|merge|combine|consolidat\\w+|causes?|unsafe|rls|cors|force.?push\\w*|thread.?saf\\w+|lock.?free|distributed|consensus|leader election|raft|paxos|kernel|iam|cve|jwt|terraform|kubectl|path traversal|access (?:control|checks?|rights)|session (?:expir\\w+|handling|fixation)|sicherheit\\w*|s[eé]curit[eé]|seguridad'
)
// A change can sound easy and still break what cannot be brought back. This also counts in the job's full text.
const RISK = words(
  'force.?push\\w*|push --force|not null|backfill\\w*|drop (?:table|column|database)|truncate table|(?:delet\\w+|remov\\w+|purg\\w+|wip(?:e|ing)|drop|get rid of) [^.\\n]{0,60}\\b(?:accounts?|users?|customers?|database|records|rows|backups?|buckets?|volumes?|clusters?)|(?:in|on|to|from|against) prod(?:uction)?|charge (?:the |a )?(?:cards?|customers?)'
)
// Says nothing about the work.
const VAGUE =
  /^\W*(?:fix|do|run|finish|complete|build|test|continue|update|change)?\W*(?:it|this|that|them|all|everything|task|step|job|phase)?\W*\d*\W*$/i
const MAKE = words(
  'fix\\w*|add\\w*|writ(?:e|ing)|creat\\w+|implement\\w*|updat\\w+|chang\\w+|remov\\w+|delet\\w+|renam\\w+|replac\\w+|refactor\\w*|build|port|convert\\w*|upgrad\\w+|wire|integrat\\w+|split|mov(?:e|ing)|extract|introduc\\w+|clean ?up|format|tests?|document\\w*|generat\\w+|improv\\w+|simplif\\w+|run|execut\\w+|install|finish|complete|polish|bump|sort|translat\\w+|edit|phase|step|task|commit|get\\b.*\\b(?:passing|green|working|to (?:pass|work|run|build))'
)
const AND_MAKE = new RegExp(
  `(?:\\band\\b|\\bthen\\b|[&+,/])\\s*(?:${MAKE.source}|(?:repair|re?solve|patch|drop|purge|wipe|kill|revoke)\\b)`,
  'i'
)
const LOOK = words(
  'find|grep|which files?|explain|search\\w*|explor\\w+|locat\\w+|list|look ?up|look for|get|read|summar\\w+|scan|map|count|fetch|gather|collect|show|identify|where|understand|trace|examine|inspect|survey|research|inventory|study|catalog\\w*|deep dive'
)
const CHECK = /(?:^|[:/])\W*check\b/i // "check the changes" is a review, not a change
// "Find bugs" needs a sharp eye, and "summarize the findings" is where a job's result is made.
const JUDGE =
  /\b(?:bugs?|problems|mistakes|flaws|holes|gaps|weaknesses|risks|edge cases|ways)\b|\bfind\b.*\b(?:(?<!github )issues|errors|wrong|bottlenecks)\b|\b(?:results|findings|reports|impact|align\w*|consisten\w+|contradict\w+|sensitive|vs|versus)\b/i

// "Find the login code" is about something risky, but only finds it. So when Explore, which can change nothing, has a job that
// begins with one of these, its subject does not count. "Find bugs in the login code" is still hard, for the bugs.
const PLAIN = /^\W*(?:find|explore|search|locate|list|look ?up|look for|get|read|fetch|gather|collect|show|map|trace|grep|summari[sz]e|research|check)\b/i
const SUBJECT = words(
  '(?<!(?:and|then|[&+,/]) )(?:review\\w*|audit)|architect\\w*|design|plan|planning|migrat\\w+|o?auth(?!ors?\\b)\\w*|login|passwords?|payments?|billing|charg\\w+|refunds?|ledger|encrypt\\w+|crypto\\w*|sandbox\\w*|inject\\w*|validation|validators?|vulnerability|permissions?|tenan\\w+|secrets?|privacy|merge|strategy|incident|prod|production|iam|jwt|rls|cors|terraform|kubectl|access (?:control|checks?|rights)|session (?:expir\\w+|handling)'
)

/** What a job is: a second try, hard, a change, something to look up, or null when the words do not say. */
export function kindOf({ subagent_type: type, description = '', prompt = '' }) {
  const job = description.replace(/[-_]/g, ' ')
  if (AGAIN.test(job)) {
    return 'again'
  }
  const explores = type === 'Explore' && PLAIN.test(job)
  const work = explores ? job.replace(new RegExp(SUBJECT, 'gi'), '') : job
  if (type === 'Plan' || HARD.test(work)) {
    return 'hard'
  }
  if (job.length < 100 && VAGUE.test(job)) {
    return null
  }
  // The first of these words counts: "find the test" only looks. "Find and fix" does not.
  const [make, look] = [MAKE, LOOK].map((kind) => job.search(kind))
  const looks = look >= 0 && (make < 0 || look < make)
  // Explore cannot change anything, whatever its text talks about.
  const risky = !explores && (CHECK.test(job) || RISK.test(type === 'Explore' ? job : `${job}\n${prompt}`))
  if (risky || (JUDGE.test(job) && (explores || looks || make < 0))) {
    return 'hard'
  }
  // Explore cannot change files, so whatever it is told to do, it looks. Words we do not know stay unclear.
  if (type === 'Explore' ? explores || looks || make >= 0 : looks && !AND_MAKE.test(job)) {
    return 'look'
  }
  if (!looks && make < 0) {
    return null
  }
  return 'make'
}

const LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'] // the last two are Codex only
const lower = (a, b) => (LEVELS.indexOf(a) < LEVELS.indexOf(b) ? a : b)

// From cheap to strong. A model that is not here is left alone.
const CLAUDE = { ranks: [/haiku/, /sonnet/, /opus/, /fable/], look: /haiku/, make: /sonnet/ }
const CODEX = { ranks: [/luna/, /terra/, /sol/, /astra/], look: /luna/, make: /sol/ }

/**
 * `model` and `effort` for a helper of a chat with this model and effort. What is missing stays as the chat has it.
 * `offered` are the models this account surely has: a helper on a model that is not there would not start.
 */
export function choose(job, chat) {
  const kind = kindOf(job)
  const { ranks, ...fits } = /^(?:gpt-|codex)/.test(chat.model ?? '') ? CODEX : CLAUDE
  const wanted = fits[kind] && chat.offered?.find((name) => fits[kind].test(name))
  const rank = (model) => ranks.findIndex((name) => name.test(model ?? ''))
  const model = wanted && rank(wanted) < rank(chat.model) ? wanted : undefined
  const own = (LEVELS.includes(chat.effort) ? chat.effort : undefined) ?? (model || kind === 'again' ? 'high' : undefined) // not known: leave it, unless the model changes
  // Our reviewers found as much at high as at max, for a fifth of the cost. So max is never passed on.
  const effort = kind === 'again' ? 'xhigh' : own && lower(own, kind === 'hard' || kind === null ? 'xhigh' : 'high')
  return {
    kind,
    ...(model && { model }),
    ...(effort && (model || effort !== chat.effort) && !/^(?:none|minimal)$/.test(effort) && { effort })
  }
}

const LONGEST_SCRIPT = 524_288 // characters; Claude Code refuses more

/** Where the first statement of a workflow script ends: `export const meta = {...}`, which has to stay the first. -1 without one. */
function afterMeta(script) {
  const start = /^(?:\s|\/\/.*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*export\s+const\s+meta\s*=\s*(?=\{)/.exec(script)?.[0].length
  let depth = 0
  for (const { 0: part, index } of start
    ? script.slice(start).matchAll(/'(?:[^'\\]|\\[^])*'|"(?:[^"\\]|\\[^])*"|`(?:[^`\\]|\\[^])*`|\/\/.*|\/\*[^]*?\*\/|[{}]/g)
    : []) {
    depth += part === '{' ? 1 : part === '}' ? -1 : 0
    if (depth === 0) {
      return start + index + 1
    }
  }
  return -1
}

/**
 * The script of a workflow, in which each agent without a model or effort of its own gets one that fits its label. The script
 * itself stays as it is, word for word and line for line: only what `agent` means is changed before its first line. The rules go
 * along in its text, because it runs apart from everything else. Null when there is nothing to do. `own`: the types that have a
 * file of the user's.
 */
export function inWorkflow(script, chat, { model: anyModel = true, effort: anyEffort = true, own = [] } = {}) {
  const NAME = 'agentThatFits'
  const at = afterMeta(script)
  if (
    at < 0 ||
    /^\s*,/.test(script.slice(at)) ||
    !/\bagent\b/.test(script.slice(at)) ||
    script.includes(NAME) ||
    /\bfunction\s+agent\b/.test(script)
  ) {
    return null
  }
  // What only looks gets the middle model here too. In our own workflows 4 in 10 of those turned out to be long jobs.
  const jobs = { again: 'second try', hard: 'review', make: 'fix the date', look: 'fix the date', null: '' }
  const sets = Object.fromEntries(
    Object.entries(jobs).map(([kind, description]) => {
      const { model, effort } = choose({ description }, chat)
      return [kind, { ...(anyModel && model && { model }), ...(anyEffort && effort && { effort }) }]
    })
  )
  if (Object.values(sets).every((set) => Object.keys(set).length === 0)) {
    return null
  }
  const types = ['general-purpose', 'Explore', 'Plan', 'claude'].filter((type) => !own.includes(type))
  // When the script has an `agent` of its own, this fails and changes nothing.
  const changed = `${script.slice(0, at)}; try { agent = ${NAME}(agent) } catch {} ${script.slice(at)}

// Added by Usagewise: an agent without a model or effort of its own gets one that fits its label. To undo it in a saved
// workflow, delete this function and the "try { agent = ... }" behind meta.
function ${NAME}(agent) {
  const AGAIN = ${AGAIN}, HARD = ${HARD}, MAKE = ${MAKE}, AND_MAKE = ${AND_MAKE}, LOOK = ${LOOK}, JUDGE = ${JUDGE}, CHECK = ${CHECK}, RISK = ${RISK}, VAGUE = ${VAGUE}, PLAIN = ${PLAIN}, SUBJECT = ${SUBJECT}
  ${kindOf}
  return (prompt, options, ...rest) => {
    const type = options?.agentType
    const fits = type && !${JSON.stringify(types)}.includes(type)
      ? {}
      : ${JSON.stringify(sets)}[kindOf({ subagent_type: type, description: String(options?.label ?? ''), prompt: String(prompt) })]
    return agent(prompt, { ...fits, ...options }, ...rest)
  }
}
`
  return changed.length > LONGEST_SCRIPT ? null : changed
}

const BLOCK = 1_000_000 // bytes

/** The last match in a log. Reads it from the end, because logs can be hundreds of megabytes. */
function last(path, pattern) {
  let file
  try {
    file = openSync(path, 'r')
    const { size } = fstatSync(file)
    let found
    // Each block reaches a little into the one after it, so a match between two is seen.
    for (let from = size; from > 0 && !found;) {
      const to = Math.min(size, from + 200)
      from = Math.max(0, from - BLOCK)
      const part = Buffer.alloc(to - from)
      readSync(file, part, 0, part.length, from)
      found = [...part.toString('utf8').matchAll(pattern)].at(-1)?.[1]
    }
    return found
  } catch {
    return undefined // no log yet
  } finally {
    if (file !== undefined) closeSync(file)
  }
}

/** The model that answered last in a Claude Code log. */
export const lastModel = (path) => last(path, /"model":"(claude-[^"]+)"/g)

/** The effort of the last turn in a Codex log. */
export const lastEffort = (path) => last(path, /"effort":"(none|minimal|low|medium|high|xhigh|max|ultra|persistent)"/g)
