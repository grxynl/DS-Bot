import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { AccessStore, fail } from './store.mjs'

async function bodyOf(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw fail(415, '需要 JSON 请求')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 8192) throw fail(413, '请求过大')
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch { throw fail(400, '请求格式无效') }
}

/** 只接受固定目录中的主机，绝不代理客户端提交的地址。 */
export async function startAccessServer({ store, port = 18886, origin = 'https://api.grxynl.com', trustProxy = false, maxLoginConcurrency = 2 }) {
  const attempts = new Map()
  let pending = 0
  const server = createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store')
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('x-content-type-options', 'nosniff')
    const send = (status, value) => { res.statusCode = status; res.end(JSON.stringify(value)) }
    try {
      if (req.method === 'GET' && req.url === '/healthz') { send(200, { ok: true, configured: !!store.data.password }); return }
      if (req.method !== 'POST') throw fail(405, '仅支持 POST')
      if (!['/login', '/devices', '/connect', '/logout'].includes(req.url)) throw fail(404, '接口不存在')
      if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') throw fail(403, '不允许此网页来源')
      const input = await bodyOf(req)
      if (req.url === '/login') {
        if (req.headers.origin && input.kind !== 'browser') throw fail(403, '网页只能使用浏览器身份')
        const address = trustProxy ? String(req.headers['x-real-ip'] || req.socket.remoteAddress) : req.socket.remoteAddress
        const now = Date.now()
        for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key)
        const entry = attempts.get(address) ?? { failures: 0, inflight: 0, until: now + 15 * 60_000 }
        if (entry.failures + entry.inflight >= 5 || pending >= maxLoginConcurrency || attempts.size >= 4096 && !attempts.has(address)) {
          res.setHeader('retry-after', '900'); throw fail(429, '登录尝试过于频繁，请稍后再试')
        }
        entry.inflight++; pending++; attempts.set(address, entry)
        try {
          const result = await store.login(input.password, input)
          entry.failures = 0
          send(200, result)
        } catch (error) { if (error.status === 401) entry.failures++; throw error }
        finally { entry.inflight--; pending-- }
        return
      }
      const token = req.headers.authorization?.replace(/^Bearer /, '')
      const session = store.authenticate(token, input)
      if (req.headers.origin && session.kind !== 'browser') throw fail(403, '网页只能使用浏览器身份')
      if (req.url === '/connect') send(200, store.connect(session, input.hostDeviceId))
      else if (req.url === '/devices') send(200, { devices: store.devices(session.kind) })
      else { store.logout(token); send(200, { ok: true }) }
    } catch (error) {
      if (!res.headersSent) send(error.status ?? 500, { error: error.status ? error.message : 'App 服务暂时不可用' })
      else res.end()
    }
  })
  server.requestTimeout = 15_000
  server.headersTimeout = 10_000
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => { server.close(resolve); server.closeIdleConnections() }) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const running = await startAccessServer({ store: new AccessStore(process.env.WORKBENCH_ACCESS_DATA || '/access'), trustProxy: true })
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { void running.close().then(() => process.exit(0)) })
}
