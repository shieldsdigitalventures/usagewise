// Starts programs on Windows too. There npm installs a .cmd file, which only cmd.exe can run, and cmd.exe changes
// what is in a job's text. So this starts what such a file points to, and leaves cmd.exe for the ones that say nothing.
// Windows also looks in the current folder first, where a stranger's project could have its own git.exe. This does not.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// The two kinds of files npm and pnpm write: one starts a script with Node, the other a program, both without more.
const SCRIPT =
  /(?:"%_prog%"|"%(?:dp0%|~dp0)\\node\.exe"|(?:^|[\s&@])node(?:\.exe)?)[ \t]+"%(?:dp0%|~dp0)\\([^"]+\.[cm]?js)"[ \t]+%\*/im
const PROGRAM = /(?:^|&)[ \t]*@?"%(?:dp0%|~dp0)\\([^"]+\.exe)"[ \t]+%\*/im
const SETS_MORE = /\bset\s+"?(?!dp0=|_prog=|PATHEXT=|NODE_PATH=)\w+=/i // then it has to run itself
const SPECIAL = /[()\][%!^"`<>&|;, *?]/g

// One argument for cmd.exe: quoted for the program, then its special signs escaped twice, because a .cmd file reads them again.
const quote = (value) =>
  `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`.replace(SPECIAL, '^$&').replace(SPECIAL, '^$&')

/** Whoever stops us, such as a script with a time limit, means the program we started too. Call the result when that has ended. */
export function stopWith(child) {
  let stopped
  const stop = (signal) => child.kill((stopped = signal))
  const signals = ['SIGTERM', 'SIGHUP', 'SIGINT']
  signals.forEach((signal) => process.on(signal, stop))
  return () => {
    signals.forEach((signal) => process.off(signal, stop))
    return stopped ? process.kill(process.pid, stopped) : false
  }
}

/** What to give spawn for this program: [file, arguments, options]. */
export function start(name, args, { windows = process.platform === 'win32', env = process.env } = {}) {
  if (!windows) {
    return [name, args, {}]
  }
  const folders = /[\\/]/.test(name) ? [''] : (env.Path ?? env.PATH ?? '').split(';').filter(Boolean)
  const endings = /\.(?:exe|com|cmd|bat)$/i.test(name) ? [''] : ['.exe', '.com', '.cmd', '.bat']
  const file = folders.flatMap((folder) => endings.map((ending) => join(folder, name + ending))).find((path) => existsSync(path))
  if (!file || !/\.(?:cmd|bat)$/i.test(file)) {
    return [file ?? join(folders[0] ?? '/', name + endings[0]), args, {}] // a full path, also when nothing is there
  }
  const text = readFileSync(file, 'utf8')
  const to = (pattern) => !SETS_MORE.test(text) && pattern.exec(text)?.[1].replaceAll('\\', '/')
  const [script, program] = [to(SCRIPT), to(PROGRAM)]
  if (script) {
    return [process.execPath, [join(dirname(file), script), ...args], {}]
  }
  if (program) {
    return [join(dirname(file), program), args, {}]
  }
  if (args.some((value) => /[\r\n]/.test(value))) {
    throw new Error(`Windows can hand ${file} only one line of text. Write the job without line breaks.`) // it would drop the rest
  }
  const line = [file.replace(SPECIAL, '^$&'), ...args.map(quote)].join(' ')
  return [env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true }]
}
