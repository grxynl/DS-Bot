import * as Storage from '../storage'
import { readPrefs } from '../store.ts'
import type { NoticeEntry } from '../team/notifications.ts'
import { appendActivity, retainNotice, type ActivityEntry } from './report-policy.ts'

const KEY = 'dsbot.workbench.activity'
let entries: ActivityEntry[] = []
let loaded = false
let queue: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()
export const activitySnapshot = () => entries
export const subscribeActivity = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const emit = () => listeners.forEach(listener => listener())

async function load() {
  if (loaded) return
  const raw = await Storage.getItemAsync(KEY)
  const parsed = raw === null ? [] : JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('动态记录无法读取')
  entries = parsed.filter(e => typeof e?.activityId === 'string' && typeof e.hostId === 'string').slice(-100)
  loaded = true
  emit()
}

export function loadActivity(): Promise<void> {
  const next = queue.then(load)
  queue = next.catch(() => {})
  return next
}

/** 先筛选再持久化；后台与前台共用同一去重队列。读取失败时不覆盖已有记录。 */
export function recordActivity(notice: NoticeEntry, host: { hostId: string; hostName?: string; boot?: string }): Promise<void> {
  const next = queue.then(async () => {
    const prefs = await readPrefs()
    if (!retainNotice(notice, prefs.reportPrefix)) return
    await load()
    const updated = appendActivity(entries, notice, { ...host, hostName: host.hostName ?? host.hostId })
    if (updated === entries) return
    await Storage.setItemAsync(KEY, JSON.stringify(updated))
    entries = updated
    emit()
  })
  queue = next.catch(() => {})
  return next
}
