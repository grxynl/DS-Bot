import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useTeam } from '../team/context.tsx'
import { SettingsBack, SettingsScreen } from '../screens/settings-primitives.tsx'
import { openChat } from '../nav/open-chat.ts'
import { useTheme } from '../ui/tokens.ts'
import { roomTitle } from '../ui/phrases.ts'
import { deviceLabel } from './device-label.ts'
import { SettingsSelect } from './SettingsSelect.tsx'

type Archive = { id: string; name: string; deletedAt: number; sessionIds: string[] }
type HistoryPage = { messages: { seq: number; role: string; text: string }[]; hasMore: boolean; beforeSeq: number | null }

/** 归档只控制列表可见性，既不删除历史，也不暗中停止任务。 */
export function Conversations({ route, navigation }: any) {
  const { p } = useTheme()
  const { team, call, computer, refresh, online } = useTeam()
  const [archived, setArchived] = useState(!route.params?.botId)
  const [scope, setScope] = useState<string>(route.params?.botId ?? 'all')
  const [deleted, setDeleted] = useState(false)
  const [archives, setArchives] = useState<Archive[]>([])
  const [history, setHistory] = useState<{ archive: Archive; sessionId: string; page: HistoryPage } | null>(null)
  const request = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    request.current += 1; setHistory(null); setArchives([])
    refresh?.()
    void call('conversation-archives').then(value => { if (live) setArchives((value as { archives: Archive[] }).archives) }).catch(e => { if (live) setError(`无法读取删除后的历史：${e?.message ?? e}`) })
    return () => { live = false; request.current += 1 }
  }, [call, computer?.hostDeviceId])
  const entries = [
    ...(team?.bots ?? []).map(bot => ({ id: bot.id, title: bot.name, kind: 'bot' as const, hidden: bot.hidden, parts: bot.parts?.length ?? 0 })),
    ...(team?.rooms ?? []).map(room => ({ id: room.id, title: roomTitle(room), kind: 'room' as const, hidden: room.hidden, parts: 0 })),
  ].filter(entry => (entry.hidden === true) === archived && (scope === 'all' || entry.kind === 'bot' && entry.id === scope))
  const read = async (archive: Archive, sessionId: string, beforeSeq?: number) => {
    const token = ++request.current
    setBusy(true); setError(null)
    try {
      const page = await call('conversation-archive-read', { botId: archive.id, sessionId, beforeSeq }) as HistoryPage
      if (request.current !== token) return
      setHistory(prior => ({ archive, sessionId, page: { ...page, messages: beforeSeq !== undefined && prior?.sessionId === sessionId ? [...page.messages, ...prior.page.messages] : page.messages } }))
    } catch (e) { if (request.current === token) setError(String((e as Error).message ?? e)) }
    finally { if (request.current === token) setBusy(false) }
  }
  const run = async (endpoint: string, payload: unknown) => {
    setBusy(true); setError(null)
    try { await call(endpoint, payload); refresh?.() }
    catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  const button = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" disabled={busy || !online} onPress={onPress} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: p.accent }}>{label}</Text></Pressable>
  if (history) return <SettingsScreen><SettingsBack title={`${history.archive.name} · 历史只读`} onBack={() => { request.current += 1; setHistory(null); setBusy(false) }} /><ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
    <Text style={{ color: p.ink3 }}>Bot 已删除，此处保留对话文字，不能继续执行任务。附件和工具详情仍保留在设备端原始会话中。</Text>
    <SettingsSelect label="历史分段" value={history.sessionId} options={history.archive.sessionIds.map((id, i) => ({ value: id, label: `第 ${i + 1} 段`, detail: id }))} onPick={id => void read(history.archive, id)} disabled={busy} />
    {history.page.hasMore && history.page.beforeSeq !== null ? button('加载更早消息', () => void read(history.archive, history.sessionId, history.page.beforeSeq!)) : null}
    {error ? <Text style={{ color: p.danger }}>{error}</Text> : null}
    {history.page.messages.map(message => <View key={message.seq} style={{ backgroundColor: p.card, padding: 14, borderRadius: 12, gap: 8 }}><Text style={{ color: p.ink3 }}>{message.role === 'user' ? '用户 / 输入' : history.archive.name}</Text><Text selectable style={{ color: p.ink, lineHeight: 23 }}>{message.text}</Text></View>)}
    {!history.page.messages.length ? <Text style={{ color: p.ink3 }}>此页没有对话文字。</Text> : null}
  </ScrollView></SettingsScreen>
  return <SettingsScreen><SettingsBack title="会话与归档" onBack={() => navigation.goBack()} /><ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <Text style={{ color: p.ink2 }}>{deviceLabel(computer)}</Text>
    <Text style={{ color: p.ink3 }}>归档仅收起 Bot/群聊，定时任务继续执行；删除 Bot 会停止执行并保留历史。聊天的自动上下文分段可在原聊天向上翻阅。</Text>
    <SettingsSelect label="查看范围" value={scope} options={[{ value: 'all', label: '当前设备的全部 Bot 和群聊' }, ...(team?.bots ?? []).map(bot => ({ value: bot.id, label: bot.name })), ...archives.filter(a => !team?.bots.some(b => b.id === a.id)).map(a => ({ value: a.id, label: `${a.name}（已删除）` }))]} onPick={setScope} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{button(!deleted && archived ? '✓ 已归档' : '已归档', () => { setArchived(true); setDeleted(false) })}{button(!deleted && !archived ? '✓ 活跃会话' : '活跃会话', () => { setArchived(false); setDeleted(false) })}{button(deleted ? '✓ 已删除 Bot 历史' : '已删除 Bot 历史', () => setDeleted(true))}</View>
    {error ? <Text accessibilityRole="alert" style={{ color: p.danger }}>{error}</Text> : null}
    {!deleted && entries.length === 0 ? <Text style={{ color: p.ink3 }}>暂无{archived ? '已归档' : '活跃'}会话</Text> : null}
    {!deleted && entries.map(entry => <View key={`${entry.kind}:${entry.id}`} style={{ padding: 12, gap: 6, borderWidth: 0.5, borderColor: p.line, borderRadius: 12, backgroundColor: p.card }}>
      <Text style={{ color: p.ink }}>{entry.title}</Text><Text style={{ color: p.ink3 }}>{entry.kind === 'bot' ? 'Bot' : '群聊'} · {deviceLabel(computer)}{entry.parts ? ` · ${entry.parts} 个历史分段` : ''}</Text>
      <View style={{ flexDirection: 'row' }}>{button('查看会话', () => openChat(navigation, { kind: entry.kind, id: entry.id }))}{button(archived ? '恢复会话' : '归档会话', () => void run('set-flags', { id: entry.id, hidden: !archived }))}</View>
    </View>)}
    {deleted && archives.filter(a => scope === 'all' || scope === a.id).map(archive => <View key={archive.id} style={{ padding: 14, borderWidth: 0.5, borderColor: p.line, borderRadius: 12, gap: 6 }}><Text style={{ color: p.ink }}>{archive.name}</Text><Text style={{ color: p.ink3 }}>{archive.sessionIds.length} 个历史分段 · {new Date(archive.deletedAt).toLocaleString()}</Text>{archive.sessionIds.length ? button('查看删除后的历史', () => void read(archive, archive.sessionIds[0])) : null}</View>)}
    {deleted && !archives.some(a => scope === 'all' || scope === a.id) ? <Text style={{ color: p.ink3 }}>暂无已登记的删除历史。新版开始记录所属 Bot；更早的删除记录需到设备端 DSH 归档查看。</Text> : null}
    <Text style={{ color: p.ink3 }}>DSH Classic 独立会话的归档在电脑端设置中管理。</Text>
  </ScrollView></SettingsScreen>
}
