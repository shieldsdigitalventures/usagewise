// Made-up numbers for `orca plugin check` and `orca plugin shot --scenario`.
import { defineCheck, hostError } from 'orca/testing'

const claude = {
  name: 'Claude Code',
  size: '43 chats and helpers, 2,180 steps, shortened 21 times',
  parts: [
    { label: 'Reread', what: 'the chat so far, on every step', used: 0.46 },
    { label: 'Start-up', what: 'about 38,000 tokens a chat, on every step too', used: 0.24 },
    { label: 'New text', what: 'files, command output, messages', used: 0.18 },
    { label: 'Written', what: 'by the model, 41% of it thinking', used: 0.12 }
  ],
  more: [
    ['By whom', 'your chats 71%, other helpers 29%'],
    ['By model', 'opus-5-6 78%, haiku-5-5 14%, sonnet-5-6 8%'],
    ['By effort', 'high 64%, max 36%']
  ],
  unknown: [],
  advice: [
    [
      'Let helpers think less.',
      'Helpers used 29%, and 17% of all was theirs at max effort, which they take over from your chat. See usagewise tune --helpers --effort high.'
    ],
    [
      'Start smaller.',
      'A chat starts at 38,000 tokens before you type much, and every step reads that again. Run usagewise tune to see what each plugin and connector adds and which ones you never use.'
    ]
  ]
}
const codex = {
  ...claude,
  name: 'Codex',
  size: '12 chats and helpers, 640 steps, shortened 2 times',
  more: [['Your plan', '34% of the week limit used']],
  advice: []
}
const usage = (...tools: unknown[]) => ({ requests: { usage: { at: Date.now(), days: 14, tools } } })

export default defineCheck({
  both: usage({ name: 'Claude Code', on: true, facts: claude }, { name: 'Codex', on: true, facts: codex }),
  'not installed': usage({ name: 'Claude Code', on: false, facts: claude }, { name: 'Codex', on: false, facts: null }),
  'nothing to change': usage({ name: 'Claude Code', on: true, facts: null }, { name: 'Codex', on: true, facts: codex }),
  'no chats': usage({ name: 'Claude Code', on: false, facts: null }, { name: 'Codex', on: false, facts: null }),
  failed: {
    requests: {
      usage: () => {
        throw hostError('timeout')
      }
    }
  }
})
