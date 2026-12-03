import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTeam } from '../team/context.tsx'
import { useTheme } from '../ui/tokens.ts'
import type { ProjectRecord } from './projects.ts'

const labels: Record<string, string> = { 'read-only': '只读', 'workspace-write': '工作区读写', 'danger-full-access': '管理员权限' }

/** 权限读取并写入执行设备的正式 Bot/群聊配置，不用本地标记冒充授权。 */
export function ProjectAccess({ project }: { project: ProjectRecord }) {
  const { p } = useTheme()
  const { team, call, computer, online, refresh } = useTeam()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const binding = project.binding
  const valid = binding && binding.hostId === computer?.hostDeviceId
  const target = valid ? binding.kind === 'bot' ? team?.bots.find(b => b.id === binding.targetId) : team?.rooms?.find(r => r.id === binding.targetId) : null
  const catalog = (team as { permissions?: { options: { value: string; name: string }[]; defaultPreset?: string } } | null)?.permissions
  const permission = (target as { permission?: string } | null)?.permission ?? catalog?.defaultPreset
  const apply = async (patch: Record<string, string>) => {
    if (!valid || !binding || !online) return
    setBusy(true); setMessage('')
    try {
      await call(binding.kind === 'bot' ? 'update-bot' : 'update-room', { id: binding.targetId, ...patch })
      const current = await call('state') as { bots?: { id: string; permission?: string; workDir?: string }[]; rooms?: { id: string; permission?: string; workDir?: string }[] }
      const saved = (binding.kind === 'bot' ? current.bots : current.rooms)?.find(entry => entry.id === binding.targetId)
      if (!saved || Object.entries(patch).some(([key, value]) => saved[key as 'permission' | 'workDir'] !== value)) throw new Error('设备配置尚未确认，请刷新核对')
      refresh?.(); setMessage('已保存到执行设备')
    } catch (e) { setMessage(`未确认修改：${String((e as Error).message ?? e)}`) } finally { setBusy(false) }
  }
  return <View style={{ padding: 16, gap: 10, backgroundColor: p.card, borderRadius: 14, borderColor: p.line, borderWidth: 0.5 }}>
    <Text style={{ color: p.ink, fontWeight: '600' }}>项目执行权限</Text>
    <Text style={{ color: p.ink2 }}>{target ? `执行者：${target.name} · ${labels[permission ?? ''] || permission || '跟随设备'}` : '连接绑定设备后可配置执行权限'}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{catalog?.options.filter(option => Object.hasOwn(labels, option.value)).map(option => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: permission === option.value }} disabled={busy || !target || !online} onPress={() => void apply({ permission: option.value })} style={{ padding: 12, minHeight: 44, backgroundColor: permission === option.value ? p.accent : p.hover, borderRadius: 12 }}><Text style={{ color: permission === option.value ? p.accentInk : p.ink }}>{labels[option.value]}</Text></Pressable>)}</View>
    <Text style={{ color: p.ink3 }}>设置作用于绑定的 Bot 或群聊及其任务；共享该执行者的其他项目也受影响。只读发布目录始终不可写，修改源码请选择开发目录。巡检模板仍按只读要求执行。</Text>
    {project.workspacePath ? <><Text selectable style={{ color: p.ink2 }}>当前工作目录：{target?.workDir || '设备默认工作区'}</Text><Pressable accessibilityRole="button" disabled={busy || !target || !online || project.workspaceHostId !== computer?.hostDeviceId} onPress={() => void apply({ workDir: project.workspacePath! })} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: p.accent }}>将项目目录设为执行者工作目录</Text></Pressable></> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: p.ink2 }}>{message}</Text> : null}
  </View>
}
