import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceIdFor, generateKeyPair, randomToken } from '../src/keys.ts'
import { DeviceRegistry } from '../src/pairing.ts'
import * as keys from '../src/index.ts'

test('a reusable connection key carries the pinned host and preserves phone/browser scope', () => {
  assert.equal(typeof keys.connectionKey, 'function')
  const host = generateKeyPair()
  const offer = { server: 'wss://api.example/aiapp/v1/link', hostDeviceId: deviceIdFor(host.publicKey), hostKey: host.publicKey, code: randomToken(), name: '106 助手' }
  for (const source of [offer, { ...offer, device: 'browser' as const }]) {
    const encoded = keys.connectionKey(source)
    assert.match(encoded, /^awb1\.[A-Za-z0-9_-]+$/)
    assert.deepEqual(keys.parseConnectionKey(`  ${encoded}\n`), source)
  }
  assert.throws(() => keys.connectionKey({ ...offer, server: 'ws://public.example/v1/link' }))
  assert.throws(() => keys.connectionKey({ ...offer, server: 'wss://name:password@example.com/v1/link' }))
  assert.throws(() => keys.connectionKey({ ...offer, hostDeviceId: 'd-another-computer' }))
  assert.throws(() => keys.parseConnectionKey('awb1.invalid'))
  assert.throws(() => keys.parseConnectionKey('awb1.' + 'a'.repeat(8192)))
})

test('reusable enrollment keeps independent devices and QR offers, persists and supports rotation', () => {
  assert.equal(typeof keys.connectionCodeHash, 'function')
  const phoneCode = randomToken()
  const browserCode = randomToken()
  const registry = new DeviceRegistry()
  registry.setConnectionKeys({ phoneHash: keys.connectionCodeHash(phoneCode), browserHash: keys.connectionCodeHash(browserCode) })
  const once = registry.openPairing()
  for (const [id, code, kind] of [['phone-a', phoneCode, 'phone'], ['phone-b', phoneCode, 'phone'], ['web-a', browserCode, 'browser']]) {
    assert.equal(registry.admits(id, id), true)
    assert.equal(registry.authorize(id, id, { pairingCode: code, name: id }), true)
    assert.equal(registry.list().find(entry => entry.deviceId === id)?.kind, kind)
  }
  assert.equal(registry.pairingOpen(), true)
  assert.equal(registry.authorize('qr-phone', 'qr-phone', { pairingCode: once.code }), true)
  assert.equal(registry.pairingOpen(), false)
  registry.revoke('phone-a')
  assert.equal(registry.authorize('phone-a', 'phone-a', { pairingCode: phoneCode }), false)
  assert.equal(registry.authorize('phone-b', 'phone-b', {}), true)
  const persisted = registry.connectionKeyState()
  assert.equal(JSON.stringify(persisted).includes(phoneCode), false)
  const restored = new DeviceRegistry(registry.list(), undefined, Date.now, persisted)
  assert.equal(restored.authorize('phone-a', 'phone-a', { pairingCode: phoneCode }), false)
  assert.equal(restored.authorize('reinstalled-phone', 'fresh-key', { pairingCode: phoneCode }), true)
  assert.equal(restored.list().length, 4)
  const replacement = randomToken()
  restored.setConnectionKeys({ phoneHash: keys.connectionCodeHash(replacement), browserHash: keys.connectionCodeHash(randomToken()) })
  assert.equal(restored.authorize('another-phone', 'key', { pairingCode: phoneCode }), false)
  assert.equal(restored.authorize('another-browser', 'key', { pairingCode: browserCode }), false)
  assert.equal(restored.authorize('another-phone', 'key', { pairingCode: replacement }), true)
  assert.equal(restored.authorize('phone-b', 'phone-b', {}), true)
  restored.setConnectionKeys(undefined)
  assert.equal(restored.admits('unknown', 'key'), false)
  assert.equal(restored.authorize('unknown', 'key', { pairingCode: replacement }), false)
  assert.equal(restored.authorize('phone-b', 'phone-b', {}), true)
})

test('incorrect connection keys are throttled without disconnecting trusted devices', () => {
  assert.equal(typeof keys.connectionCodeHash, 'function')
  let now = 0
  const code = randomToken()
  const registry = new DeviceRegistry([], undefined, () => now)
  registry.setConnectionKeys({ phoneHash: keys.connectionCodeHash(code), browserHash: keys.connectionCodeHash(randomToken()) })
  registry.authorize('trusted', 'key', { pairingCode: code })
  for (let i = 0; i < 30; i += 1) assert.equal(registry.authorize(`bad-${i}`, 'key', { pairingCode: 'wrong' }), false)
  assert.equal(registry.admits('new', 'key'), false)
  assert.equal(registry.authorize('new', 'key', { pairingCode: code }), false)
  assert.equal(registry.authorize('trusted', 'key', {}), true)
  now = 60_001
  assert.equal(registry.admits('new', 'key'), true)
  assert.equal(registry.authorize('new', 'key', { pairingCode: code }), true)
})
