import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { useTeam } from '../team/context.tsx'
import { SettingsBack, SettingsScreen } from '../screens/settings-primitives.tsx'
import { openChat } from '../nav/open-chat.ts'
import { useTheme } from '../ui/tokens.ts'
import { roomTitle } from '../ui/phrases.ts'
import { deviceLabel } from './device-label.ts'

/** 归档只控制列表可见性，既不删除历史，也不暗中停止任务。 */
export function Conversations({ navigation }: any) {
  const { p } = useTheme()
  const { team, call, computer, refresh, online } = useTeam()
  const [archived, setArchived] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { refresh?.() }, [refresh])
  const entries = [
    ...(team?.bots ?? []).map(bot => ({ id: bot.id, title: bot.name, kind: 'bot' as const, hidden: bot.hidden, parts: bot.parts?.length ?? 0 })),
    ...(team?.rooms ?? []).map(room => ({ id: room.id, title: roomTitle(room), kind: 'room' as const, hidden: room.hidden, parts: 0 })),
  ].filter(entry => (entry.hidden === true) === archived)
  const run = async (endpoint: string, payload: unknown) => {
    setBusy(true); setError(null)
    try { await call(endpoint, payload); refresh?.() }
    catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  const button = (label: string, onPress: () => void) => <Pressable accessibilityRole="button" disabled={busy || !online} onPress={onPress} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: p.accent }}>{label}</Text></Pressable>
  return <SettingsScreen><SettingsBack title="会话与归档" onBack={() => navigation.goBack()} /><ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <Text style={{ color: p.ink2 }}>{deviceLabel(computer)}</Text>
    <Text style={{ color: p.ink3 }}>归档会收起会话，历史仍保留；定时任务继续执行，可在任务管理中暂停。上下文回收产生的历史分段在原聊天向上翻阅。永久删除的 Bot 没有回收站。</Text>
    <View style={{ flexDirection: 'row' }}>{button(archived ? '✓ 已归档' : '已归档', () => setArchived(true))}{button(!archived ? '✓ 全部活跃会话' : '全部活跃会话', () => setArchived(false))}</View>
    {error ? <Text accessibilityRole="alert" style={{ color: p.danger }}>{error}</Text> : null}
    {entries.length === 0 ? <Text style={{ color: p.ink3 }}>暂无{archived ? '已归档' : '活跃'}会话</Text> : null}
    {entries.map(entry => <View key={`${entry.kind}:${entry.id}`} style={{ padding: 12, gap: 6, borderWidth: 0.5, borderColor: p.line, borderRadius: 12, backgroundColor: p.card }}>
      <Text style={{ color: p.ink }}>{entry.title}</Text><Text style={{ color: p.ink3 }}>{entry.kind === 'bot' ? 'Bot' : '群聊'} · {deviceLabel(computer)}{entry.parts ? ` · ${entry.parts} 个历史分段` : ''}</Text>
      <View style={{ flexDirection: 'row' }}>{button('查看会话', () => openChat(navigation, { kind: entry.kind, id: entry.id }))}{button(archived ? '恢复会话' : '归档会话', () => void run('set-flags', { id: entry.id, hidden: !archived }))}</View>
    </View>)}
    <Text style={{ color: p.ink3 }}>DSH Classic 独立会话的归档在电脑端设置中管理。</Text>
  </ScrollView></SettingsScreen>
}
