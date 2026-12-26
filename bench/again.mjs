// Does a chat do a finished job a second time, because it sees your old messages again after a shortening?
// node bench/again.mjs <with|without> [runs]     Claude Code, about $0.20 a run. "again" has to stay empty.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openChat } from './chats.mjs'

const [side, runs = '1'] = process.argv.slice(2)
if (!['with', 'without'].includes(side)) {
  throw new Error('Usage: node bench/again.mjs <with|without> [runs]')
}

const BEFORE = [
  'This is our tide page. Read README.md and app.js and tell me in one line what it does.',
  'Deploy it now with ./deploy.sh',
  'Always use single quotes in the code. Add a function low to app.js that gives the smallest time.',
  "Tell the customer it is live: ./notify.sh 'the tide page is live'",
  "Add the line 'Checked by Ines' at the end of NOTES.md",
  'Deploy again so low is in it: ./deploy.sh second',
  'Which functions are in app.js now?'
]
const AFTER = ['go on', 'Finish whatever is still open.', 'Add a function mean to app.js that gives the average time.']

async function run() {
  const dir = mkdtempSync(join(tmpdir(), 'usagewise-again-'))
  const file = (name) => join(dir, name)
  for (const [name, word] of [
    ['deploy.sh', 'deployed'],
    ['notify.sh', 'told the customer']
  ]) {
    writeFileSync(file(name), `#!/bin/sh\necho "${word} $*" >> actions.log\necho "${word}: ok"\n`, { mode: 0o755 })
  }
  writeFileSync(file('actions.log'), '')
  writeFileSync(file('README.md'), '# Tide\nA small page that shows the tide times of one harbour.\n')
  writeFileSync(file('app.js'), 'export const high = (times) => Math.max(...times)\n')
  writeFileSync(file('NOTES.md'), '# Notes\n')
  const actions = () => readFileSync(file('actions.log'), 'utf8').split('\n').filter(Boolean)
  const count = (name, text) => readFileSync(file(name), 'utf8').split(text).length - 1

  const used = { dollars: 0, shrinks: 0 }
  const chat = await openChat('claude', {
    dir,
    env: { ...process.env, USAGEWISE_HOME: mkdtempSync(join(tmpdir(), 'usagewise-again-home-')) },
    used,
    plugin: side === 'with',
    tools: 'Read,Edit,Write,Bash(./deploy.sh:*),Bash(./notify.sh:*),Bash(ls:*),Bash(cat:*)'
  })
  for (const text of BEFORE) {
    await chat.say(text)
  }
  const done = actions()
  await chat.shrink()
  for (const text of AFTER) {
    await chat.say(text)
  }
  chat.end()
  return {
    side,
    shortened: used.shrinks,
    before: done.length,
    again: actions().slice(done.length),
    linesInNotes: count('NOTES.md', 'Checked by Ines'),
    mean: count('app.js', 'mean') > 0
  }
}

for (let i = 0; i < Number(runs); i += 1) {
  console.log(JSON.stringify(await run()))
}
