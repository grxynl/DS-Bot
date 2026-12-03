import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parsePendingSchedule,
  pendingScheduleStorageKey,
  serializePendingSchedule,
  type PendingSchedule,
} from './pending-schedule-data.ts'

const entry: PendingSchedule = {
  hostId: 'host-1',
  projectId: 'stockpro',
  sessionId: 'session-1',
  payload: {
    target: 'bot-1',
    title: 'StockPro 每日巡检',
    prompt: '只读巡检',
    when: { kind: 'daily', time: '09:00', timeZone: 'Asia/Shanghai' },
  },
  createdAt: 1700000000000,
}

test('pending schedule round-trips and uses a per-host/project storage key', () => {
  assert.deepEqual(parsePendingSchedule(serializePendingSchedule(entry), 'host-1', 'stockpro'), entry)
  assert.notEqual(pendingScheduleStorageKey('host-1', 'stockpro'), pendingScheduleStorageKey('host-2', 'stockpro'))
  assert.notEqual(pendingScheduleStorageKey('host-1', 'stockpro'), pendingScheduleStorageKey('host-1', 'datacenter'))
  assert.match(pendingScheduleStorageKey('host-1', 'stockpro'), /^dsbot\.workbench\.pendingSchedule\.[0-9a-f.]+$/)
})

test('missing pending state is absent; corrupt or unknown state fails closed', () => {
  assert.equal(parsePendingSchedule(null, 'host-1', 'stockpro'), null)
  assert.throws(() => parsePendingSchedule('{', 'host-1', 'stockpro'), /corrupt/)
  assert.throws(() => parsePendingSchedule(JSON.stringify({ ...entry, hostId: 'host-2' }), 'host-1', 'stockpro'), /another target/)
  assert.throws(() => parsePendingSchedule(JSON.stringify({ ...entry, payload: { target: 'bot-1' } }), 'host-1', 'stockpro'), /payload/)
  assert.throws(() => parsePendingSchedule(JSON.stringify({ ...entry, createdAt: 'now' }), 'host-1', 'stockpro'), /timestamp/)
})
