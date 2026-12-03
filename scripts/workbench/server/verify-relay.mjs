/** 用临时设备验证真实WSS上的配对、加密RPC与未配对拒绝；不读取生产团队密钥。 */
import assert from 'node:assert/strict'
import WebSocket from '../../../link/node_modules/ws/wrapper.mjs'
import {
  DeviceRegistry, HostLink, RelayTransport, RpcClient, SecureTransport,
  deviceIdFor, generateKeyPair, randomToken,
} from '../../../link/src/index.ts'

const url = process.argv[2] ?? 'wss://api.grxynl.com/aiapp/v1/link'
const resolvedAddress = process.env.WORKBENCH_VERIFY_IP
const endpoint = new URL(url)
const origin = `${endpoint.protocol === 'wss:' ? 'https:' : 'http:'}//${endpoint.host}`
// Android 的 WebSocket 会携带 Origin；省略它会漏掉反向代理的 Host 转发错误。
const socket = (address, source = origin) => new WebSocket(address, {
  origin: source,
  handshakeTimeout: 10000,
  ...(resolvedAddress ? {
    lookup: (_hostname, options, done) => options.all
      ? done(null, [{ address: resolvedAddress, family: 4 }])
      : done(null, resolvedAddress, 4),
  } : {}),
})
const identity = () => {
  const keys = generateKeyPair()
  return { ...keys, deviceId: deviceIdFor(keys.publicKey) }
}
const hostIdentity = identity()
const registry = new DeviceRegistry()
const host = new HostLink({
  url, identity: hostIdentity, accessToken: randomToken(), name: 'Relay verification',
  admits: (id, key) => registry.admits(id, key),
  authorize: (id, key, hello) => registry.authorize(id, key, hello),
  handle: async (method, params) => ({ method, params }),
  createSocket: address => socket(address),
})
const clients = []
const makeClient = code => {
  const self = identity()
  const relay = new RelayTransport(url, {
    deviceId: self.deviceId, identityKey: self.publicKey, accessToken: randomToken(),
    targetDeviceId: hostIdentity.deviceId, createSocket: address => socket(address),
  })
  const secure = new SecureTransport(relay, self,
    { deviceId: hostIdentity.deviceId, identityKey: hostIdentity.publicKey },
    { hello: code ? { pairingCode: code, name: 'Verification client' } : {} })
  const client = new RpcClient(secure, 15000)
  clients.push(client)
  return client
}
try {
  const forbiddenStatus = await new Promise((resolve, reject) => {
    const ws = socket(url, 'https://untrusted.invalid')
    ws.once('unexpected-response', (_request, response) => {
      resolve(response.statusCode)
      response.resume()
      ws.terminate()
    })
    ws.once('open', () => {
      reject(new Error('Relay accepted an untrusted Origin'))
      ws.close()
    })
    ws.on('error', reject)
  })
  assert.equal(forbiddenStatus, 403)
  host.start()
  await host.waitOnline(20000)
  const rejected = makeClient()
  await assert.rejects(rejected.connect(), { code: 'NOT_PAIRED' })
  await rejected.close()
  const { code } = registry.openPairing()
  const client = makeClient(code)
  await client.connect()
  assert.deepEqual(await client.rpc('echo', { proof: 'WORKBENCH_RELAY_READY' }), {
    method: 'echo', params: { proof: 'WORKBENCH_RELAY_READY' },
  })
  assert.equal(registry.pairingOpen(), false)
  console.log(JSON.stringify({ url, origin, encryptedRpc: 'passed', unpairedRejected: true,
    oneTimePairing: true, untrustedOriginRejected: true }))
} finally {
  await Promise.allSettled(clients.map(client => client.close()))
  for (const device of registry.list()) registry.revoke(device.deviceId)
  await host.stop()
}
