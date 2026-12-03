import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { after, before, test } from 'node:test'
import {
  DATACENTER_PROJECT_ID,
  STOCKPRO_PROJECT_ID,
  createProjectRecord,
  defaultProjects,
  normalizeProjectList,
  parseProjectsStorage,
  serializeProjects,
  validateBusinessUrl,
  validateProjectList,
  PROJECT_DESCRIPTION_MAX,
  PROJECT_CONTEXT_MAX,
  PROJECT_BINDING_ID_MAX,
  type ProjectRecord,
} from './projects.ts'

let hooks: ReturnType<typeof registerHooks> | undefined
let storeMod: typeof import('./store.ts')
const storage = new Map<string, string>()
const NOW = Date.UTC(2026, 11, 3, 1, 30)

before(async () => {
  hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '../storage') return { url: 'mock:workbench-storage', shortCircuit: true }
      return nextResolve(specifier, context)
    },
    load(url, context, nextLoad) {
      if (url === 'mock:workbench-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1
            export async function getItemAsync(key) {
              if (globalThis.__projectsStorageReadFailure === true) throw new Error('read failed')
              return globalThis.__projectsStorage.get(key) ?? null
            }
            export async function setItemAsync(key, value) {
              globalThis.__projectsStorage.set(key, value)
            }
            export async function deleteItemAsync(key) {
              globalThis.__projectsStorage.delete(key)
            }
          `,
        }
      }
      return nextLoad(url, context)
    },
  })
  ;(globalThis as any).__projectsStorage = storage
  storeMod = await import('./store.ts')
})

after(() => {
  hooks?.deregister()
  delete (globalThis as any).__projectsStorage
  delete (globalThis as any).__projectsStorageReadFailure
})

const project = (patch: Partial<ProjectRecord> = {}): ProjectRecord => ({
  id: 'custom',
  name: 'Custom',
  description: '',
  businessUrl: '',
  workspaceContext: '',
  relatedProjectIds: [],
  pinned: false,
  binding: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...patch,
})

test('defaults pin StockPro, link it to DataCenter, and seed no URL, binding or secret', () => {
  const projects = defaultProjects(NOW)
  const stock = projects.find(item => item.id === STOCKPRO_PROJECT_ID)!
  const data = projects.find(item => item.id === DATACENTER_PROJECT_ID)!
  assert.equal(stock.pinned, true)
  assert.deepEqual(stock.relatedProjectIds, [DATACENTER_PROJECT_ID])
  assert.equal(stock.businessUrl, '')
  assert.equal(stock.workspaceContext, '')
  assert.equal(stock.binding, null)
  assert.equal(data.pinned, false)
  assert.equal(data.businessUrl, '')
  assert.equal(data.binding, null)
})

test('business URLs allow HTTPS and explicit local/private HTTP development hosts', () => {
  const accepted = [
    'https://example.com',
    'https://example.com/path?x=1#hash',
    'http://localhost:3000',
    'http://app.localhost',
    'http://dev.local:5173',
    'http://127.0.0.1:8080/api',
    'http://10.0.0.5',
    'http://172.16.0.1',
    'http://172.31.255.254',
    'http://192.168.1.20',
    'http://169.254.1.1',
    'http://[::1]:8080',
  ]
  for (const value of accepted) assert.equal(validateBusinessUrl(value).ok, true, value)
  assert.deepEqual(validateBusinessUrl('https://example.com'), { ok: true, url: 'https://example.com/' })
  assert.deepEqual(validateBusinessUrl('  '), { ok: true, url: '' })
})

test('business URLs reject public HTTP, unsafe schemes and embedded credentials', () => {
  const rejected: [string, string][] = [
    ['http://example.com', 'insecure-http'],
    ['http://172.32.0.1', 'insecure-http'],
    ['http://0.0.0.0:8080', 'insecure-http'],
    ['ftp://example.com/file', 'unsupported-scheme'],
    ['javascript:alert(1)', 'unsupported-scheme'],
    ['file:///etc/passwd', 'unsupported-scheme'],
    ['https://user:{{PASSWORD_c1qf3x2v}}@example.com', 'embedded-credentials'],
    ['not a url', 'invalid'],
  ]
  for (const [value, reason] of rejected) assert.deepEqual(validateBusinessUrl(value), { ok: false, reason }, value)
})

test('corrupt JSON restores defaults, reports recovery, and leaves stored bytes untouched', async () => {
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, '{broken')
  storeMod.resetProjectsStoreForTest()

  const snapshot = await storeMod.loadProjects()
  assert.equal(snapshot.projects[0]?.id, STOCKPRO_PROJECT_ID)
  assert.equal(snapshot.recovery?.kind, 'corrupt')
  assert.equal(snapshot.recovery?.reason, 'invalid-json')
  assert.equal(storage.get(storeMod.PROJECTS_STORAGE_KEY), '{broken')
})

test('a corrupt record never resets valid neighbours and repairs what can be repaired', async () => {
  const valid = project({ id: 'alpha', name: 'Alpha', relatedProjectIds: ['beta'] })
  const repaired = project({
    id: 'beta',
    name: 'Beta',
    businessUrl: 'http://example.com',
    relatedProjectIds: ['missing'],
    pinned: 'yes' as unknown as boolean,
    binding: { hostId: '', kind: 'bot', targetId: 'bot-1' },
  })
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, JSON.stringify({
    version: 1,
    projects: [valid, { id: 'broken', name: '' }, repaired],
  }))
  storeMod.resetProjectsStoreForTest()

  const snapshot = await storeMod.loadProjects()
  assert.equal(snapshot.projects.length, 2)
  assert.deepEqual(snapshot.projects[0], valid)
  assert.equal(snapshot.projects[1].id, 'beta')
  assert.equal(snapshot.projects[1].businessUrl, '')
  assert.deepEqual(snapshot.projects[1].relatedProjectIds, [])
  assert.equal(snapshot.projects[1].pinned, false)
  assert.equal(snapshot.projects[1].binding, null)
  assert.deepEqual(snapshot.recovery, {
    kind: 'partial',
    droppedIds: ['broken'],
    repairedIds: ['beta'],
  })
})

test('an explicitly empty stored project list stays empty instead of reseeding defaults', async () => {
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, JSON.stringify({ version: 1, projects: [] }))
  storeMod.resetProjectsStoreForTest()

  const snapshot = await storeMod.loadProjects()
  assert.deepEqual(snapshot.projects, [])
  assert.equal(snapshot.recovery, null)
})

test('a storage read failure reports recovery and does not overwrite existing data', async () => {
  const raw = JSON.stringify({ version: 1, projects: [project({ id: 'alpha', name: 'Alpha' })] })
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, raw)
  ;(globalThis as any).__projectsStorageReadFailure = true
  storeMod.resetProjectsStoreForTest()

  const snapshot = await storeMod.loadProjects()
  assert.equal(snapshot.loaded, false)
  assert.deepEqual(snapshot.projects, [])
  assert.equal(snapshot.recovery?.kind, 'read-failed')
  assert.equal(storage.get(storeMod.PROJECTS_STORAGE_KEY), raw)
  delete (globalThis as any).__projectsStorageReadFailure
})

test('ordinary mutations stay blocked and storage untouched until a successful reread', async () => {
  const raw = JSON.stringify({
    version: 1,
    projects: [project({ id: 'alpha', name: 'Alpha' }), project({ id: 'beta', name: 'Beta' })],
  })
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, raw)
  ;(globalThis as any).__projectsStorageReadFailure = true
  storeMod.resetProjectsStoreForTest()

  const unreadable = await storeMod.loadProjects()
  assert.equal(unreadable.loaded, false)
  assert.deepEqual(unreadable.projects, [])
  assert.equal(unreadable.recovery?.kind, 'read-failed')
  const unavailable = (failure: NodeJS.ErrnoException) => failure.code === storeMod.PROJECTS_STORAGE_UNAVAILABLE
  await assert.rejects(storeMod.setProjectPinned('stockpro', true), unavailable)
  await assert.rejects(storeMod.saveProjects([]), unavailable)
  await assert.rejects(storeMod.upsertProject(project({ id: 'gamma', name: 'Gamma' })), unavailable)
  await assert.rejects(storeMod.removeProject('alpha'), unavailable)
  assert.equal(storage.get(storeMod.PROJECTS_STORAGE_KEY), raw)

  delete (globalThis as any).__projectsStorageReadFailure
  const recovered = await storeMod.loadProjects()
  assert.equal(recovered.loaded, true)
  assert.deepEqual(recovered.projects.map(item => item.id), ['alpha', 'beta'])
  const pinned = await storeMod.setProjectPinned('alpha', true)
  assert.equal(pinned.projects[0].pinned, true)
  assert.equal(pinned.projects[1].id, 'beta')
})

test('explicit replacement still requires a writable store, and then becomes authoritative', async () => {
  const original = JSON.stringify({ version: 1, projects: [project({ id: 'alpha', name: 'Alpha' })] })
  storage.clear()
  storage.set(storeMod.PROJECTS_STORAGE_KEY, original)
  ;(globalThis as any).__projectsStorageReadFailure = true
  storeMod.resetProjectsStoreForTest()

  await storeMod.loadProjects()
  const replacement = await storeMod.replaceProjects([project({ id: 'manual', name: 'Manual replacement' })])
  assert.deepEqual(replacement.projects.map(item => item.id), ['manual'])
  assert.notEqual(storage.get(storeMod.PROJECTS_STORAGE_KEY), original)
  delete (globalThis as any).__projectsStorageReadFailure
})

test('save and reload keep valid projects, and removing one cleans relations', async () => {
  storage.clear()
  storeMod.resetProjectsStoreForTest()
  const initial = await storeMod.loadProjects()
  const stock = {
    ...initial.projects[0],
    pinned: false,
    businessUrl: 'https://stock.example.com/',
  }
  const data = { ...initial.projects[1] }
  await storeMod.saveProjects([stock, data])

  storeMod.resetProjectsStoreForTest()
  const reloaded = await storeMod.loadProjects()
  assert.deepEqual(reloaded.projects, [stock, data])

  const removed = await storeMod.removeProject(DATACENTER_PROJECT_ID)
  assert.deepEqual(removed.projects.map(item => item.id), [STOCKPRO_PROJECT_ID])
  assert.deepEqual(removed.projects[0].relatedProjectIds, [])
})

test('strict writes reject duplicate ids and dangling relations instead of dropping them', () => {
  assert.throws(
    () => normalizeProjectList([project(), project()]),
    /Invalid project custom: id duplicate/,
  )
  assert.throws(
    () => normalizeProjectList([project({ relatedProjectIds: ['missing'] })]),
    /Invalid project custom: relatedProjectIds missing:missing/,
  )
  const issues = validateProjectList([project({ binding: { hostId: 'h', kind: 'bot', targetId: '' } })])
  assert.deepEqual(issues, [{ projectId: 'custom', field: 'binding', reason: 'invalid' }])
})

test('createProjectRecord validates a single record and normalizes its fields', () => {
  const created = createProjectRecord({
    id: 'new-project',
    name: '  New project  ',
    businessUrl: ' https://example.com ',
    workspaceContext: '  E:/workspace  ',
    relatedProjectIds: [STOCKPRO_PROJECT_ID],
  }, NOW)
  assert.equal(created.name, 'New project')
  assert.equal(created.businessUrl, 'https://example.com/')
  assert.equal(created.workspaceContext, 'E:/workspace')
  assert.throws(() => createProjectRecord({ id: 'Bad Id', name: 'Bad' }), /invalid/)
  assert.throws(() => createProjectRecord({ id: 'ok', name: '', }), /invalid/)
})

test('bounded fields either round-trip unchanged or are rejected, never silently truncated', () => {
  const description = 'd'.repeat(PROJECT_DESCRIPTION_MAX)
  const context = 'w'.repeat(PROJECT_CONTEXT_MAX)
  const accepted = normalizeProjectList([project({ id: 'bounded', name: 'Bounded', description, workspaceContext: context })])
  const reloaded = parseProjectsStorage(serializeProjects(accepted), NOW).projects[0]
  assert.equal(reloaded.description, description)
  assert.equal(reloaded.workspaceContext, context)
  assert.throws(
    () => normalizeProjectList([project({ id: 'long-desc', name: 'Long', description: `${description}x` })]),
    /Invalid project long-desc: description invalid/,
  )
  assert.throws(
    () => normalizeProjectList([project({ id: 'long-context', name: 'Long', workspaceContext: `${context}x` })]),
    /Invalid project long-context: workspaceContext invalid/,
  )
  const bindingId = 'h'.repeat(PROJECT_BINDING_ID_MAX)
  const bound = normalizeProjectList([project({ id: 'bound', name: 'Bound', binding: { hostId: bindingId, kind: 'bot', targetId: 'bot-1' } })])
  assert.deepEqual(parseProjectsStorage(serializeProjects(bound), NOW).projects[0].binding, { hostId: bindingId, kind: 'bot', targetId: 'bot-1' })
  assert.throws(
    () => normalizeProjectList([project({ id: 'long-binding', name: 'Long', binding: { hostId: `${bindingId}x`, kind: 'bot', targetId: 'bot-1' } })]),
    /Invalid project long-binding: binding invalid/,
  )
})

test('parseProjectsStorage drops an invalid binding kind but keeps the project', () => {
  const restored = parseProjectsStorage(JSON.stringify({
    version: 1,
    projects: [project({ binding: { hostId: 'host-1', kind: 'group' as any, targetId: 'g-1' } })],
  }), NOW)
  assert.equal(restored.projects.length, 1)
  assert.equal(restored.projects[0].binding, null)
  assert.deepEqual(restored.recovery?.repairedIds, ['custom'])
})

test('project directory retains its device identity through save and reload', () => {
  const value = createProjectRecord({ id: 'scoped', name: 'Scoped', workspacePath: '/workspace/projects/dev/StockPro', workspaceHostId: 'host-106', binding: { hostId: 'host-106', kind: 'bot', targetId: 'b' } }, NOW)
  const restored = parseProjectsStorage(serializeProjects([value]), NOW)
  assert.equal(restored.projects[0].workspacePath, value.workspacePath)
  assert.equal(restored.projects[0].workspaceHostId, 'host-106')
  assert.equal(restored.recovery, null)
})
