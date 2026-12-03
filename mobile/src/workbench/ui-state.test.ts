import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  businessNavigationAllowed,
  projectBindingState,
  projectIdFromName,
  reconciledScheduleTask,
  scheduleTasksForSession,
  sortedProjects,
  stableSchedulePrompt,
  WORKBENCH_TABS,
} from './ui-state.ts'
import type { ScheduleServiceState } from './inspection.ts'
import type { ProjectRecord } from './projects.ts'

const project: ProjectRecord = {
  id: 'stockpro',
  name: 'StockPro',
  description: 'simulation',
  businessUrl: 'https://stock.example/app',
  workspaceContext: '',
  relatedProjectIds: [],
  pinned: false,
  binding: { hostId: 'host-1', kind: 'bot', targetId: 'bot-1' },
  createdAt: 1,
  updatedAt: 1,
}

test('workbench tabs are fixed and Chinese-first', () => {
  assert.deepEqual(WORKBENCH_TABS.map(tab => tab.label), ['对话', '项目', '动态', '我的'])
  assert.deepEqual(WORKBENCH_TABS.map(tab => tab.id), ['chat', 'projects', 'activity', 'mine'])
})

test('project ordering keeps pinned items first and ids stay valid for Chinese names', () => {
  const older = { ...project, id: 'older', name: 'Older', updatedAt: 50 }
  const newer = { ...project, id: 'newer', name: 'Newer', pinned: true, updatedAt: 5 }
  assert.deepEqual(sortedProjects([older, newer]).map(item => item.id), ['newer', 'older'])
  assert.equal(projectIdFromName('股票项目', []), projectIdFromName('股票项目', []))
  assert.match(projectIdFromName('股票项目', []), /^project-[a-z0-9]+$/)
})

test('binding state requires the connected host and a live target', () => {
  assert.equal(projectBindingState(project, null, false, null), 'offline')
  assert.equal(projectBindingState(project, 'host-2', true, null), 'host-mismatch')
  assert.equal(projectBindingState(project, 'host-1', false, null), 'offline')
  assert.equal(projectBindingState(project, 'host-1', true, { revision: 1, bots: [{ id: 'bot-1', name: 'Bot' }] }), 'connected')
  assert.equal(projectBindingState({ ...project, binding: null }, 'host-1', true, null), 'unbound')
})

test('business browser allows same-origin HTTPS only and rejects credentials or schemes', () => {
  assert.equal(businessNavigationAllowed('https://stock.example/app', 'https://stock.example/report'), true)
  assert.equal(businessNavigationAllowed('https://stock.example/app', 'https://evil.example/report'), false)
  assert.equal(businessNavigationAllowed('https://stock.example/app', 'file:///secret'), false)
  assert.equal(businessNavigationAllowed('https://stock.example/app', `https://user:${'secret'}@stock.example/`), false)
  assert.equal(businessNavigationAllowed('https://stock.example/app', 'about:blank'), true)
})

test('schedule catalog uses normalized timing and stable task identity', () => {
  const state: ScheduleServiceState = {
    state: 'available',
    canPause: true,
    tasks: [
      { scheduleId: 's1', sessionId: 'bot-1', status: 'active', state: 'scheduled', title: '巡检', prompt: '只读巡检', timing: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' } },
      { scheduleId: 's2', sessionId: 'other', status: 'paused', state: 'paused', title: '其他', prompt: 'x', timing: null },
    ],
  }
  assert.deepEqual(scheduleTasksForSession(state, 'bot-1').map(task => task.scheduleId), ['s1'])
  assert.equal(reconciledScheduleTask(state, {
    target: 'bot-1',
    title: '巡检',
    prompt: '只读巡检',
    when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
  }, 'bot-1')?.scheduleId, 's1')
})

test('duplicate schedule matching ignores generated request time and request id lines', () => {
  const first = '【项目】\n- 名称：StockPro\n- 请求时间：2026-12-03 09:00（Asia/Shanghai）\n- 创建请求标识：inspection:1（仅创建时元数据）\n【边界】\n- 只读'
  const later = '【项目】\n- 名称：StockPro\n- 请求时间：2026-12-04 10:00（Asia/Shanghai）\n- 创建请求标识：inspection:2（仅创建时元数据）\n【边界】\n- 只读'
  assert.equal(stableSchedulePrompt(first), stableSchedulePrompt(later))
  assert.doesNotMatch(stableSchedulePrompt(first), /请求时间|创建请求标识/)
  const state: ScheduleServiceState = {
    state: 'available',
    canPause: true,
    tasks: [{ scheduleId: 's1', sessionId: 'bot-1', status: 'active', state: 'scheduled', title: '巡检', prompt: first, timing: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' } }],
  }
  assert.equal(reconciledScheduleTask(state, {
    target: 'bot-1',
    title: '巡检',
    prompt: later,
    when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
  }, 'bot-1')?.scheduleId, 's1')
})

test('schedule reconciliation preserves seconds while accepting stored milliseconds', () => {
  const state: ScheduleServiceState = { state: 'available', canPause: true, tasks: [{ scheduleId: 's', sessionId: 'b', title: 't', prompt: 'p', timing: { kind: 'daily', time: '09:00:30.000', timeZone: 'Asia/Shanghai' } }] }
  const payload = { target: 'b', title: 't', prompt: 'p', when: { kind: 'daily' as const, time: '09:00:30', timeZone: 'Asia/Shanghai' } }
  assert.equal(reconciledScheduleTask(state, payload, 'b')?.scheduleId, 's')
  assert.equal(reconciledScheduleTask(state, { ...payload, when: { ...payload.when, time: '09:00' } }, 'b'), null)
})
