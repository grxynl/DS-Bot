import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install } from '../src/host/conversation-archives.js'

test('deleted Bot archive reads only registered sessions and returns redacted conversation text', async () => {
  const read = []
  const rt = {
    state: { deletedBots: [{ id: 'b1', name: 'Deleted', deletedAt: 12, sessionIds: ['s1', 's2'] }] },
    load: async () => {},
    redactSecrets: value => value.replaceAll('SECRET', '[REDACTED]'),
    sessionEndpoint: async (_name, body) => {
      read.push(body.sessionId)
      return { hasMore: true, records: [
        { event: { type: 'user/message', seq: 2, data: { content: [{ type: 'text', text: 'Hello SECRET' }] } } },
        { event: { type: 'assistant/message', seq: 3, data: { message: { content: [{ type: 'text', text: 'Done' }, { type: 'tool-call', text: 'hidden' }] } } } },
        { event: { type: 'tool/result', seq: 4, data: { content: 'raw result' } } },
      ] }
    },
  }
  install(rt)
  assert.deepEqual((await rt.conversationArchives('list', {})).archives[0].sessionIds, ['s1', 's2'])
  const page = await rt.conversationArchives('read', { botId: 'b1', sessionId: 's1' })
  assert.deepEqual(page.messages.map(m => m.text), ['Hello [REDACTED]', 'Done'])
  assert.equal(page.beforeSeq, 2)
  assert.equal(page.hasMore, true)
  await assert.rejects(rt.conversationArchives('read', { botId: 'b1', sessionId: 'another-private-session' }))
  await assert.rejects(rt.conversationArchives('read', { botId: '__proto__', sessionId: 's1' }))
  assert.deepEqual(read, ['s1'])
})
