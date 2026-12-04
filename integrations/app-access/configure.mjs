import { AccessStore } from './store.mjs'

// 凭据只经 stdin 传递；配置期间需停止服务，避免与内存状态并发写入。
try {
  let raw = ''
  for await (const part of process.stdin) {
    raw += part
    if (raw.length > 32_768) throw new Error()
  }
  const input = JSON.parse(raw)
  const store = new AccessStore(process.env.WORKBENCH_ACCESS_DATA || '/access')
  if (input.password !== undefined) await store.setPassword(input.password)
  for (const host of input.hosts ?? []) store.registerHost(host)
  console.log(JSON.stringify({ configured: !!store.data.password, devices: store.devices('phone') }))
} catch { console.error('App access configuration failed; no credentials were logged.'); process.exitCode = 1 }
