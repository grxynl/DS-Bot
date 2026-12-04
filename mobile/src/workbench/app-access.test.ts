import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { after, before, test } from 'node:test'
import { deviceIdFor, generateKeyPair } from '../../../link/src/index.ts'

const storage = new Map<string, string>()
let hooks: ReturnType<typeof registerHooks>
let api: typeof import('./app-access.ts')
let computers: typeof import('../store.ts')
const originalFetch = globalThis.fetch
const pair = generateKeyPair()
const identity = { ...pair, deviceId: deviceIdFor(pair.publicKey), accessToken: 'relay-test-token' }
const host = (name: string) => { const key = generateKeyPair(); return { hostDeviceId: deviceIdFor(key.publicKey), hostKey: key.publicKey, server: 'wss://relay.example/v1/link', name } }
before(async () => {
  ;(globalThis as any).__appAccessStorage = storage
  hooks = registerHooks({
    resolve(specifier, context, next) { return ['../storage', './storage'].includes(specifier) ? { url: 'mock:app-access-storage', shortCircuit: true } : next(specifier, context) },
    load(url, context, next) {
      return url === 'mock:app-access-storage' ? { format: 'module', shortCircuit: true, source: `
        export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1
        export async function getItemAsync(k) { return globalThis.__appAccessStorage.get(k) ?? null }
        export async function setItemAsync(k,v) { globalThis.__appAccessStorage.set(k,v) }
        export async function deleteItemAsync(k) { globalThis.__appAccessStorage.delete(k) }
      ` } : next(url, context)
    },
  })
  api = await import('./app-access.ts')
  computers = await import('../store.ts')
})
after(() => { hooks?.deregister(); globalThis.fetch = originalFetch; delete (globalThis as any).__appAccessStorage })

test('one App login discovers both devices, preserves aliases/selection, and never saves password or connection code', async () => {
  storage.clear()
  const server = host('106 服务器'), local = host('Windows 本机'), manual = host('Manual')
  await computers.addComputer({ ...manual, code: 'manual-test' })
  const calls: string[] = []
  globalThis.fetch = (async (url, init) => {
    calls.push(String(url))
    assert.equal(init?.redirect, 'error')
    return Response.json({ token: 'test-session', expiresAt: Date.now() + 60000, devices: [server, local] })
  }) as typeof fetch
  await api.loginApp('test-only-password', identity, 'phone', 'Test phone')
  assert.equal((await computers.listComputers()).computers.length, 3)
  await computers.setActiveComputer(local.hostDeviceId)
  await computers.renameComputer(local.hostDeviceId, '我的电脑')
  await api.syncAppDevices(identity)
  assert.equal((await computers.loadComputer())?.hostDeviceId, local.hostDeviceId)
  assert.equal((await computers.loadComputer())?.alias, '我的电脑')
  assert.equal([...storage.values()].join('').includes('test-only-password'), false)
  assert.equal([...storage.values()].join('').includes('manual-test'), false)
  assert.ok(calls.every(url => url.startsWith('https://api.grxynl.com/aiapp/access/')))
  await api.logoutApp(identity)
  assert.deepEqual((await computers.listComputers()).computers.map(item => item.hostDeviceId), [manual.hostDeviceId])
  assert.equal(await api.readAppSession(), null)
})

test('directory validation and credential binding fail closed without overwriting saved devices', async () => {
  storage.clear()
  const server = host('106 服务器')
  globalThis.fetch = (async () => Response.json({ token: 'session', expiresAt: Date.now() + 60000, devices: [server] })) as typeof fetch
  await api.loginApp('test-only-password', identity, 'phone', 'Phone')
  const saved = await computers.loadComputer()
  globalThis.fetch = (async () => Response.json({ devices: [{ ...server, server: 'http://evil.example' }] })) as typeof fetch
  await assert.rejects(api.syncAppDevices(identity), /设备目录/)
  assert.deepEqual(await computers.loadComputer(), saved)
  globalThis.fetch = (async () => Response.json({ offer: { ...server, device: 'browser', code: 'x'.repeat(43) } })) as typeof fetch
  await assert.rejects(api.appConnectionOffer(saved!, identity), /不匹配/)
  globalThis.fetch = (async () => Response.json({ error: 'expired' }, { status: 401 })) as typeof fetch
  await assert.rejects(api.syncAppDevices(identity), { code: 'APP_LOGIN_REQUIRED' })
  assert.equal(await api.readAppSession(), null)
})

test('a directory response arriving after logout cannot restore managed devices', async () => {
  storage.clear()
  const server = host('106 服务器')
  globalThis.fetch = (async () => Response.json({ token: 'session-race', expiresAt: Date.now() + 60000, devices: [server] })) as typeof fetch
  await api.loginApp('test-only-password', identity, 'phone', 'Phone')
  let release: (response: Response) => void = () => {}
  let started: () => void = () => {}
  const pending = new Promise<void>(resolve => { started = resolve })
  globalThis.fetch = (async url => {
    if (String(url).endsWith('/devices')) return new Promise<Response>(resolve => { release = resolve; started() })
    return Response.json({ ok: true })
  }) as typeof fetch
  const syncing = api.syncAppDevices(identity)
  await pending
  await api.logoutApp(identity)
  release(Response.json({ devices: [server] }))
  await assert.rejects(syncing, { code: 'APP_LOGIN_REQUIRED' })
  assert.equal((await computers.listComputers()).computers.length, 0)
})
