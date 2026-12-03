import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as policy from './report-policy.ts'

test('records only anchored reports and actionable events, never ordinary progress or completion noise', () => {
  for (const text of ['正在检查', '结果在这里 【报告】', '```\n【报告】', '']) {
    assert.equal(policy.retainNotice({ kind: 'message', botId: 'b', text }, '【报告】'), false)
  }
  assert.equal(policy.retainNotice({ kind: 'message', botId: 'b', text: ' \n【报告】\n检查结论' }, '【报告】'), true)
  assert.equal(policy.retainNotice({ kind: 'group', roomId: 'r', text: '[daily] conclusion' }, '[daily]'), true)
  assert.equal(policy.retainNotice({ kind: 'done', botId: 'b' }, '【报告】'), false)
  assert.equal(policy.retainNotice({ kind: 'approval', botId: 'b' }, '【报告】'), true)
  assert.equal(policy.retainNotice({ kind: 'blocked', botId: 'b' }, '【报告】'), true)
  assert.equal(policy.retainNotice({ kind: 'thinking', botId: 'b', text: '【报告】' }, '【报告】'), false)
})

test('a blank or multiline prefix cannot silently record all replies', () => {
  assert.equal(policy.reportPrefix('  '), '【报告】')
  assert.equal(policy.reportPrefix('a\nb'), '【报告】')
  assert.equal(policy.reportPrefix(' [日报] '), '[日报]')
})

test('same bot and sequence on different hosts or boots remain separate; replay is deduplicated', () => {
  const notice = { kind: 'message', botId: 'same', seq: 2, text: '【报告】ok' }
  let entries = policy.appendActivity([], notice, { hostId: 'a', hostName: '106', boot: 'one' }, 1)
  entries = policy.appendActivity(entries, notice, { hostId: 'b', hostName: '本机', boot: 'one' }, 2)
  entries = policy.appendActivity(entries, notice, { hostId: 'a', hostName: '106', boot: 'two' }, 3)
  entries = policy.appendActivity(entries, notice, { hostId: 'a', hostName: '106', boot: 'one' }, 4)
  assert.equal(entries.length, 3)
  assert.deepEqual(entries.map(e => e.hostId), ['a', 'b', 'a'])
})

test('report instructions reserve the custom prefix for the final report', () => {
  assert.match(policy.reportInstructions('[日报]'), /第一行.*\n\[日报\]/)
  assert.match(policy.reportInstructions('[日报]'), /阶段进度.*不得/)
})
