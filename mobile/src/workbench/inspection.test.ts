import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DAILY_INSPECTION_REQUIRED_MARKERS,
  DATA_SUBSCRIPTION_REQUIRED_MARKERS,
  DEFAULT_SCHEDULE_TIME_ZONE,
  UPSTREAM_SCHEDULE_TARGET_SUPPORT,
  auditDataSubscriptionPrompt,
  auditInspectionPrompt,
  auditRecurringInspectionPrompt,
  buildDailyInspectionPrompt,
  buildDailyInspectionSchedulePlan,
  buildDataSubscriptionPrompt,
  buildInspectionRequestId,
  buildInspectionSendPlan,
  checkProjectBinding,
  findMatchingScheduleTask,
  inspectionScheduleTitle,
  interpretSchedulesView,
  isValidScheduleTime,
  isValidScheduleTimeZone,
  type ScheduleServiceState,
  resolveChatSession,
  shanghaiTimestamp,
  type InspectionProject,
  type WorkbenchTeamChats,
} from './inspection.ts'
import type { ProjectBinding } from './projects.ts'

const NOW = new Date('2026-12-03T01:30:00.000Z')
const project: InspectionProject = {
  id: 'stockpro',
  name: 'StockPro',
  description: 'Quant models, strategies, simulation and risk review.',
  businessUrl: 'https://stock.example.com',
  workspaceContext: 'E:/A00_stockPro',
}
const binding: ProjectBinding = { hostId: 'host-a', kind: 'bot', targetId: 'bot-1' }
const roomBinding: ProjectBinding = { hostId: 'host-a', kind: 'room', targetId: 'room-1' }
const team: WorkbenchTeamChats = {
  bots: [{ id: 'bot-1', sessionId: 'sess-current' }],
  rooms: [{ id: 'room-1', sessionId: 'sess-room-current' }],
}
const prompt = buildDailyInspectionPrompt({ project, now: NOW, requestId: 'inspection:stockpro:2026-12-03T01:30:00.000Z' })

test('daily inspection prompt carries project identity, Shanghai time and every required section', () => {
  assert.match(prompt, /StockPro/)
  assert.match(prompt, /id: stockpro/)
  assert.match(prompt, /E:\/A00_stockPro/)
  assert.match(prompt, /https:\/\/stock\.example\.com/)
  assert.match(prompt, /2026-12-03 09:30（Asia\/Shanghai）/)
  assert.deepEqual(auditInspectionPrompt(prompt), [])
  for (const marker of DAILY_INSPECTION_REQUIRED_MARKERS) assert.ok(prompt.includes(marker), marker)
  assert.deepEqual(auditInspectionPrompt(prompt).length, 0)
})

test('recurring inspection resolves today in Asia/Shanghai at each execution', () => {
  const now = new Date('2026-01-05T00:30:00.000Z')
  const recurring = buildDailyInspectionPrompt({ project, now, requestId: 'inspection:stockpro:2026-01-05T00:30:00.000Z' })
  assert.match(recurring, /【运行日期】/)
  assert.match(recurring, /每次执行时先确定“今天”的运行日期/)
  assert.match(recurring, /使用 Asia\/Shanghai 时区计算/)
  assert.match(recurring, /不得使用创建巡检时的日期/)
  assert.match(recurring, /本次运行日期是否为交易日/)
  assert.match(recurring, /本次运行日期之前最近一个已收盘的官方交易日/)
  assert.match(recurring, /创建请求标识：inspection:stockpro:2026-01-05T00:30:00\.000Z（仅创建时元数据，后续执行不得复用该标识）/)
  assert.equal(/^- 请求标识：/m.test(recurring), false)
  assert.deepEqual(auditRecurringInspectionPrompt(recurring), [])
  const createdDec3 = buildDailyInspectionPrompt({ project, now: NOW })
  assert.match(createdDec3, /请求时间：2026-12-03 09:30/)
  assert.match(createdDec3, /不得使用创建巡检时的日期/)
})

test('daily inspection keeps simulation stages separate and treats missing evidence as unknown', () => {
  assert.match(prompt, /1\. 今日模拟选股/)
  assert.match(prompt, /2\. 风控审核通过的模拟计划/)
  assert.match(prompt, /3\. 模拟委托/)
  assert.match(prompt, /4\. 模拟成交/)
  assert.match(prompt, /不得把计划当作委托/)
  assert.match(prompt, /不得把委托当作成交/)
  assert.match(prompt, /官方证券交易所交易日历/)
  assert.match(prompt, /上一官方交易日/)
  assert.match(prompt, /完整性（completeness）、发布（publication）、消费（consumption）/)
  assert.match(prompt, /采集心跳/)
  assert.match(prompt, /source cadence/)
  assert.match(prompt, /发布时间、来源与链接/)
  assert.match(prompt, /修复后复核（recheck）/)
  assert.match(prompt, /缺失证据一律记为“未知”/)
  assert.match(prompt, /fresh\/stale\/unknown/)
  assert.match(prompt, /不得下单、撤单、转账、修改业务数据或触发任何实盘交易/)
  assert.match(prompt, /不得读取、回显或提交任何密钥、令牌、Cookie 或个人账号凭据/)
  assert.match(prompt, /DataCenter；StockPro 只负责输入消费、模型、策略与模拟/)
  assert.match(prompt, /仅在阶段变化或发现异常时更新/)
  assert.match(prompt, /【最终输出模板】/)
})

test('an unconfigured business URL and workspace stay explicitly unknown', () => {
  const bare = buildDailyInspectionPrompt({
    project: { ...project, businessUrl: '', workspaceContext: '' },
    now: NOW,
  })
  assert.match(bare, /工作区上下文：未配置（未知）/)
  assert.match(bare, /业务地址：未配置/)
  assert.deepEqual(auditInspectionPrompt(bare), [])
  assert.throws(() => buildDailyInspectionPrompt({ project: { ...project, name: '' } }), /named project/)
})

test('auditInspectionPrompt reports every missing required marker', () => {
  const missing = auditInspectionPrompt('')
  assert.equal(missing.length, DAILY_INSPECTION_REQUIRED_MARKERS.length)
  assert.deepEqual(new Set(missing), new Set(DAILY_INSPECTION_REQUIRED_MARKERS))
})

test('custom data subscription prompt carries the request, cadence and host scheduler contract', () => {
  const subscription = buildDataSubscriptionPrompt({
    project,
    request: '获取上一交易日全市场涨停池与次日情绪指标',
    cadence: { time: '08:45', timeZone: 'Asia/Shanghai' },
    now: NOW,
  })
  assert.match(subscription, /获取上一交易日全市场涨停池与次日情绪指标/)
  assert.match(subscription, /每日 08:45（Asia\/Shanghai）/)
  assert.match(subscription, /DS Bot 主机侧计划任务/)
  assert.match(subscription, /手机离线时仍应按主机侧时间执行/)
  assert.match(subscription, /每次投递后以本次运行日期和 Asia\/Shanghai 时区为准/)
  assert.match(subscription, /不得固定使用创建订阅时的日期/)
  assert.match(subscription, /只读：不得修改业务数据/)
  assert.deepEqual(auditDataSubscriptionPrompt(subscription), [])
  for (const marker of DATA_SUBSCRIPTION_REQUIRED_MARKERS) assert.ok(subscription.includes(marker), marker)
  assert.throws(() => buildDataSubscriptionPrompt({ project, request: '', cadence: { time: '08:45' } }), /subscription request/)
  assert.throws(() => buildDataSubscriptionPrompt({ project, request: 'x', cadence: { time: '25:00' } }), /valid daily time/)
})

test('binding check rejects missing, disconnected and mismatched computers', () => {
  assert.deepEqual(checkProjectBinding(binding, 'host-a'), { ok: true, binding })
  assert.deepEqual(checkProjectBinding(binding, 'host-b'), { ok: false, reason: 'host-mismatch' })
  assert.deepEqual(checkProjectBinding(binding, ''), { ok: false, reason: 'not-connected' })
  assert.deepEqual(checkProjectBinding(null, 'host-a'), { ok: false, reason: 'missing-binding' })
})

test('chat session resolution matches native Chat: bot part, or room id', () => {
  assert.deepEqual(resolveChatSession(team, binding), { ok: true, sessionId: 'sess-current' })
  assert.deepEqual(resolveChatSession(team, roomBinding), { ok: true, sessionId: 'room-1' })
  assert.deepEqual(resolveChatSession(team, { ...binding, targetId: 'missing' }), { ok: false, reason: 'bot-not-found' })
  assert.deepEqual(resolveChatSession(team, { ...roomBinding, targetId: 'missing' }), { ok: false, reason: 'room-not-found' })
  assert.deepEqual(resolveChatSession({ bots: [{ id: 'bot-1' }] }, binding), { ok: true, sessionId: 'bot-1' })
})

test('inspection send plan uses the native send endpoint and stops on host mismatch', () => {
  const requestId = buildInspectionRequestId('StockPro', NOW)
  assert.equal(requestId, 'inspection:stockpro:2026-12-03T01:30:00.000Z')
  assert.deepEqual(buildInspectionSendPlan({
    binding,
    connectedHostId: 'host-a',
    team,
    text: prompt,
    requestId,
  }), {
    ok: true,
    endpoint: 'send',
    payload: { sessionId: 'sess-current', text: prompt, requestId },
    chat: { kind: 'bot', id: 'bot-1' },
  })
  assert.deepEqual(buildInspectionSendPlan({
    binding,
    connectedHostId: 'host-b',
    team,
    text: prompt,
    requestId,
  }), { ok: false, reason: 'host-mismatch' })
  assert.deepEqual(buildInspectionSendPlan({
    binding: roomBinding,
    connectedHostId: 'host-a',
    team,
    text: prompt,
    requestId,
  }), {
    ok: true,
    endpoint: 'send',
    payload: { sessionId: 'room-1', text: prompt, requestId },
    chat: { kind: 'room', id: 'room-1' },
  })
  assert.deepEqual(buildInspectionSendPlan({
    binding,
    connectedHostId: 'host-a',
    team,
    text: ' ',
    requestId,
  }), { ok: false, reason: 'empty-prompt' })
})

test('daily schedule plan matches the upstream schedule-create daily contract', () => {
  const plan = buildDailyInspectionSchedulePlan({
    binding,
    connectedHostId: 'host-a',
    team,
    title: 'StockPro 每日巡检',
    prompt,
    time: '09:00',
    timeZone: DEFAULT_SCHEDULE_TIME_ZONE,
    scheduleState: { state: 'available', canPause: true, tasks: [] },
  })
  assert.deepEqual(plan, {
    ok: true,
    endpoint: 'schedule-create',
    payload: {
      target: 'bot-1',
      title: 'StockPro 每日巡检',
      prompt,
      when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
    },
  })
  const group = buildDailyInspectionSchedulePlan({
    binding: roomBinding,
    connectedHostId: 'host-a',
    team,
    title: 'StockPro 每日巡检',
    prompt,
    scheduleState: { state: 'available', canPause: true, tasks: [] },
  })
  assert.equal(group.ok, true)
  if (group.ok) assert.equal(group.payload.target, 'room-1')
  assert.equal(UPSTREAM_SCHEDULE_TARGET_SUPPORT.rooms, true)
})

test('schedule plan reports unsupported group targets, unavailable service and bad timing', () => {
  const base = {
    binding: roomBinding,
    connectedHostId: 'host-a',
    team,
    title: 'StockPro 每日巡检',
    prompt,
    scheduleState: { state: 'available', canPause: true, tasks: [] } as ScheduleServiceState,
  }
  assert.deepEqual(buildDailyInspectionSchedulePlan({
    ...base,
    targetSupport: { bots: true, rooms: false },
  }), { ok: false, reason: 'unsupported-group-target' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({
    ...base,
    scheduleState: { state: 'unavailable', canEnable: false, reason: 'disabled' },
  }), { ok: false, reason: 'schedule-unavailable' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({
    ...base,
    scheduleState: null as unknown as never,
  }), { ok: false, reason: 'schedule-unavailable' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({ ...base, time: '9:00' }), { ok: false, reason: 'invalid-time' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({ ...base, timeZone: 'Mars/Olympus' }), { ok: false, reason: 'invalid-time-zone' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({ ...base, title: '' }), { ok: false, reason: 'invalid-title' })
  assert.deepEqual(buildDailyInspectionSchedulePlan({
    ...base,
    binding: { ...roomBinding, targetId: 'missing' },
  }), { ok: false, reason: 'room-not-found' })
})

test('schedule interpretation never turns a missing or pending service into available', () => {
  const taskView = interpretSchedulesView({
    available: true,
    canPause: true,
    tasks: [
      {
        id: 'schedule-1',
        sessionId: 'sess-current',
        kind: 'daily',
        time: '09:00:00.000',
        timeZone: 'Asia/Shanghai',
        scheduledAt: '2030-01-01T01:00:00.000Z',
        botId: 'bot-1',
        title: 'StockPro 每日巡检',
        prompt,
        status: 'active',
        state: 'scheduled',
      },
      { id: 'schedule-bad' },
      'junk',
    ],
  })
  assert.equal(taskView.state, 'available')
  assert.equal(taskView.state === 'available' && taskView.canPause, true)
  assert.deepEqual(taskView.state === 'available' ? taskView.tasks : [], [{
    scheduleId: 'schedule-1',
    sessionId: 'sess-current',
    botId: 'bot-1',
    roomId: undefined,
    title: 'StockPro 每日巡检',
    prompt,
    status: 'active',
    state: 'scheduled',
    timing: { kind: 'daily', time: '09:00:00.000', timeZone: 'Asia/Shanghai' },
  }])
  assert.deepEqual(interpretSchedulesView({ available: false, pending: true }), { state: 'pending' })
  assert.deepEqual(interpretSchedulesView({ available: false, restartRequired: true }), { state: 'restart-required' })
  assert.deepEqual(interpretSchedulesView({ available: false, canEnable: false, reason: 'disabled' }), {
    state: 'unavailable',
    canEnable: false,
    reason: 'disabled',
    error: undefined,
  })
  assert.deepEqual(interpretSchedulesView(null), {
    state: 'unavailable',
    canEnable: false,
    reason: undefined,
    error: undefined,
  })
})

test('time, zone and title helpers follow the host form limits', () => {
  assert.equal(shanghaiTimestamp(NOW), '2026-12-03 09:30')
  assert.equal(shanghaiTimestamp(new Date(Number.NaN)), '未知（无效时间）')
  assert.equal(isValidScheduleTime('00:00'), true)
  assert.equal(isValidScheduleTime('23:59:59'), true)
  assert.equal(isValidScheduleTime('24:00'), false)
  assert.equal(isValidScheduleTimeZone('Asia/Shanghai'), true)
  assert.equal(isValidScheduleTimeZone(''), false)
  assert.equal(inspectionScheduleTitle('StockPro'), 'StockPro 每日巡检')
  assert.equal(inspectionScheduleTitle('  '), '项目 每日巡检')
  assert.ok(inspectionScheduleTitle('x'.repeat(300)).length <= 120)
})

test('uncertain schedule create reconciles against typed upstream tasks', () => {
  const created = interpretSchedulesView({
    available: true,
    canPause: true,
    tasks: [{
      id: 'schedule-1',
      sessionId: 'sess-current',
      kind: 'daily',
      time: '09:00:00.000',
      timeZone: 'Asia/Shanghai',
      scheduledAt: '2030-01-01T01:00:00.000Z',
      status: 'active',
      state: 'scheduled',
      title: 'StockPro 每日巡检',
      prompt,
    }],
  })
  assert.equal(created.state, 'available')
  if (created.state !== 'available') throw new Error('expected available')
  const match = findMatchingScheduleTask(created.tasks, {
    sessionId: 'sess-current',
    title: 'StockPro 每日巡检',
    prompt,
    when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
  })
  assert.equal(match?.scheduleId, 'schedule-1')
  assert.equal(match?.status, 'active')
  assert.equal(findMatchingScheduleTask(created.tasks, {
    sessionId: 'sess-other',
    title: 'StockPro 每日巡检',
    prompt,
    when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
  }), null)
  assert.equal(findMatchingScheduleTask(created.tasks, {
    sessionId: 'sess-current',
    title: 'StockPro 每日巡检',
    prompt,
    when: { kind: 'daily', time: '09:05', timeZone: 'Asia/Shanghai' },
  }), null)
})
