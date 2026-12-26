// Reads the logs of Claude Code and Codex when the panel asks. It changes nothing and sends nothing.
import { facts, gather } from '../src/check.mjs'
import { claudePlugins, codexPlugins } from '../src/plugins.mjs'

export const DAYS = 14

/** What the panel shows, as plain data. */
export async function usage() {
  const here = { 'Claude Code': claudePlugins, Codex: codexPlugins }
  return {
    at: Date.now(),
    days: DAYS,
    tools: (await gather(DAYS)).map(([name, chats, about]) => ({
      name,
      on: here[name]().some((plugin) => plugin.name === 'usagewise'),
      facts: facts(name, chats, about) ?? null
    }))
  }
}

export default function activate(orca) {
  let running
  // Two questions at once, such as a panel that was closed and opened again, share one read of the logs.
  orca.panels.handle('usage', () => (running ??= usage().finally(() => (running = undefined))))
}
