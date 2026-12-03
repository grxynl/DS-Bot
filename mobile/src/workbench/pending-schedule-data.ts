import { isValidScheduleTime, isValidScheduleTimeZone, type ScheduleCreatePayload } from './inspection.ts'

export const PENDING_SCHEDULE_PREFIX = 'dsbot.workbench.pendingSchedule.'

export interface PendingSchedule {
  hostId: string
  projectId: string
  sessionId: string
  payload: ScheduleCreatePayload
  createdAt: number
}

function hex(value: string): string {
  let out = ''
  for (let index = 0; index < value.length; index += 1) out += value.charCodeAt(index).toString(16).padStart(4, '0')
  return out
}

/** One storage key per host and project, so writes for different projects cannot race. */
export function pendingScheduleStorageKey(hostId: string, projectId: string): string {
  return `${PENDING_SCHEDULE_PREFIX}${hex(hostId)}.${hex(projectId)}`
}

function validPayload(value: unknown): value is ScheduleCreatePayload {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  const when = entry.when as Record<string, unknown> | undefined
  return typeof entry.target === 'string' && entry.target !== ''
    && typeof entry.title === 'string' && entry.title.trim() !== ''
    && typeof entry.prompt === 'string' && entry.prompt.trim() !== ''
    && typeof when === 'object' && when !== null
    && when.kind === 'daily'
    && typeof when.time === 'string' && isValidScheduleTime(when.time)
    && typeof when.timeZone === 'string' && isValidScheduleTimeZone(when.timeZone)
}

/**
 * Reads one persisted pending create. A missing entry is simply absent; corrupt
 * bytes, a host/project mismatch or an unknown shape throw so callers can fail
 * closed and block a duplicate create until the user resolves it explicitly.
 */
export function parsePendingSchedule(raw: string | null, hostId: string, projectId: string): PendingSchedule | null {
  if (raw === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('pending schedule is corrupt')
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('pending schedule is invalid')
  const entry = parsed as Record<string, unknown>
  if (entry.hostId !== hostId || entry.projectId !== projectId) throw new Error('pending schedule belongs to another target')
  if (typeof entry.sessionId !== 'string' || entry.sessionId === '') throw new Error('pending schedule has no session')
  if (typeof entry.createdAt !== 'number' || !Number.isFinite(entry.createdAt)) throw new Error('pending schedule has no timestamp')
  if (!validPayload(entry.payload)) throw new Error('pending schedule payload is invalid')
  return {
    hostId,
    projectId,
    sessionId: entry.sessionId,
    payload: entry.payload,
    createdAt: entry.createdAt,
  }
}

export function serializePendingSchedule(entry: PendingSchedule): string {
  return JSON.stringify(entry)
}
