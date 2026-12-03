import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useTeam } from '../team/context.tsx'
import { SettingsBack, SettingsScreen } from '../screens/settings-primitives.tsx'
import { type as typeScale, useTheme } from '../ui/tokens.ts'
import { deviceLabel } from './device-label.ts'
import { isValidScheduleTime, isValidScheduleTimeZone } from './inspection.ts'
import { readPrefs } from '../store.ts'
import { reportInstructions } from './report-policy.ts'

interface Task { id: string; sessionId: string; title: string; prompt: string; updatedAt: string; kind: string; time?: string; timeZone?: string; status?: string }

/** 原位修改同一任务；版本变化或断线时保留编辑内容，交由用户重新读取核对。 */
export function ScheduleEditor({ route, navigation }: any) {
  const { p } = useTheme()
  const { call, computer, online } = useTeam()
  const [task, setTask] = useState<Task | null>(null)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [time, setTime] = useState('')
  const [zone, setZone] = useState('Asia/Shanghai')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const load = async () => {
    setError(null); setBusy(true)
    try {
      const view = await call('schedules') as { canEdit?: boolean; tasks?: Task[] }
      if (!view.canEdit) throw new Error('当前设备尚不支持编辑定时任务，请更新设备服务')
      const found = view.tasks?.find(entry => entry.id === route.params?.id)
      if (!found) throw new Error('任务已删除或不属于当前设备')
      setTask(found); setTitle(found.title); setPrompt(found.prompt); setTime(found.time?.replace(/\.000$/, '') ?? ''); setZone(found.timeZone ?? 'Asia/Shanghai')
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  useEffect(() => { setTask(null); void load() }, [call, route.params?.id, computer?.hostDeviceId])
  const save = async () => {
    if (!task || !online) return
    if (!title.trim() || !prompt.trim()) { setError('标题和执行内容不能为空'); return }
    const timingChanged = task.kind === 'daily' && (time !== task.time?.replace(/\.000$/, '') || zone !== task.timeZone)
    if (timingChanged && (!isValidScheduleTime(time) || !isValidScheduleTimeZone(zone))) { setError('请填写有效的时间和时区'); return }
    setBusy(true); setError(null); setNotice('')
    try {
      const value = await call('schedule-update', { id: task.id, sessionId: task.sessionId, expectedUpdatedAt: task.updatedAt ?? null,
        title: title.trim(), prompt: prompt.trim(), ...(timingChanged ? { when: { kind: 'daily', time, timeZone: zone } } : {}) }) as { tasks: Task[] }
      const saved = value.tasks.find(entry => entry.id === task.id)
      if (!saved || saved.title !== title.trim() || saved.prompt !== prompt.trim()) throw new Error('未能核对保存结果，请重新读取后检查')
      setTask(saved); setNotice('已保存到设备。已开始的执行保持原请求，后续执行使用新设置。')
    } catch (e) { setError(`保存未确认：${String((e as Error).message ?? e)}。请重新读取核对，勿重复创建任务。`) } finally { setBusy(false) }
  }
  const field = (label: string, value: string, update: (value: string) => void, multiline = false) => <View style={{ gap: 6 }}><Text style={{ color: p.ink2 }}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={update} multiline={multiline} autoCapitalize="none" style={{ padding: 12, minHeight: multiline ? 180 : 48, textAlignVertical: 'top', borderWidth: 0.5, borderRadius: 10, borderColor: p.line2, color: p.ink, backgroundColor: p.card }} /></View>
  return <SettingsScreen><SettingsBack title="编辑定时任务" onBack={() => navigation.goBack()} /><ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
    <Text style={[typeScale.small, { color: p.ink3 }]}>{deviceLabel(computer)} · {task?.status === 'paused' ? '已暂停' : '任务设置'}</Text>
    {field('任务标题', title, setTitle)}
    {task?.kind === 'daily' ? <>{field('每日时间', time, setTime)}{field('时区', zone, setZone)}</> : <Text style={{ color: p.ink3 }}>保留原执行频率</Text>}
    {field('执行内容', prompt, setPrompt, true)}
    <Pressable accessibilityRole="button" onPress={() => void readPrefs().then(prefs => setPrompt(text => `${text}\n\n${reportInstructions(prefs.reportPrefix)}`))} style={{ padding: 12 }}><Text style={{ color: p.accent }}>添加最终报告收录规则</Text></Pressable>
    {error ? <Text accessibilityRole="alert" style={{ color: p.danger }}>{error}</Text> : null}
    {notice ? <Text style={{ color: p.green }}>{notice}</Text> : null}
    <Pressable accessibilityRole="button" disabled={busy || !task || !online} onPress={() => void save()} style={{ padding: 14, borderRadius: 12, backgroundColor: p.accent, opacity: busy || !task || !online ? 0.4 : 1 }}><Text style={{ color: p.accentInk, textAlign: 'center' }}>{busy ? '处理中…' : '保存任务修改'}</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void load()} style={{ padding: 14 }}><Text style={{ color: p.accent, textAlign: 'center' }}>重新读取（替换当前编辑）</Text></Pressable>
  </ScrollView></SettingsScreen>
}
