/** 名称可改，设备身份始终由配对公钥确定；短编号用于区分同名设备。 */
export function deviceLabel(computer: { name?: string; alias?: string; hostDeviceId: string } | null | undefined): string {
  if (!computer) return '未连接设备'
  return `${computer.alias?.trim() || computer.name?.trim() || '设备'} · ${computer.hostDeviceId.slice(0, 8)}`
}
