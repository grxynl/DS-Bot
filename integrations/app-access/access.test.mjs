import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { connectionKey, deviceIdFor, generateKeyPair, randomToken } from '../../link/src/index.ts'

const PASSWORD = 'test-only-password'
const CLIENT = () => { const key = generateKeyPair(); return { deviceId: deviceIdFor(key.publicKey), identityKey: key.publicKey, name: 'Test phone', kind: 'phone' } }
async function setup(t, options = {}) {
  const { AccessStore } = await import('./store.mjs')
  const { startAccessServer } = await import('./server.mjs')
  const folder = await mkdtemp(join(tmpdir(), 'awb-access-'))
  const store = new AccessStore(folder)
  await store.setPassword(PASSWORD)
  const host = generateKeyPair()
  const offer = { server: 'wss://relay.example/v1/link', hostDeviceId: deviceIdFor(host.publicKey), hostKey: host.publicKey, name: '106 server', code: randomToken() }
  const browser = { ...offer, device: 'browser', code: randomToken() }
  store.registerHost({ label: '106 服务器', phoneKey: connectionKey(offer), browserKey: connectionKey(browser) })
  const server = await startAccessServer({ store, port: 0, origin: 'https://api.example', ...options })
  t.after(async () => { await server.close(); await rm(folder, { recursive: true, force: true }) })
  const post = async (path, body = {}, token, headers = {}) => {
    const response = await fetch(server.url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) })
    return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() }
  }
  return { store, post, folder, offer, browser, server }
}

test('two App logins receive a common directory and identity-bound credentials; logout affects only one', async t => {
  const { post, offer, browser } = await setup(t)
  const a = CLIENT(), b = CLIENT()
  const one = await post('/login', { password: PASSWORD, ...a })
  const two = await post('/login', { password: PASSWORD, ...b })
  assert.equal(one.status, 200)
  assert.equal(one.cache, 'no-store')
  assert.notEqual(one.body.token, two.body.token)
  assert.equal(one.body.devices[0].name, '106 服务器')
  assert.equal(JSON.stringify(one.body).includes(offer.code), false)
  const got = await post('/connect', { ...a, hostDeviceId: offer.hostDeviceId }, one.body.token)
  assert.equal(got.body.offer.code, offer.code)
  assert.equal((await post('/connect', { ...b, hostDeviceId: offer.hostDeviceId }, one.body.token)).status, 403)
  const web = { ...CLIENT(), kind: 'browser' }
  const webLogin = await post('/login', { password: PASSWORD, ...web }, undefined, { origin: 'https://api.example' })
  const webOffer = await post('/connect', { ...web, kind: 'phone', hostDeviceId: offer.hostDeviceId }, webLogin.body.token)
  assert.equal(webOffer.body.offer.device, 'browser')
  assert.equal(webOffer.body.offer.code, browser.code)
  assert.equal((await post('/logout', a, one.body.token)).status, 200)
  assert.equal((await post('/devices', a, one.body.token)).status, 401)
  assert.equal((await post('/devices', b, two.body.token)).status, 200)
})

test('passwords, session tokens and host credentials are not stored in plaintext; restart keeps sessions', async t => {
  const { post, folder, offer } = await setup(t)
  const client = CLIENT()
  const login = await post('/login', { password: PASSWORD, ...client })
  const stored = await readFile(join(folder, 'access.json'), 'utf8')
  for (const secret of [PASSWORD, offer.code, login.body.token]) assert.equal(stored.includes(secret), false)
  const { AccessStore } = await import('./store.mjs')
  const reopened = new AccessStore(folder)
  assert.equal(reopened.authenticate(login.body.token, client).deviceId, client.deviceId)
  await reopened.setPassword('replacement-test-password')
  assert.throws(() => reopened.authenticate(login.body.token, client), { status: 401 })
})

test('invalid login, origin and unknown hosts fail closed; repeated bad passwords are throttled', async t => {
  const { post, offer } = await setup(t)
  const client = CLIENT()
  assert.equal((await post('/devices', client)).status, 401)
  assert.equal((await post('/login', { password: PASSWORD, ...client }, undefined, { origin: 'https://evil.example' })).status, 403)
  const browserAttempt = await post('/login', { password: PASSWORD, ...client }, undefined, { origin: 'https://api.example' })
  assert.equal(browserAttempt.status, 403)
  const login = await post('/login', { password: PASSWORD, ...client })
  assert.equal((await post('/connect', { ...client, hostDeviceId: 'unknown' }, login.body.token)).status, 404)
  for (let i = 0; i < 5; i++) assert.equal((await post('/login', { password: 'incorrect', ...client })).status, 401)
  assert.equal((await post('/login', { password: PASSWORD, ...CLIENT() })).status, 429)
  assert.equal((await post('/connect', { ...client, hostDeviceId: offer.hostDeviceId }, login.body.token)).status, 200)
})

test('concurrent password work is bounded and expired sessions fail closed', async t => {
  const { post, store } = await setup(t, { maxLoginConcurrency: 1 })
  const results = await Promise.all(Array.from({ length: 4 }, () => post('/login', { password: PASSWORD, ...CLIENT() })))
  assert.equal(results.filter(item => item.status === 200).length, 1)
  assert.equal(results.filter(item => item.status === 429).length, 3)
  const client = CLIENT()
  const login = await post('/login', { password: PASSWORD, ...client })
  store.now = () => Date.now() + 91 * 86400_000
  assert.equal((await post('/devices', client, login.body.token)).status, 401)
})

test('invalid requests and mismatched host credentials cannot change the directory', async t => {
  const { store, server, browser, post } = await setup(t)
  assert.throws(() => store.registerHost({ phoneKey: connectionKey(browser), browserKey: connectionKey(browser) }))
  assert.equal(store.devices('phone').length, 1)
  assert.equal((await post('/login', { password: PASSWORD, ...CLIENT(), deviceId: 'wrong-id' })).status, 400)
  const invalid = await fetch(server.url + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
  assert.equal(invalid.status, 400)
  const oversize = await fetch(server.url + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ field: 'x'.repeat(9000) }) })
  assert.equal(oversize.status, 413)
  const form = await fetch(server.url + '/login', { method: 'POST', body: 'password=anything' })
  assert.equal(form.status, 415)
})
