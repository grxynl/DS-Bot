import { NEEDS_YOU_NOTICE_KINDS, type NoticeEntry } from '../team/notifications.ts'

export const DEFAULT_REPORT_PREFIX = '【报告】'

/** 标记必须是单行非空文本，避免空前缀使所有回复进入动态。 */
export function reportPrefix(value?: string): string {
  const text = value?.trim() ?? ''
  return text && text.length <= 64 && !/[\r\n]/.test(text) ? text : DEFAULT_REPORT_PREFIX
}

/** 仅完成的消息事件参与匹配；思考、工具事件与普通完成提示不入库。 */
export function retainNotice(notice: NoticeEntry, prefix = DEFAULT_REPORT_PREFIX): boolean {
  if (!notice.botId && !notice.roomId) return false
  if (NEEDS_YOU_NOTICE_KINDS.has(notice.kind ?? '')) return true
  return (notice.kind === 'message' || notice.kind === 'group')
    && typeof notice.text === 'string' && notice.text.trimStart().startsWith(reportPrefix(prefix))
}

export interface ActivityEntry extends NoticeEntry {
  activityId: string
  hostId: string
  hostName: string
  receivedAt: number
}

/** 消息序号只在同一设备的同一次启动内唯一。 */
export function appendActivity(entries: ActivityEntry[], notice: NoticeEntry, host: { hostId: string; hostName: string; boot?: string }, now = Date.now()): ActivityEntry[] {
  const activityId = JSON.stringify([host.hostId, host.boot ?? '', notice.seq ?? null, notice.botId, notice.roomId, notice.kind, notice.text, notice.time])
  if (entries.some(entry => entry.activityId === activityId)) return entries
  return [...entries, { ...notice, text: notice.text?.slice(0, 24000), activityId, hostId: host.hostId, hostName: host.hostName, receivedAt: now }].slice(-100)
}

/** 报告规则只约束最终输出，阶段进度继续留在聊天中。 */
export function reportInstructions(prefix = DEFAULT_REPORT_PREFIX): string {
  return `【通知规则】\n仅最终报告的第一行使用以下标记（原样输出）：\n${reportPrefix(prefix)}\n阶段进度、思考和工具输出不得使用该开头；无新情况也须在最终报告说明核查结果。`
}
