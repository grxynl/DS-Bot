import { useEffect } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { useTheme } from '../ui/tokens.ts'

export function BusinessBrowser({ url, title, onBack }: { url: string; title: string; active?: boolean; onBack: () => void }) {
  const { p } = useTheme()
  useEffect(() => { void Linking.openURL(url).catch(() => {}) }, [url])
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.main, padding: 24, gap: 12 }}>
      <Text style={{ color: p.ink, fontSize: 17, fontWeight: '600' }}>{title}</Text>
      <Text style={{ color: p.ink2, textAlign: 'center' }}>业务页面将在浏览器中打开。</Text>
      <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(url)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: p.accent, fontWeight: '600' }}>再次打开</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: p.ink2 }}>返回</Text>
      </Pressable>
    </View>
  )
}
