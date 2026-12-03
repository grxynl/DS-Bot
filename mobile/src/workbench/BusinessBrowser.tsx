import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { ChevronLeftIcon } from '../ui/icons.tsx'
import { type as typeScale, useTheme } from '../ui/tokens.ts'
import { businessNavigationAllowed } from './ui-state.ts'

export function BusinessBrowser({ url, title, onBack }: { url: string; title: string; onBack: () => void }) {
  const { p } = useTheme()
  const [blocked, setBlocked] = useState<{ label: string; external: string | null } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  return (
    <View style={{ flex: 1, backgroundColor: p.main }}>
      <View style={[styles.head, { borderBottomColor: p.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={onBack} style={styles.back}>
          <ChevronLeftIcon size={20} color={p.ink2} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[typeScale.rowName, { color: p.ink }]} numberOfLines={1}>{title}</Text>
          <Text style={[typeScale.caption, { color: p.ink3 }]} numberOfLines={1}>{url}</Text>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <WebView
          key={reloadKey}
          source={{ uri: url }}
          style={{ flex: 1, backgroundColor: p.main }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={request => {
            if (businessNavigationAllowed(url, request.url)) { setBlocked(null); return true }
            if (request.url !== 'about:blank') setBlocked(safeUrlLabel(request.url))
            return false
          }}
          onLoadStart={() => setFailed(null)}
          onError={() => setFailed('页面加载失败，请检查业务地址或网络后重试。')}
          onHttpError={event => setFailed(`页面返回 HTTP ${event.nativeEvent.statusCode}，请检查业务地址。`)}
          setSupportMultipleWindows={false}
          javaScriptEnabled
          domStorageEnabled
        />
        {failed !== null ? (
          <View style={[styles.overlay, { backgroundColor: p.main }]}>
            <Text style={[typeScale.small, { color: p.danger, textAlign: 'center' }]}>{failed}</Text>
            <TextButton label="重试" onPress={() => { setFailed(null); setReloadKey(value => value + 1) }} />
            <TextButton label="返回项目" onPress={onBack} />
          </View>
        ) : null}
        {blocked !== null ? (
          <View style={[styles.blocked, { backgroundColor: p.card, borderColor: p.line2 }]}>
            <Text style={[typeScale.small, { color: p.ink, flex: 1 }]} numberOfLines={2}>页面尝试打开其他站点：{blocked.label}</Text>
            <Pressable accessibilityRole="button" onPress={() => { if (blocked.external !== null) void Linking.openURL(blocked.external); else setBlocked(null) }}
              style={[styles.action, { backgroundColor: p.hover }]}>
              <Text style={[typeScale.small, { color: p.ink, fontWeight: '600' }]}>外部打开</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭提示" onPress={() => setBlocked(null)} style={styles.close}>
              <Text style={{ color: p.ink2, fontSize: 18 }}>×</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  )
}

function safeUrlLabel(raw: string): { label: string; external: string | null } {
  try {
    const url = new URL(raw)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username !== '' || url.password !== '') {
      return { label: `${url.protocol.replace(':', '')} 链接（已隐藏地址和凭据）`, external: null }
    }
    return { label: url.origin + url.pathname, external: url.href }
  } catch {
    return { label: '无法识别的链接', external: null }
  }
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { p } = useTheme()
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, { backgroundColor: p.accent }]}>
    <Text style={[typeScale.small, { color: p.accentInk, fontWeight: '600' }]}>{label}</Text>
  </Pressable>
}

const styles = StyleSheet.create({
  head: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingRight: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  blocked: { position: 'absolute', left: 12, right: 12, bottom: 12, minHeight: 52, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingVertical: 4 },
  action: { minHeight: 44, borderRadius: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  overlay: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  button: { minHeight: 44, borderRadius: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
})
