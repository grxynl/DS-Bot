/** 按可见层级处理返回，不依赖 React effect 的注册顺序。 */
export function createBackActions() {
  const entries = new Map<symbol, { priority: number; run: () => boolean }>()
  return {
    register(priority: number, run: () => boolean) {
      const key = Symbol()
      entries.set(key, { priority, run })
      return () => { entries.delete(key) }
    },
    handle(): boolean {
      for (const entry of [...entries.values()].sort((a, b) => b.priority - a.priority)) {
        if (entry.run()) return true
      }
      return false
    },
  }
}

/** 原生栈先退一层，其他标签回首页；只有首页会请求退出确认。 */
export function handleShellBack(input: {
  tab: string; homeTab: string; canGoBack: boolean
  goBack: () => void; goHome: () => void; confirmExit: () => void
}): true {
  if (input.canGoBack) input.goBack()
  else if (input.tab !== input.homeTab) input.goHome()
  else input.confirmExit()
  return true
}
