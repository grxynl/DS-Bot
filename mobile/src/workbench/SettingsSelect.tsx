import { useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme, type as typeScale } from '../ui/tokens.ts'
import { CheckIcon } from '../ui/icons.tsx'
import { confirmDanger } from '../nav/sheet.tsx'

export interface SelectOption { value: string; label: string; detail?: string; danger?: boolean }

/** 同一选择控件用于手机和 Web，当前值以设备确认后的状态为准。 */
export function SettingsSelect({ label, value, options, disabled, onPick }: { label: string; value?: string; options: SelectOption[]; disabled?: boolean; onPick: (value: string) => void }) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState(false)
  const selected = options.find(option => option.value === value)
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => setOpen(true)} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, borderWidth: 0.5, borderColor: p.line, backgroundColor: p.card, opacity: disabled ? 0.5 : 1 }}>
      <Text style={[typeScale.settingsRow, { color: selected?.danger ? p.danger : p.ink, flex: 1 }]}>{selected?.label ?? value ?? '请选择'}</Text><Text style={{ color: p.ink3 }}>⌄</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <Pressable accessibilityLabel="关闭选项" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} />
      <View style={{ padding: 16, paddingBottom: insets.bottom + 16, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: p.card }}>
        <Text style={[typeScale.headerTitle, { color: p.ink, marginBottom: 12 }]}>{label}</Text>
        <ScrollView style={{ maxHeight: 420 }}>
          {options.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: option.value === value }} onPress={() => { setOpen(false); if (option.value !== value) onPick(option.value) }} style={{ minHeight: 56, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 0.5, borderColor: p.line }}>
            <View style={{ flex: 1 }}><Text style={[typeScale.settingsRow, { color: option.danger ? p.danger : p.ink }]}>{option.label}</Text>{option.detail ? <Text style={[typeScale.small, { color: p.ink3, marginTop: 4 }]}>{option.detail}</Text> : null}</View>
            {option.value === value ? <CheckIcon color={p.accent} /> : null}
          </Pressable>)}
        </ScrollView>
      </View>
    </Modal>
  </>
}

export const permissionLabels: Record<string, string> = { 'read-only': '只读', 'workspace-write': '工作区读写', 'danger-full-access': '完全权限', review: '自动审核，必要时询问我' }
const details: Record<string, string> = { 'read-only': '查看文件，不修改项目', 'workspace-write': '允许在工作区内修改文件', 'danger-full-access': '使用执行设备授予的全部访问权限；容器挂载限制仍然有效', review: '保留工作区限制，由审核模型判断操作，必要时请你确认' }
export function PermissionSelect({ options, value, disabled, onPick }: { options: { value: string; name: string }[]; value?: string; disabled?: boolean; onPick: (value: string) => void }) {
  return <SettingsSelect label="执行权限" value={value} disabled={disabled} options={options.map(option => ({ value: option.value, label: permissionLabels[option.value] ?? option.name, detail: details[option.value], danger: option.value === 'danger-full-access' }))} onPick={next => {
    if (next === 'danger-full-access') confirmDanger('允许完全权限？', '允许', () => onPick(next), details[next])
    else onPick(next)
  }} />
}
