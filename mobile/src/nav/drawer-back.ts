/** 打开的侧栏先关闭；未打开时交回页面返回流程。 */
export function handleDrawerBack({ isOpen, close }: { isOpen: boolean; close: () => void }): boolean {
  if (!isOpen) return false
  close()
  return true
}
