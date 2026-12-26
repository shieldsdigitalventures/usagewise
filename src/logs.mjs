// Finds and reads the logs Claude Code and Codex keep on this computer.
import { createReadStream, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
export const codexHome = () => process.env.CODEX_HOME || join(homedir(), '.codex')

/** The logs and folders that could not be read, so a report can say that it is not complete. */
export const skipped = new Set()

async function* files(folder) {
  let entries = []
  try {
    entries = await readdir(folder, { withFileTypes: true })
  } catch (error) {
    if (error.code !== 'ENOENT') {
      skipped.add(folder)
    }
  }
  for (const entry of entries) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) {
      yield* files(path)
    } else if (path.endsWith('.jsonl')) {
      yield path
    }
  }
}

/** The logs of one tool that were written to in the last `days` days. */
export async function logs(tool, days) {
  const since = Date.now() - days * 86_400_000
  const found = []
  for await (const path of files(tool === 'codex' ? join(codexHome(), 'sessions') : join(claudeHome(), 'projects'))) {
    if (statSync(path, { throwIfNoEntry: false })?.mtimeMs >= since) {
      found.push(path)
    }
  }
  return found
}

/**
 * Each row of a log that matches `wanted`, which looks for plain ASCII. A log that cannot be read is skipped, not fatal.
 * Logs can be a gigabyte together and most lines are not wanted, so only the wanted ones are decoded.
 */
export async function* rows(path, wanted) {
  const parsed = (line) => {
    try {
      return wanted.test(line.toString('latin1')) ? JSON.parse(line.toString('utf8')) : undefined
    } catch {
      return undefined // the last line of a running chat can be half written
    }
  }
  let rest = [] // the pieces of a line that is not complete yet
  try {
    for await (const piece of createReadStream(path, { highWaterMark: 1_048_576 })) {
      let from = 0
      for (let end = piece.indexOf(10); end >= 0; end = piece.indexOf(10, from)) {
        const line = piece.subarray(from, end)
        const row = parsed(rest.length ? Buffer.concat([...rest, line]) : line)
        rest = []
        from = end + 1
        if (row !== undefined) {
          yield row
        }
      }
      rest.push(piece.subarray(from))
    }
    const row = parsed(Buffer.concat(rest))
    if (row !== undefined) {
      yield row
    }
  } catch {
    skipped.add(path)
  }
}
