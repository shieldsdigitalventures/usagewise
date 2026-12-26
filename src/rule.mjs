// How a chat gets to the same result with less: the short way, no more than the job needs, and no rabbit holes.
// The idea of asking for the smallest whole solution is Ponytail's (MIT, github.com/DietrichGebert/ponytail); the words are ours.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { home } from './notes.mjs'
import { claudePlugins, text } from './plugins.mjs'

// Short, because after a shortening it shares 10,000 characters with the user's own words.
export const RULE = `[Usagewise] Same quality, less work:
- First settle what is really asked, how much of it is really needed, and the easiest way that fully does it. Take that way.
- Look around only until you know where the change goes and what depends on it. Read nothing twice.
- Use what the project or the language already has. Add nothing nobody asked for.
- Decide once. When two tries at the same thing fail, step back: find the cause, take a simpler way, or ask.
- Run only the checks this change needs: its own tests while you work, everything once at the end if it can reach further. What passed stays passed until something changes, chance aside. Compare with the old code only to explain a failure. Room to think is no reason for another round. New logic that can break gets one test.
- Stop when it works, and report in a few lines.
Never save on understanding the problem, bad input, security, data that could be lost, or anything the user asked for. A review or research they want in depth gets all of it.`

export const ruleFile = () => join(home(), 'rule')

/** The rule for a new chat, or null. Ponytail says much the same, so next to it ours stays quiet, unless the user turned it on. */
export function rule(project) {
  try {
    const set = text(ruleFile()).trim()
    return set === 'off' || (set !== 'on' && claudePlugins(project).some(({ name }) => name === 'ponytail')) ? null : RULE
  } catch {
    return null // the user's own words come in the same answer, and they matter more
  }
}

/** `tune --rule`: shows the rule and whether new chats get it; --apply and --undo turn it on and off. */
export function tuneRule({ apply = false, undo = false }) {
  if (apply || undo) {
    mkdirSync(home(), { recursive: true, mode: 0o700 })
    writeFileSync(ruleFile(), undo ? 'off' : 'on', { mode: 0o600 })
    return undo
      ? 'New chats no longer get the rule. To turn it on again: usagewise tune --rule --apply'
      : 'New Claude Code chats with the Usagewise plugin get the rule. To turn it off: usagewise tune --rule --undo'
  }
  const on = rule(process.cwd())
  const here = claudePlugins().some(({ name }) => name === 'usagewise')
  return [
    RULE,
    '',
    ...(here ? [] : ['It needs the Usagewise plugin, which is not installed in Claude Code here.']),
    on
      ? 'This is on in new Claude Code chats with the Usagewise plugin. To turn it off: usagewise tune --rule --undo'
      : 'This is off, by you or because Ponytail is on, which says much the same. To turn it on: usagewise tune --rule --apply'
  ].join('\n')
}
