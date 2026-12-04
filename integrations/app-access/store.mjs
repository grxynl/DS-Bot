import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { deviceIdFor, parseConnectionKey } from '../../ds-bot/link.js'

const derive = promisify(scrypt)
const digest = text => createHash('sha256').update(text).digest('hex')
const SESSION_MS = 90 * 86400_000
export const fail = (status, message) => Object.assign(new Error(message), { status })

function checkedClient(client) {
  try {
    if (!client || !/^[A-Za-z0-9_-]{43}$/.test(client.identityKey) || deviceIdFor(client.identityKey) !== client.deviceId
      || !['phone', 'browser'].includes(client.kind)) throw new Error()
    return { deviceId: client.deviceId, identityKey: client.identityKey, kind: client.kind, name: String(client.name ?? '').slice(0, 64) }
  } catch { throw fail(400, '客户端身份无效，请重新打开 App') }
}

/** 单进程私有存储；主机登记和密码轮换在停服后通过 stdin 配置。 */
export class AccessStore {
  constructor(folder, { now = Date.now } = {}) {
    this.now = now
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    this.path = join(folder, 'access.json')
    const keyPath = join(folder, 'seal.key')
    try { this.key = readFileSync(keyPath) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      this.key = randomBytes(32)
      writeFileSync(keyPath, this.key, { flag: 'wx', mode: 0o600 })
    }
    if (this.key.length !== 32) throw new Error('Invalid seal key')
    try { this.data = JSON.parse(readFileSync(this.path, 'utf8')) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      this.data = { version: 1, hosts: [], sessions: {} }
    }
    if (this.data.version !== 1 || !Array.isArray(this.data.hosts) || !this.data.sessions) throw new Error('Invalid access store')
  }

  save() {
    writeFileSync(this.path + '.pending', JSON.stringify(this.data), { mode: 0o600 })
    renameSync(this.path + '.pending', this.path)
  }

  async setPassword(password) {
    if (typeof password !== 'string' || password.length < 8 || password.length > 256) throw fail(400, 'App 密钥需要 8–256 个字符')
    const salt = randomBytes(16).toString('hex')
    const hash = (await derive(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex')
    this.data.password = { salt, hash }
    this.data.sessions = {}
    this.save()
  }

  seal(value, hostId) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    cipher.setAAD(Buffer.from(hostId))
    const content = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
    return [iv, cipher.getAuthTag(), content].map(part => part.toString('base64')).join('.')
  }

  open(value, hostId) {
    const [iv, tag, content] = value.split('.').map(part => Buffer.from(part, 'base64'))
    const cipher = createDecipheriv('aes-256-gcm', this.key, iv)
    cipher.setAAD(Buffer.from(hostId)); cipher.setAuthTag(tag)
    return JSON.parse(Buffer.concat([cipher.update(content), cipher.final()]).toString('utf8'))
  }

  registerHost({ label, phoneKey, browserKey }) {
    const phone = parseConnectionKey(phoneKey), browser = parseConnectionKey(browserKey)
    if (phone.device || browser.device !== 'browser' || phone.hostDeviceId !== browser.hostDeviceId
      || phone.hostKey !== browser.hostKey || phone.server !== browser.server) throw fail(400, '主机的两类接入信息不匹配')
    const host = { hostDeviceId: phone.hostDeviceId, hostKey: phone.hostKey, server: phone.server,
      name: String(label || phone.name).trim().slice(0, 64), sealed: this.seal({ phone, browser }, phone.hostDeviceId) }
    const index = this.data.hosts.findIndex(item => item.hostDeviceId === host.hostDeviceId)
    if (index < 0) this.data.hosts.push(host)
    else this.data.hosts[index] = host
    this.save()
    return host.hostDeviceId
  }

  devices(kind) {
    return this.data.hosts.map(({ sealed: _, ...host }) => ({ ...host, ...(kind === 'browser' ? { device: 'browser' } : {}) }))
  }

  async login(password, input) {
    const client = checkedClient(input)
    const configured = this.data.password
    if (!configured) throw fail(503, 'App 登录尚未配置')
    if (typeof password !== 'string' || password.length > 256) throw fail(401, 'App 密钥不正确')
    const hash = await derive(password, configured.salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
    if (configured !== this.data.password || !timingSafeEqual(hash, Buffer.from(configured.hash, 'hex'))) throw fail(401, 'App 密钥不正确')
    const token = randomBytes(32).toString('base64url'), expiresAt = this.now() + SESSION_MS
    // 同一安装重新登录替换自己的会话，其他安装保持独立。
    for (const [key, session] of Object.entries(this.data.sessions)) {
      if (session.expiresAt <= this.now() || session.deviceId === client.deviceId) delete this.data.sessions[key]
    }
    if (Object.keys(this.data.sessions).length >= 200) throw fail(429, '登录设备数量已达上限')
    this.data.sessions[digest(token)] = { ...client, expiresAt }
    this.save()
    return { token, expiresAt, devices: this.devices(client.kind) }
  }

  authenticate(token, client) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw fail(401, '请使用 App 密钥登录')
    const session = this.data.sessions[digest(token)]
    if (!session || session.expiresAt <= this.now()) throw fail(401, 'App 登录已过期，请重新登录')
    if (session.deviceId !== client?.deviceId || session.identityKey !== client?.identityKey) throw fail(403, '登录与当前设备不匹配')
    return session
  }

  connect(session, hostId) {
    const host = this.data.hosts.find(item => item.hostDeviceId === hostId)
    if (!host) throw fail(404, '该电脑已不在设备目录中，请刷新设备')
    return { offer: this.open(host.sealed, host.hostDeviceId)[session.kind] }
  }

  logout(token) { delete this.data.sessions[digest(token)]; this.save() }
}
