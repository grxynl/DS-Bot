import { useEffect, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTeam } from '../team/context.tsx'
import { type as typeScale, useTheme } from '../ui/tokens.ts'
import { deviceLabel } from './device-label.ts'

type Listing = { path: string; crumbs?: { path: string }[]; entries: { name: string; path: string }[]; truncated?: boolean }

/** 仅展示当前设备实际可访问的目录；失败或加载过程中不能选中旧路径。 */
export function DirectoryPicker({ initial, onPick, onClose }: { initial: string; onPick: (path: string, hostId: string) => void; onClose: () => void }) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  const { call, computer, online } = useTeam()
  const [path, setPath] = useState(initial)
  const [listing, setListing] = useState<Listing | null>(null)
  const [recent, setRecent] = useState<{ path: string; title: string }[]>([])
  const [root, setRoot] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void call('folders').then(v => {
      if (!live) return
      const folders = v as { folders?: typeof recent; team?: string }
      setRecent(folders.folders ?? []); setRoot(folders.team ?? '')
      if (!initial && folders.team) setPath(folders.team)
    }).catch(() => {})
    return () => { live = false }
  }, [call])
  useEffect(() => {
    let live = true
    setListing(null); setError(null)
    void call('folder-list', { path }).then(v => { if (live) setListing(v as Listing) })
      .catch(e => { if (live) setError(String(e?.message ?? e)) })
    return () => { live = false }
  }, [call, path, computer?.hostDeviceId])
  const row = (label: string, action: () => void, key = label) => <Pressable key={key} accessibilityRole="button" onPress={action} style={{ minHeight: 48, padding: 14, borderBottomWidth: 0.5, borderColor: p.line }}><Text style={[typeScale.settingsRow, { color: p.ink }]}>{label}</Text></Pressable>
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: p.main, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {row('取消选择', onClose)}
      <Text style={[typeScale.headerTitle, { color: p.ink, padding: 14 }]}>选择项目目录</Text>
      <Text style={[typeScale.small, { color: p.ink2, paddingHorizontal: 14 }]}>{deviceLabel(computer)}</Text>
      <Text selectable style={[typeScale.small, { color: p.ink3, padding: 14 }]}>{listing?.path || path || '工作区'}</Text>
      <ScrollView>
        {row('返回工作区', () => setPath(root))}
        {recent.map(item => row(item.title || item.path, () => setPath(item.path), item.path))}
        {listing?.crumbs?.slice(0, -1).map(item => row(`上级 · ${item.path}`, () => setPath(item.path), `up:${item.path}`))}
        {listing?.entries.map(item => row(`▸ ${item.name}`, () => setPath(item.path), item.path))}
        {listing?.entries.length === 0 ? <Text style={{ color: p.ink3, padding: 14 }}>没有下级目录</Text> : null}
        {listing?.truncated ? <Text style={{ color: p.ink3, padding: 14 }}>目录较多，部分目录未显示。</Text> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: p.danger, padding: 14 }}>{error}</Text> : !listing ? <ActivityIndicator color={p.accent} /> : null}
      </ScrollView>
      <Pressable accessibilityRole="button" disabled={!listing || !online || !computer} onPress={() => { if (listing && computer) onPick(listing.path, computer.hostDeviceId) }} style={{ minHeight: 48, padding: 14, margin: 14, borderRadius: 12, backgroundColor: p.accent, opacity: listing && online ? 1 : 0.4 }}>
        <Text style={{ color: p.accentInk, textAlign: 'center' }}>使用此目录</Text>
      </Pressable>
    </View>
  </Modal>
}
