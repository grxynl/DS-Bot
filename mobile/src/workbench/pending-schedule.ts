import * as SecureStore from '../storage'
import {
  parsePendingSchedule,
  pendingScheduleStorageKey,
  serializePendingSchedule,
  type PendingSchedule,
} from './pending-schedule-data.ts'

const LOCAL = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }

export type { PendingSchedule } from './pending-schedule-data.ts'

export async function readPendingSchedule(hostId: string, projectId: string): Promise<PendingSchedule | null> {
  if (hostId === '' || projectId === '') return null
  const raw = await SecureStore.getItemAsync(pendingScheduleStorageKey(hostId, projectId), LOCAL)
  return parsePendingSchedule(raw, hostId, projectId)
}

export async function writePendingSchedule(entry: PendingSchedule): Promise<void> {
  await SecureStore.setItemAsync(pendingScheduleStorageKey(entry.hostId, entry.projectId), serializePendingSchedule(entry), LOCAL)
}

export async function clearPendingSchedule(hostId: string, projectId: string): Promise<void> {
  if (hostId === '' || projectId === '') return
  await SecureStore.deleteItemAsync(pendingScheduleStorageKey(hostId, projectId))
}
