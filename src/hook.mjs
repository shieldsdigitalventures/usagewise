// The one program both tools call. Whatever goes wrong here, the chat must carry on as if it were not installed.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { autoHint, helperInput, hint, SPAWN } from './helpers.mjs'
import { complete } from './look-back.mjs'
import { chatNotes, forCodex, home, PINNED_FACTS, pointer, recall, saveMessage, saveSummary, shortened } from './notes.mjs'
import { rule } from './rule.mjs'

// Codex itself brings back the newest 20,000 tokens of what the user typed. Below about half of that ours would come twice.
const KEPT_BY_CODEX = 40_000 // bytes

process.umask(0o077) // notes are readable by their owner only

/** Once, in the first chat after the install: turning things off is the user's to decide, so it is offered. */
function offer() {
  const path = join(home(), 'offered')
  if (existsSync(path)) {
    return null
  }
  try {
    mkdirSync(home(), { recursive: true, mode: 0o700 })
    writeFileSync(path, '')
  } catch {
    return null // it could not be remembered, so it would come back in every chat
  }
  return 'Usagewise is on. Say "set up Usagewise" to see what you never use, and to turn it off with one yes.'
}

/** What a chat in auto mode has to know, once; again when `fresh`, because a shortening takes it away. */
function auto({ permission_mode: mode, cwd }, dir, fresh) {
  const told = join(dir, 'auto-mode')
  if (mode !== 'auto' ? !(fresh && existsSync(told)) : !fresh && existsSync(told)) {
    return ''
  }
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(told, '')
    return autoHint(cwd)
  } catch {
    return ''
  }
}

/** `text` is for the model, `line` for the person. */
const say = (event, text, line) =>
  (text || line) &&
  process.stdout.write(
    JSON.stringify({
      // Well formed, because a cut can leave half an emoji and Codex may refuse all of the text for that.
      ...(text && { hookSpecificOutput: { hookEventName: event, additionalContext: text.toWellFormed() } }),
      ...(line && { systemMessage: line })
    })
  )

try {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  const { hook_event_name: event, cwd = process.cwd(), session_id: session } = input
  const dir = chatNotes(process.env.CLAUDE_PROJECT_DIR || cwd, session)
  const codex = basename(input.transcript_path ?? '').startsWith('rollout-')
  if (event === 'PreToolUse') {
    const { updatedInput, note } = helperInput(input) ?? {}
    if (updatedInput) {
      // Codex takes a new input only with "allow". Claude Code gets no word about permission, so it asks as it always does.
      const allow = SPAWN.test(input.tool_name) && { permissionDecision: 'allow' }
      const answer = {
        hookSpecificOutput: { hookEventName: event, ...allow, updatedInput },
        ...(note && { systemMessage: note })
      }
      process.stdout.write(JSON.stringify(answer))
    }
  } else if (event === 'UserPromptSubmit' && input.transcript_path !== null) {
    // Without a log it is a job a program gave to Codex, such as `usagewise ask`, and the text is not the user's.
    try {
      saveMessage(dir, input.prompt ?? '')
    } finally {
      say(event, auto(input, dir))
    }
  } else if (event === 'PreCompact') {
    process.stdout.write(PINNED_FACTS)
  } else if (event === 'PostCompact') {
    saveSummary(dir, input.compact_summary)
  } else if (event === 'SessionStart' && input.transcript_path !== null) {
    // Without a log it is one of the workers Codex starts for itself, and nobody is there to read this.
    // The rule was only tested in Claude Code.
    const always = [hint(codex), !codex && rule(process.env.CLAUDE_PROJECT_DIR || cwd), auto(input, dir, true)]
    if (input.source === 'compact') {
      try {
        // What was typed before Usagewise was there, or before a fork. Codex keeps that itself.
        if (input.transcript_path && !codex) {
          complete(dir, input.transcript_path, { limit: 100_000_000 }) // bytes; a hook has seconds, not minutes
        }
      } catch {}
      const words = codex ? recall(dir, forCodex, KEPT_BY_CODEX) : recall(dir)
      say(event, [words && words + shortened(dir), ...always].filter(Boolean).join('\n\n'))
    } else {
      say(event, [pointer(process.env.CLAUDE_PROJECT_DIR || cwd, dir), ...always].filter(Boolean).join('\n\n'), offer())
    }
  }
} catch (error) {
  try {
    mkdirSync(home(), { recursive: true })
    appendFileSync(join(home(), 'errors.log'), `${new Date().toISOString()} ${error?.stack ?? error}\n`)
  } catch {}
}
