import * as SecureStore from '../storage'
import {
  defaultProjects,
  normalizeProjectList,
  parseProjectsStorage,
  serializeProjects,
  type ProjectRecord,
  type ProjectsRecovery,
} from './projects.ts'

export const PROJECTS_STORAGE_KEY = 'dsbot.workbench.projects'
export const PROJECTS_STORAGE_UNAVAILABLE = 'workbench/projects-unavailable'
const LOCAL = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }

export interface ProjectsSnapshot {
  projects: ProjectRecord[]
  loaded: boolean
  recovery: ProjectsRecovery | null
}

let snapshot: ProjectsSnapshot = { projects: [], loaded: false, recovery: null }
let initPromise: Promise<ProjectsSnapshot> | null = null
let opQueue: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const next = opQueue.then(operation, operation)
  opQueue = next.then(() => {}, () => {})
  return next
}

/** Resets module-level state and the write queue (for deterministic unit tests). */
export function resetProjectsStoreForTest(): void {
  snapshot = { projects: [], loaded: false, recovery: null }
  initPromise = null
  opQueue = Promise.resolve()
}

export function getProjectsSnapshot(): ProjectsSnapshot {
  return snapshot
}

/** The app subscribes through this; saves notify every listener once they land. */
export function subscribeProjects(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

async function readStoredProjects(): Promise<ProjectsSnapshot> {
  let raw: string | null
  try {
    raw = await SecureStore.getItemAsync(PROJECTS_STORAGE_KEY, LOCAL)
  } catch {
    // A failed read is not an authoritative snapshot: keep it unloaded and empty
    // so no mutation can persist fabricated defaults over intact user data.
    snapshot = {
      projects: [],
      loaded: false,
      recovery: { kind: 'read-failed', droppedIds: [], repairedIds: [] },
    }
    emit()
    return snapshot
  }
  const restored = parseProjectsStorage(raw)
  snapshot = { projects: restored.projects, loaded: true, recovery: restored.recovery }
  emit()
  return snapshot
}

export function loadProjects(): Promise<ProjectsSnapshot> {
  if (snapshot.loaded) return Promise.resolve(snapshot)
  if (initPromise !== null) return initPromise
  const pending = enqueue(readStoredProjects)
  initPromise = pending
  void pending.then(() => {
    if (initPromise === pending) initPromise = null
  }, () => {
    if (initPromise === pending) initPromise = null
  })
  return pending
}

async function currentProjects(): Promise<ProjectsSnapshot> {
  if (snapshot.loaded) return snapshot
  // One retry inside the mutation's queue slot; a still-unreadable store must
  // not be treated as empty, and no write may proceed from it.
  const state = await readStoredProjects()
  if (!state.loaded) {
    throw Object.assign(new Error('Project storage could not be read; retry or replace explicitly'), { code: PROJECTS_STORAGE_UNAVAILABLE })
  }
  return state
}

async function writeProjects(projects: readonly ProjectRecord[]): Promise<ProjectsSnapshot> {
  const normalized = normalizeProjectList(projects)
  await SecureStore.setItemAsync(PROJECTS_STORAGE_KEY, serializeProjects(normalized), LOCAL)
  snapshot = { projects: normalized, loaded: true, recovery: null }
  emit()
  return snapshot
}

export function saveProjects(projects: readonly ProjectRecord[]): Promise<ProjectsSnapshot> {
  return enqueue(async () => {
    await currentProjects()
    return writeProjects(projects)
  })
}

export function upsertProject(project: ProjectRecord): Promise<ProjectsSnapshot> {
  return enqueue(async () => {
    const current = await currentProjects()
    const exists = current.projects.some(entry => entry.id === project.id)
    const next = exists
      ? current.projects.map(entry => (entry.id === project.id ? project : entry))
      : [...current.projects, project]
    return writeProjects(next)
  })
}

export function removeProject(id: string): Promise<ProjectsSnapshot> {
  return enqueue(async () => {
    const current = await currentProjects()
    const next = current.projects
      .filter(entry => entry.id !== id)
      .map(entry => (entry.relatedProjectIds.includes(id)
        ? { ...entry, relatedProjectIds: entry.relatedProjectIds.filter(related => related !== id) }
        : entry))
    return writeProjects(next)
  })
}

export function setProjectPinned(id: string, pinned: boolean, now = Date.now()): Promise<ProjectsSnapshot> {
  return enqueue(async () => {
    const current = await currentProjects()
    const next = current.projects.map(entry => (entry.id === id ? { ...entry, pinned, updatedAt: now } : entry))
    return writeProjects(next)
  })
}

/**
 * Explicit user-authorized replacement after unreadable storage. Ordinary
 * saves never take this path, so a transient read failure cannot erase data.
 */
export function replaceProjects(projects: readonly ProjectRecord[]): Promise<ProjectsSnapshot> {
  return enqueue(() => writeProjects(projects))
}
