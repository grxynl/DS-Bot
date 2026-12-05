import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTeam } from '../team/context.tsx'
import { type as typeScale, useTheme } from '../ui/tokens.ts'
import { deviceLabel } from './device-label.ts'
import { initialFolder, selectableFolder } from './bot-settings.ts'

type Listing = { path: string; crumbs?: { path: string }[]; entries: { name: string; path: string }[]; truncated?: boolean }

/** 仅展示当前设备实际可访问的目录；失败或加载过程中不能选中旧路径。 */
export function DirectoryPicker({ initial, onPick, onClose }: { initial: string; onPick: (path: string, hostId: string) => void; onClose: () => void }) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  const { computer } = useTeam()
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: p.main, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <Pressable accessibilityRole="button" onPress={onClose} style={{ minHeight: 48, padding: 14 }}><Text style={{ color: p.accent }}>取消选择</Text></Pressable>
      <DirectoryBrowser key={computer?.hostDeviceId} initial={initial} onPick={onPick} />
    </View>
  </Modal>
}

/** 目录入口统一使用设备工作区；成功列出后才能保存，避免旧请求与手输路径误保存。 */
export function DirectoryBrowser({ initial, onPick, busy = false }: { initial: string; onPick: (path: string, hostId: string) => void; busy?: boolean }) {
  const { p } = useTheme()
  const { call, computer, online } = useTeam()
  const [path, setPath] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [listing, setListing] = useState<Listing | null>(null)
  const [recent, setRecent] = useState<{ path: string; title: string }[]>([])
  const [root, setRoot] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const requested = useRef<string | null>(null)
  const go = (next: string) => { requested.current = next; setListing(null); setError(null); setPath(next); setRetry(value => value + 1) }
  useEffect(() => {
    let live = true
    void call('folders').then(v => {
      if (!live) return
      const folders = v as { folders?: typeof recent; team?: string }
      setRecent(folders.folders ?? []); setRoot(folders.team ?? '')
      go(initialFolder(initial, folders))
    }).catch(e => { if (live) setError(String(e?.message ?? e)) })
    return () => { live = false }
  }, [call])
  useEffect(() => {
    let live = true
    if (path === null) return
    setListing(null); setError(null)
    void call('folder-list', { path }).then(v => { if (live && requested.current === path) { const next = v as Listing; setListing(next); setTyped(next.path) } })
      .catch(e => { if (live) setError(String(e?.message ?? e)) })
    return () => { live = false }
  }, [call, path, computer?.hostDeviceId, retry])
  const row = (label: string, action: () => void, key = label) => <Pressable key={key} accessibilityRole="button" onPress={action} style={{ minHeight: 48, padding: 14, borderBottomWidth: 0.5, borderColor: p.line }}><Text style={[typeScale.settingsRow, { color: p.ink }]}>{label}</Text></Pressable>
  const chooseEnabled = selectableFolder(listing?.path ?? '', listing, online) && !busy
  return <View style={{ flex: 1 }}>
      <Text style={[typeScale.headerTitle, { color: p.ink, padding: 14 }]}>选择项目目录</Text>
      <Text style={[typeScale.small, { color: p.ink2, paddingHorizontal: 14 }]}>{deviceLabel(computer)}</Text>
      <Text selectable style={[typeScale.small, { color: p.ink3, padding: 14 }]}>{listing?.path || path || '工作区'}</Text>
      <View style={{ padding: 14, flexDirection: 'row', gap: 8 }}><TextInput accessibilityLabel="目录路径" value={typed} onChangeText={setTyped} placeholder="粘贴完整目录路径" placeholderTextColor={p.ink3} autoCapitalize="none" autoCorrect={false} style={{ flex: 1, color: p.ink, borderWidth: 0.5, borderColor: p.line, borderRadius: 8, padding: 10 }} /><Pressable accessibilityRole="button" onPress={() => { if (typed.trim()) go(typed.trim()) }} style={{ justifyContent: 'center', minWidth: 44 }}><Text style={{ color: p.accent }}>前往</Text></Pressable></View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {row('返回工作区', () => go(root))}
        {recent.map(item => row(item.title || item.path, () => go(item.path), item.path))}
        {listing?.crumbs?.slice(0, -1).map(item => row(`上级 · ${item.path}`, () => go(item.path), `up:${item.path}`))}
        {listing?.entries.map(item => row(`▸ ${item.name}`, () => go(item.path), item.path))}
        {listing?.entries.length === 0 ? <Text style={{ color: p.ink3, padding: 14 }}>没有下级目录</Text> : null}
        {listing?.truncated ? <Text style={{ color: p.ink3, padding: 14 }}>目录较多，部分目录未显示。</Text> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: p.danger, padding: 14 }}>{error}</Text> : !listing ? <ActivityIndicator color={p.accent} /> : null}
        <Text style={{ color: p.ink3, padding: 14 }}>也可以对 Bot 说：“把你的工作目录设为这个项目”。Bot 可以修改自己的目录和指令；执行器与权限由你选择。</Text>
      </ScrollView>
      <Pressable accessibilityRole="button" disabled={!chooseEnabled || !computer} onPress={() => { if (chooseEnabled && listing && computer) onPick(listing.path, computer.hostDeviceId) }} style={{ minHeight: 48, padding: 14, margin: 14, borderRadius: 12, backgroundColor: p.accent, opacity: chooseEnabled ? 1 : 0.4 }}>
        <Text style={{ color: p.accentInk, textAlign: 'center' }}>{busy ? '正在保存…' : '使用此目录'}</Text>
      </Pressable>
    </View>
}
