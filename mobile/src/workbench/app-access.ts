import * as SecureStore from '../storage'
import { connectionKey, parseConnectionKey, type PairingOffer } from '../../../link/src/index.ts'
import { mergeAppComputers, type PhoneIdentity, type SavedComputer } from '../store.ts'

const BASE = 'https://api.grxynl.com/aiapp/access'
const SESSION_KEY = 'workbench.app-session'
const LOCAL = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
type Kind = 'phone' | 'browser'
interface AppSession { token: string; expiresAt: number; deviceId: string; kind: Kind }
const required = () => Object.assign(new Error('请使用 App 密钥登录后同步设备'), { code: 'APP_LOGIN_REQUIRED' })
// 网络响应可乱序；会话与目录的落盘按顺序执行，退出后旧响应不能恢复设备。
let changes: Promise<unknown> = Promise.resolve()
function commit<T>(action: () => Promise<T>): Promise<T> {
  const result = changes.then(action, action)
  changes = result.catch(() => {})
  return result
}

export async function readAppSession(): Promise<AppSession | null> {
  const text = await SecureStore.getItemAsync(SESSION_KEY, LOCAL)
  try {
    const value = JSON.parse(text ?? 'null') as AppSession | null
    if (value && typeof value.token === 'string' && typeof value.deviceId === 'string' && value.expiresAt > Date.now() && ['phone', 'browser'].includes(value.kind)) return value
  } catch { /* 损坏或过期的会话重新登录即可，不影响手动连接。 */ }
  return null
}

async function request(path: string, body: unknown, token?: string): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const response = await fetch(`${BASE}/${path}`, { method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: controller.signal })
    const result = await response.json()
    if (response.status === 401 && token) {
      // 旧请求结束时不能清掉刚刚重新登录的新会话。
      if ((await readAppSession())?.token === token) await SecureStore.deleteItemAsync(SESSION_KEY, LOCAL)
      throw required()
    }
    if (!response.ok) throw new Error(result.error || 'App 服务暂时不可用')
    return result
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError' || error instanceof TypeError) throw new Error('App 服务连接失败，请检查网络后重试')
    throw error
  } finally { clearTimeout(timer) }
}

function directory(value: unknown, kind: Kind): SavedComputer[] {
  try {
    if (!Array.isArray(value) || value.length > 100) throw new Error()
    const ids = new Set()
    return value.map(item => {
      const { code: _, ...host } = parseConnectionKey(connectionKey({ ...item, code: 'x'.repeat(43) }))
      if (!host.server.startsWith('wss://') || (host.device === 'browser') !== (kind === 'browser') || ids.has(host.hostDeviceId)) throw new Error()
      ids.add(host.hostDeviceId)
      return { ...host, managed: true }
    })
  } catch { throw new Error('设备目录无效，请稍后重新同步') }
}

export async function loginApp(password: string, identity: PhoneIdentity, kind: Kind, name: string): Promise<SavedComputer[]> {
  const answer = await request('login', { password, deviceId: identity.deviceId, identityKey: identity.publicKey, kind, name })
  const devices = directory(answer.devices, kind)
  if (typeof answer.token !== 'string' || !Number.isFinite(answer.expiresAt) || answer.expiresAt <= Date.now()) throw new Error('登录响应无效')
  await commit(async () => {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify({ token: answer.token, expiresAt: answer.expiresAt, deviceId: identity.deviceId, kind }), LOCAL)
    await mergeAppComputers(devices)
  })
  return devices
}

async function sessionFor(identity: PhoneIdentity): Promise<AppSession> {
  const session = await readAppSession()
  if (!session || session.deviceId !== identity.deviceId) throw required()
  return session
}

export async function syncAppDevices(identity: PhoneIdentity): Promise<SavedComputer[]> {
  const session = await sessionFor(identity)
  const answer = await request('devices', { deviceId: identity.deviceId, identityKey: identity.publicKey }, session.token)
  const devices = directory(answer.devices, session.kind)
  await commit(async () => {
    if ((await readAppSession())?.token !== session.token) throw required()
    await mergeAppComputers(devices)
  })
  return devices
}

export async function appConnectionOffer(computer: SavedComputer, identity: PhoneIdentity): Promise<PairingOffer> {
  const session = await sessionFor(identity)
  const answer = await request('connect', { deviceId: identity.deviceId, identityKey: identity.publicKey, hostDeviceId: computer.hostDeviceId }, session.token)
  const offer = parseConnectionKey(connectionKey(answer.offer))
  if ((await readAppSession())?.token !== session.token) throw required()
  if (offer.hostDeviceId !== computer.hostDeviceId || offer.hostKey !== computer.hostKey || offer.server !== computer.server
    || (offer.device === 'browser') !== (session.kind === 'browser')) throw new Error('电脑连接信息与设备目录不匹配，请刷新设备')
  return offer
}

/** 退出仅清理当前安装；主机侧已配对身份仍可由设备管理单独撤销。 */
export async function logoutApp(identity: PhoneIdentity): Promise<void> {
  const session = await readAppSession()
  await commit(async () => {
    await SecureStore.deleteItemAsync(SESSION_KEY, LOCAL)
    await mergeAppComputers([])
  })
  if (session) await request('logout', { deviceId: identity.deviceId, identityKey: identity.publicKey }, session.token)
}
