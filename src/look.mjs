// How the screens look: colour, bars and wrapped lines for a person at a terminal, plain text for a pipe or a model.
import { homedir } from 'node:os'

const { env, stdout, stderr } = process
export const person = Boolean(stdout.isTTY)
const coloured = env.NO_COLOR ? false : env.FORCE_COLOR ? env.FORCE_COLOR !== '0' : person && env.TERM !== 'dumb'
const paint = (code) => (text) => (coloured ? `\x1b[${code}m${text}\x1b[0m` : String(text))
export const bold = paint(1)
export const dim = paint(2)
export const accent = paint(36)

// shortcut: Chinese, Japanese and Korean letters count as one column; measure them when a table with them looks crooked.
const width = (text) => text.replace(/\x1b\[\d+m/g, '').length
const room = () => Math.min(stdout.columns || 80, 100)
/** Whether there is a person, with a window wide enough for bars. */
export const roomy = person && room() >= 90

/** A path as a person writes it. A model gets all of it, since its tools do not know the short form. */
export const short = (path) => (person && path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path)

/** Breaks a text over lines that fit, the later ones moved in by `rest`. A pipe or a model gets it in one line, and so does a window too narrow for that. */
export function wrap(text, first = '', rest = ' '.repeat(width(first))) {
  if (!person || room() - width(rest) < 16) {
    return first + text
  }
  const lines = [first]
  for (const word of text.split(' ')) {
    const line = lines.at(-1)
    const started = width(line) > width(lines.length === 1 ? first : rest)
    if (started && width(line) + 1 + width(word) > room()) {
      lines.push(rest + word)
    } else {
      lines[lines.length - 1] = started ? `${line} ${word}` : line + word
    }
  }
  return lines.join('\n')
}

/** Lines with their cells under each other. `right`: the columns with numbers. The last column may take more lines. */
export function table(rows, right = [], indent = '  ') {
  const wide = (rows[0] ?? []).map((_, i) => Math.max(...rows.map((row) => width(row[i]))))
  return rows.map((row) => {
    const cells = row.map((cell, i) => {
      const gap = ' '.repeat(wide[i] - width(cell))
      return right.includes(i) ? gap + cell : cell + gap
    })
    const last = row.length - 1
    return right.includes(last)
      ? indent + cells.join('   ')
      : wrap(row[last], `${indent}${cells.slice(0, last).join('   ')}   `).trimEnd()
  })
}

/** A share from 0 to 1 as a bar, for people only: a model reads the number. */
export function bar(share, cells = 30) {
  const halves = Math.max(1, Math.round(share * cells * 2))
  return person ? accent('█'.repeat(halves >> 1) + (halves % 2 ? '▌' : '')) : ''
}

/** What an answer rests on, below it. A model is told which command says so, since it reads this among other output. */
export function footnote(command, facts) {
  return person ? `\n${dim(wrap(`${facts.join('. ')}`))}` : `[usagewise ${command}] ${facts.join('; ')}`
}

/** One line that says what is going on, replaced by the next one and gone before the answer. */
export function busy(text = '') {
  if (stderr.isTTY) {
    stderr.write(`\r\x1b[2K${text.slice(0, (stderr.columns || 80) - 1)}`)
  }
}
