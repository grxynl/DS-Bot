import { useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { ChevronLeftIcon } from '../ui/icons.tsx'
import { type as typeScale, useTheme } from '../ui/tokens.ts'
import { businessNavigationAllowed } from './ui-state.ts'
import { useAppBack } from '../nav/AppBack.tsx'

export function BusinessBrowser({ url, title, active = true, onBack }: { url: string; title: string; active?: boolean; onBack: () => void }) {
  const { p } = useTheme()
  const [blocked, setBlocked] = useState<{ label: string; external: string | null } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const web = useRef<WebView<object>>(null)
  const canGoBack = useRef(false)
  const [loading, setLoading] = useState(true)
  const source = useMemo(() => ({ uri: url }), [url])
  const back = () => {
    if (blocked !== null) setBlocked(null)
    else if (canGoBack.current && web.current) { setFailed(null); web.current.goBack() }
    else onBack()
    return true
  }
  useAppBack(30, active, back)
  return (
    <View style={{ flex: 1, backgroundColor: p.main }}>
      <View style={[styles.head, { borderBottomColor: p.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="返回上一页" onPress={back} style={styles.back}>
          <ChevronLeftIcon size={20} color={p.ink2} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[typeScale.rowName, { color: p.ink }]} numberOfLines={1}>{title}</Text>
          <Text style={[typeScale.caption, { color: p.ink3 }]} numberOfLines={1}>{new URL(url).host}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="刷新网站" onPress={() => { setFailed(null); web.current?.reload() }} style={styles.back}><Text style={{ fontSize: 22, color: p.ink2 }}>↻</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="关闭网站" onPress={onBack} style={styles.back}><Text style={{ fontSize: 22, color: p.ink2 }}>×</Text></Pressable>
      </View>
      <View style={{ flex: 1 }}>
        <WebView<object>
          ref={web}
          source={source}
          style={{ flex: 1, backgroundColor: p.main }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={request => {
            if (businessNavigationAllowed(url, request.url)) { setBlocked(null); return true }
            if (request.url !== 'about:blank') setBlocked(safeUrlLabel(request.url))
            return false
          }}
          onNavigationStateChange={state => { canGoBack.current = state.canGoBack }}
          onLoadProgress={event => { canGoBack.current = event.nativeEvent.canGoBack }}
          onLoadStart={() => { setFailed(null); setLoading(true) }}
          onLoadEnd={() => setLoading(false)}
          onError={() => { setLoading(false); setFailed('页面加载失败，请检查网络后重试。登录状态和站点缓存会保留。') }}
          onHttpError={event => { if (event.nativeEvent.url === url) setFailed(`页面返回 HTTP ${event.nativeEvent.statusCode}，请稍后重试。`) }}
          setSupportMultipleWindows={false}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled
          cacheMode="LOAD_DEFAULT"
          incognito={false}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled={false}
          allowsBackForwardNavigationGestures
        />
        {loading && !failed ? <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 12 }}><ActivityIndicator color={p.accent} /></View> : null}
        {failed !== null ? (
          <View style={[styles.overlay, { backgroundColor: p.main }]}>
            <Text style={[typeScale.small, { color: p.danger, textAlign: 'center' }]}>{failed}</Text>
            <TextButton label="重试" onPress={() => { setFailed(null); web.current?.reload() }} />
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
