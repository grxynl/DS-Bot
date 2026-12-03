import { PairCamera } from './PairCamera'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { parsePhonePairingInput, parseWebPairingInput } from '../team/pair-input.ts'
import { openLink } from '../connection.ts'
import { addComputer, type PhoneIdentity, type SavedComputer } from '../store.ts'
import { errorText } from '../team/link.ts'
import { t } from '../ui/i18n.ts'
import { radius, type as typeScale, useTheme } from '../ui/tokens.ts'
import { AppBackProvider } from '../nav/AppBack.tsx'

export function Pair({ identity, offer, onPaired, onCancel }: { identity: PhoneIdentity; offer?: string | null; onPaired: (computer: SavedComputer) => void; onCancel?: () => void }) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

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
        <Text style={[typeScale.largeTitle, { color: p.ink, textAlign: 'center' }]}>{t('Connect a computer')}</Text>
        <Text style={[typeScale.settingsRow, { color: p.ink2, marginTop: 12, textAlign: 'center' }]}>{t('Paste your computer connection key. It includes the address, so you do not need to scan a code on each device.')}</Text>
        <Text style={[typeScale.small, { color: p.ink2, marginTop: 10, textAlign: 'center' }]}>{Platform.OS === 'web' ? t('Use the browser key from Settings → Connection → Phone on the computer.') : t('Use the phone app key from Settings → Connection → Phone on the computer. This is not your model API key.')}</Text>
        <View style={styles.pairRow}>
          <TextInput value={link} onChangeText={setLink} placeholder="awb1.… / dsbot://pair?…" placeholderTextColor={p.ink3} autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete="off" editable={!busy}
            returnKeyType="go" onSubmitEditing={() => { if (link.trim() !== '') void pair(link) }}
            style={[styles.input, { color: p.ink, backgroundColor: p.hover }]} accessibilityLabel={t('Connection key or pairing link')} />
          <Pressable accessibilityRole="button" disabled={busy || link.trim() === ''} onPress={() => void pair(link)}
            style={[styles.button, { backgroundColor: p.accent, opacity: busy || link.trim() === '' ? 0.35 : 1 }]}>
            <Text style={[typeScale.settingsRow, { color: p.accentInk, fontWeight: '600' }]}>{t('Connect')}</Text>
          </Pressable>
        </View>
        {busy ? <ActivityIndicator style={{ marginTop: 20 }} color={p.accent} /> : null}
        {error ? <Text style={[typeScale.settingsRow, { color: p.danger, marginTop: 12, textAlign: 'center' }]} accessibilityRole="alert">{error}</Text> : null}
        <Text style={[typeScale.small, { color: p.ink2, marginTop: 16, textAlign: 'center' }]}>{t('Your other devices stay connected. You can switch computers in device management.')}</Text>
        {Platform.OS !== 'web' ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => setScanning(value => !value)} style={{ marginTop: 16, minHeight: 44, justifyContent: 'center' }}>
          <Text style={[typeScale.settingsRow, { color: p.accent }]}>{scanning ? t('Hide scanner') : t('Scan a QR code instead')}</Text>
        </Pressable> : null}
        {scanning ? <PairCamera busy={busy} onScan={uri => void pair(uri)} /> : null}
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
