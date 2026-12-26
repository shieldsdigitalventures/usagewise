// The same small job over many files, with every answer checked for its shape. Ported from Orca (MIT, see LICENSE).
const LIST_MARK = /^(?:[#>*-]+|\d+[.)])\s+/

/** Drops list marks small models add, only where that makes a line match. */
const cleanLines = (answer, line) =>
  answer
    .trim()
    .split('\n')
    .map((text) => {
      const bare = text.trim().replace(LIST_MARK, '')
      return line && !line.test(text.trim()) && line.test(bare) ? bare : text
    })
    .join('\n')

/** Why an answer cannot be used, or null. Small models drop or merge lines without saying so. */
export function batchRejection(answer, source, { line, onePer }) {
  const lines = answer.split('\n').filter((text) => text.trim())
  const wrong = line ? lines.filter((text) => !line.test(text.trim())).length : 0
  if (lines.length === 0) {
    return 'empty answer'
  }
  if (wrong > 0) {
    return `${wrong} of ${lines.length} lines do not match --line`
  }
  const items = onePer ? source.split(/\r?\n/).filter((text) => onePer.test(text)).length : lines.length
  return items === lines.length ? null : `${lines.length} lines for ${items} items`
}

export async function batchAnswer(worker, prompt, source, check) {
  let error = ''
  let gone = false
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const again = error ? `\nYour last answer was refused: ${error}. Follow the format exactly.` : ''
      const answer = cleanLines(await worker(source, `${prompt}${again}`), check.line)
      gone = false
      error = batchRejection(answer, source, check)
      if (error === null) {
        return { answer: `${answer}\n` }
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught)
      gone = !caught.answered // no answer, instead of one we cannot use
    }
  }
  return { error, gone }
}
