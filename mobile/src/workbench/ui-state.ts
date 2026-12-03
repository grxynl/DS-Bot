import type { TeamState } from '../connection.ts'
import {
  checkProjectBinding,
  resolveChatSession,
  type ScheduleCreatePayload,
  type ScheduleServiceState,
  type ScheduleTaskSummary,
} from './inspection.ts'
import type { ProjectRecord } from './projects.ts'

export type WorkbenchTab = 'chat' | 'projects' | 'activity' | 'mine'

export const WORKBENCH_TABS: readonly { id: WorkbenchTab; label: string }[] = [
  { id: 'chat', label: '对话' },
  { id: 'projects', label: '项目' },
  { id: 'activity', label: '动态' },
  { id: 'mine', label: '我的' },
]

export type ProjectBindingState = 'unbound' | 'connected' | 'offline' | 'host-mismatch' | 'missing-target'

export function projectBindingState(
  project: Pick<ProjectRecord, 'binding'>,
  connectedHostId: string | null | undefined,
  online: boolean,
  team: TeamState | null,
): ProjectBindingState {
  if (project.binding === null) return 'unbound'
  if (typeof connectedHostId !== 'string' || connectedHostId === '') return 'offline'
  if (project.binding.hostId !== connectedHostId) return 'host-mismatch'
  const binding = checkProjectBinding(project.binding, connectedHostId)
  if (!binding.ok) return 'host-mismatch'
  if (!online) return 'offline'
  return resolveChatSession(team, project.binding).ok ? 'connected' : 'missing-target'
}

export function sortedProjects(projects: readonly ProjectRecord[]): ProjectRecord[] {
  return [...projects].sort((left, right) =>
    Number(right.pinned) - Number(left.pinned)
    || right.updatedAt - left.updatedAt
    || left.name.localeCompare(right.name))
}

function projectHash(text: string): string {
  let hash = 2166136261
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function projectIdFromName(name: string, ids: readonly string[], fallback = 'project'): string {
  const slug = name.trim().toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52)
  const base = slug || `${fallback}-${projectHash(name.trim() || 'untitled')}`.slice(0, 63)
  let id = base
  let suffix = 2
  const existing = new Set(ids)
  while (existing.has(id)) id = `${base.slice(0, 58)}-${suffix++}`
  return id
}

export function scheduleTasksForSession(state: ScheduleServiceState | null, sessionId: string | null | undefined): ScheduleTaskSummary[] {
  if (state?.state !== 'available' || typeof sessionId !== 'string' || sessionId === '') return []
  return state.tasks.filter(task => task.sessionId === sessionId)
}

export function reconciledScheduleTask(
  state: ScheduleServiceState | null,
  payload: ScheduleCreatePayload,
  sessionId: string,
): ScheduleTaskSummary | null {
  if (state?.state !== 'available') return null
  const stablePrompt = stableSchedulePrompt(payload.prompt)
  return state.tasks.find(task =>
    task.sessionId === sessionId
    && task.title === payload.title
    && stableSchedulePrompt(task.prompt ?? '') === stablePrompt
    && task.timing?.kind === payload.when.kind
    && scheduleClockSeconds(task.timing.time) === scheduleClockSeconds(payload.when.time)
    && task.timing.timeZone === payload.when.timeZone) ?? null
}

function scheduleClockSeconds(time: string): number {
  const [hours, minutes, seconds = '0'] = time.split(':')
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

/**
 * Generated "请求时间" and request-id metadata change on every reseed but are
 * not schedule content. Ignore only those generated lines when matching an
 * existing task, so the same project template reconciles across app restarts.
 */
export function stableSchedulePrompt(text: string): string {
  return text
    .split(/\r?\n/)
    .filter(line => !/^\s*-\s*(请求时间|创建请求标识)：/.test(line))
    .map(line => line.trimEnd())
    .join('\n')
    .trim()
}

/** WebView may follow links inside the configured business origin; anything else needs a user tap outside the page. */
export function businessNavigationAllowed(configuredUrl: string, requestedUrl: string): boolean {
  if (requestedUrl === 'about:blank') return true
  try {
    const configured = new URL(configuredUrl)
    const requested = new URL(requestedUrl)
    if (requested.protocol !== 'http:' && requested.protocol !== 'https:') return false
    if (requested.username !== '' || requested.password !== '') return false
    return configured.origin === requested.origin
  } catch {
    return false
  }
}

export function scheduleStatusLabel(task: ScheduleTaskSummary): string {
  const status = task.state ?? task.status
  if (status === 'active' || status === 'scheduled') return '已启用 · 等待执行'
  if (status === 'paused') return '已暂停'
  if (status === 'overdue') return '已到期'
  if (status === 'finished' || status === 'ended') return '已结束'
  return '状态未知'
}
