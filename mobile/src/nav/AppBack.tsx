import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { Alert, BackHandler, Platform } from 'react-native'
import { createBackActions } from './app-back.ts'

const BackActions = createContext<ReturnType<typeof createBackActions> | null>(null)

/** 单一 Android 监听器统一分派网页、项目、侧栏和导航栈的返回动作。 */
export function AppBackProvider({ onBack, children }: { onBack: () => boolean; children: ReactNode }) {
  const actions = useRef(createBackActions()).current
  const fallback = useRef(onBack)
  fallback.current = onBack
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => actions.handle() || fallback.current())
    return () => subscription.remove()
  }, [actions])
  return <BackActions.Provider value={actions}>{children}</BackActions.Provider>
}

export function useAppBack(priority: number, enabled: boolean, onBack: () => boolean) {
  const actions = useContext(BackActions)
  const current = useRef({ enabled, onBack })
  current.current = { enabled, onBack }
  useEffect(() => actions?.register(priority, () => current.current.enabled && current.current.onBack()), [actions, priority])
}

/** 连续返回不会堆叠多个退出框；取消和系统关闭均保留当前页面。 */
export function useConfirmExit() {
  const showing = useRef(false)
  return () => {
    if (Platform.OS !== 'android' || showing.current) return
    showing.current = true
    const dismiss = () => { showing.current = false }
    Alert.alert('返回桌面？', '服务器上的任务会继续运行。', [
      { text: '继续使用', style: 'cancel', onPress: dismiss },
      { text: '返回桌面', onPress: () => { dismiss(); BackHandler.exitApp() } },
    ], { cancelable: true, onDismiss: dismiss })
  }
}
