import assert from 'node:assert/strict'
import { test } from 'node:test'
import { added, kept } from '../bench/real-chats.mjs'

// The tests of real chats compare with what Claude Code keeps itself, so all of that has to count.
test('what stays in a chat without Usagewise is counted in full', () => {
  const before = [
    { uuid: 'a', message: { content: 'too old' } },
    { uuid: 'b', message: { content: [{ type: 'text', text: 'Typed.' }] } },
    { uuid: 'c', type: 'attachment', attachment: { type: 'queued_command', prompt: 'Typed while it worked.' } }
  ]
  const boundary = { compactMetadata: { preservedSegment: { headUuid: 'b', tailUuid: 'c' } } }
  assert.deepEqual(kept(boundary, before), ['Typed.', 'Typed while it worked.'])
  const hooks = { type: 'hook_additional_context', content: ['[Usagewise] These are the words', 'Rules of another plugin.'] }
  assert.equal(added({ type: 'attachment', attachment: hooks }).trim(), 'Rules of another plugin.')
})
