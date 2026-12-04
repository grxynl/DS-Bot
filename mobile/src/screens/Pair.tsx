import { PairCamera } from './PairCamera'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { parsePhonePairingInput, parseWebPairingInput } from '../team/pair-input.ts'
import { openLink } from '../connection.ts'
import { addComputer, loadComputer, setActiveComputer, type PhoneIdentity, type SavedComputer } from '../store.ts'
import { loginApp } from '../workbench/app-access.ts'
import { phoneName } from '../phone-name.ts'
import { errorText } from '../team/link.ts'
import { t } from '../ui/i18n.ts'
import { radius, type as typeScale, useTheme } from '../ui/tokens.ts'
import { AppBackProvider } from '../nav/AppBack.tsx'

export function Pair({ identity, offer, onPaired, onCancel }: { identity: PhoneIdentity; offer?: string | null; onPaired: (computer: SavedComputer) => void; onCancel?: () => void }) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  const [link, setLink] = useState('')
  const [password, setPassword] = useState('')
  const [manual, setManual] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const login = async () => {
    if (busyRef.current || !password) return
    busyRef.current = true; setBusy(true); setError(null)
    const secret = password
    setPassword('')
    try {
      const devices = await loginApp(secret, identity, Platform.OS === 'web' ? 'browser' : 'phone', phoneName(Platform.OS, Platform.constants as Parameters<typeof phoneName>[1]))
      if (!devices.length) throw new Error('登录成功，设备目录暂时为空，请稍后重试')
      const current = await loadComputer()
      const selected = devices.find(item => item.hostDeviceId === current?.hostDeviceId) ?? devices[0]
      await setActiveComputer(selected.hostDeviceId)
      if (mounted.current) onPaired(selected)
    } catch (failure) { if (mounted.current) setError(errorText(failure)) }
    finally { busyRef.current = false; if (mounted.current) setBusy(false) }
  }

  const pair = useCallback(async (uri: string) => {
    if (busyRef.current) return
    busyRef.current = true; setBusy(true); setError(null)
    try {
      const offer = Platform.OS === 'web' ? parseWebPairingInput(uri) : parsePhonePairingInput(uri)
      const client = await openLink(offer, identity, offer.code)
      await client.close()
      if (!mounted.current) return
      setLink('')
      onPaired(await addComputer(offer))
    } catch (failure) {
      if (mounted.current) setError(uri.trim().startsWith('awb1.') && (failure as { code?: string })?.code === 'NOT_PAIRED'
        ? t('This key was reset, this device was removed, or too many attempts were made. Check the key or try again in a minute.') : errorText(failure))
    }
    finally { busyRef.current = false; if (mounted.current) setBusy(false) }
  }, [identity, onPaired])

  useEffect(() => {
    if (offer === null || offer === undefined) return
    setLink(offer)
    void pair(offer)
  }, [offer, pair])

  return (
    <AppBackProvider onBack={() => { onCancel?.(); return true }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: p.main }}>
      <ScrollView contentContainerStyle={[styles.center, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <Text style={[typeScale.largeTitle, { color: p.ink, textAlign: 'center' }]}>登录 AI Workbench</Text>
        <Text style={[typeScale.settingsRow, { color: p.ink2, marginTop: 12, textAlign: 'center' }]}>只需一个 App 密钥，自动找回你的电脑与 AI 团队。</Text>
        <View style={[styles.pairRow, { maxWidth: 520, alignSelf: 'center', width: '100%' }]}>
          <TextInput value={password} onChangeText={setPassword} placeholder="输入 App 密钥" placeholderTextColor={p.ink3} accessibilityLabel="App 密钥" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" editable={!busy} returnKeyType="go" onSubmitEditing={() => void login()} style={[styles.input, { color: p.ink, backgroundColor: p.hover }]} />
          <Pressable accessibilityRole="button" disabled={busy || !password} onPress={() => void login()} style={[styles.button, { backgroundColor: p.accent, opacity: busy || !password ? 0.35 : 1 }]}><Text style={[typeScale.settingsRow, { color: p.accentInk, fontWeight: '600' }]}>登录</Text></Pressable>
        </View>
        <Text style={[typeScale.small, { color: p.ink2, marginTop: 16, textAlign: 'center' }]}>登录后自动同步设备。换手机或重装后，使用同一个 App 密钥即可。</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setManual(value => !value)} style={{ marginTop: 16, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: p.ink2 }}>{manual ? '收起其他连接方式' : '其他连接方式'}</Text></Pressable>
        {manual ? <>
        <Text style={[typeScale.small, { color: p.ink2, marginTop: 10, textAlign: 'center' }]}>连接目录之外的电脑，可使用该电脑的连接密钥或二维码。</Text>
        <View style={styles.pairRow}>
          <TextInput value={link} onChangeText={setLink} placeholder="awb1.… / dsbot://pair?…" placeholderTextColor={p.ink3} autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete="off" editable={!busy}
            returnKeyType="go" onSubmitEditing={() => { if (link.trim() !== '') void pair(link) }}
            style={[styles.input, { color: p.ink, backgroundColor: p.hover }]} accessibilityLabel={t('Connection key or pairing link')} />
          <Pressable accessibilityRole="button" disabled={busy || link.trim() === ''} onPress={() => void pair(link)}
            style={[styles.button, { backgroundColor: p.accent, opacity: busy || link.trim() === '' ? 0.35 : 1 }]}>
            <Text style={[typeScale.settingsRow, { color: p.accentInk, fontWeight: '600' }]}>{t('Connect')}</Text>
          </Pressable>
        </View>
        {Platform.OS !== 'web' ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => setScanning(value => !value)} style={{ marginTop: 16, minHeight: 44, justifyContent: 'center' }}>
          <Text style={[typeScale.settingsRow, { color: p.accent }]}>{scanning ? t('Hide scanner') : t('Scan a QR code instead')}</Text>
        </Pressable> : null}
        {scanning ? <PairCamera busy={busy} onScan={uri => void pair(uri)} /> : null}
        </> : null}
        {busy ? <ActivityIndicator style={{ marginTop: 20 }} color={p.accent} /> : null}
        {error ? <Text style={[typeScale.settingsRow, { color: p.danger, marginTop: 12, textAlign: 'center' }]} accessibilityRole="alert">{error}</Text> : null}
        {onCancel !== undefined ? (
          <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={8} style={{ marginTop: 20, minHeight: 44, justifyContent: 'center' }}>
            <Text style={[typeScale.settingsRow, { color: p.ink2 }]}>{t('Cancel')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
    </AppBackProvider>
  )
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  pairRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 44, borderRadius: radius.input, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  button: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
})
