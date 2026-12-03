// Workbench project records. This module is pure: no React Native, storage or
// network imports, so the domain rules can be tested with plain Node.

export const PROJECTS_STORAGE_VERSION = 1
export const STOCKPRO_PROJECT_ID = 'stockpro'
export const DATACENTER_PROJECT_ID = 'datacenter'
export const PROJECT_NAME_MAX = 120
export const PROJECT_DESCRIPTION_MAX = 2000
export const PROJECT_CONTEXT_MAX = 2000
export const PROJECT_BINDING_ID_MAX = 256

const PROJECT_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

export type ProjectBindingKind = 'bot' | 'room'

/** A project always names the computer it is bound to; there is no implicit active host. */
export interface ProjectBinding {
  hostId: string
  kind: ProjectBindingKind
  targetId: string
}

export interface ProjectRecord {
  id: string
  name: string
  description: string
  /** Empty when unset. A set value is a validated http(s) URL. */
  businessUrl: string
  /** Free-form workspace context; empty stays unknown. */
  workspaceContext: string
  /** 明确设备上的目录；不根据当前连接推断归属。 */
  workspacePath?: string
  workspaceHostId?: string
  relatedProjectIds: string[]
  pinned: boolean
  /** Null until the user explicitly binds a bot or room on one computer. */
  binding: ProjectBinding | null
  createdAt: number
  updatedAt: number
}

export type BusinessUrlFailure = 'invalid' | 'unsupported-scheme' | 'embedded-credentials' | 'insecure-http'
export type BusinessUrlValidation = { ok: true; url: string } | { ok: false; reason: BusinessUrlFailure }

export interface ProjectValidationIssue {
  projectId: string
  field: string
  reason: string
}

export interface ProjectsRecovery {
  kind: 'corrupt' | 'partial' | 'read-failed'
  reason?: string
  droppedIds: string[]
  repairedIds: string[]
}

export interface ProjectsRestoreResult {
  projects: ProjectRecord[]
  recovery: ProjectsRecovery | null
  source: 'defaults' | 'stored'
}

export interface PersistedProjects {
  version: typeof PROJECTS_STORAGE_VERSION
  projects: ProjectRecord[]
}

export interface NewProjectInput {
  id: string
  name: string
  description?: string
  businessUrl?: string
  workspaceContext?: string
  workspacePath?: string
  workspaceHostId?: string
  relatedProjectIds?: string[]
  pinned?: boolean
  binding?: ProjectBinding | null
}

const isObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const cleanText = (value: unknown, max: number): string | null => (
  typeof value === 'string' ? value.trim().slice(0, max) : null
)

function privateIpv4(host: string): boolean {
  const match = IPV4.exec(host)
  if (match === null) return false
  const octets = match.slice(1).map(Number)
  if (octets.some(part => part > 255)) return false
  const [first, second] = octets
  return first === 127
    || first === 10
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254)
}

function privateIpv6(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '').toLowerCase()
  if (value === '::1') return true
  // fc00::/7 (unique local) and fe80::/10 (link local).
  if (value.startsWith('fc') || value.startsWith('fd')) return true
  return /^fe[89ab]/.test(value)
}

/**
 * HTTP is allowed only for explicit development targets: loopback, RFC 1918,
 * link-local, IPv6 unique/link-local, `.localhost` and mDNS `.local` names.
 */
function localDevelopmentHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host.endsWith('.local')) return true
  if (host.includes(':')) return privateIpv6(host)
  return privateIpv4(host)
}

/**
 * Validates a project business URL. An empty value means "not configured".
 * HTTPS is always allowed; plain HTTP only for local/private development hosts.
 * URLs with embedded credentials are rejected because project records must stay
 * free of secrets.
 */
export function validateBusinessUrl(raw: string): BusinessUrlValidation {
  const text = raw.trim()
  if (text === '') return { ok: true, url: '' }

  let parsed: URL
  try {
    parsed = new URL(text)
  } catch {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)?.[1]?.toLowerCase()
    return { ok: false, reason: scheme !== undefined && scheme !== 'http' && scheme !== 'https' ? 'unsupported-scheme' : 'invalid' }
  }

  const username = String((parsed as URL & { username?: string }).username ?? '')
  const password = String((parsed as URL & { password?: string }).password ?? '')
  if (username !== '' || password !== '') return { ok: false, reason: 'embedded-credentials' }

  const protocol = parsed.protocol.toLowerCase()
  const hostname = String(parsed.hostname ?? '')
  if (protocol !== 'http:' && protocol !== 'https:') return { ok: false, reason: 'unsupported-scheme' }
  if (hostname === '') return { ok: false, reason: 'invalid' }
  if (protocol === 'http:' && !localDevelopmentHost(hostname)) return { ok: false, reason: 'insecure-http' }
  return { ok: true, url: parsed.href }
}

/** 仅为两个内置项目提供已确认的网站；用户保存的有效地址优先。 */
export function projectWebsite(project: Pick<ProjectRecord, 'id' | 'businessUrl'>): string {
  const configured = project.businessUrl.trim()
  const url = configured || ({
    [STOCKPRO_PROJECT_ID]: 'https://stock.grxynl.com/',
    [DATACENTER_PROJECT_ID]: 'https://122.51.166.38:8443/',
  } as Record<string, string>)[project.id] || ''
  const result = validateBusinessUrl(url)
  return result.ok ? result.url : ''
}

/** The two records a fresh install starts with. No URL, secret, account or health is invented. */
export function defaultProjects(now = Date.now()): ProjectRecord[] {
  return [
    {
      id: STOCKPRO_PROJECT_ID,
      name: 'StockPro',
      description: '量化模型、策略、模拟与风险复核。',
      businessUrl: '',
      workspaceContext: '',
      relatedProjectIds: [DATACENTER_PROJECT_ID],
      pinned: true,
      binding: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DATACENTER_PROJECT_ID,
      name: 'DataCenter',
      description: '行情数据采集、发布与修复。',
      businessUrl: '',
      workspaceContext: '',
      relatedProjectIds: [STOCKPRO_PROJECT_ID],
      pinned: false,
      binding: null,
      createdAt: now,
      updatedAt: now,
    },
  ]
}

export function isValidProjectId(id: string): boolean {
  return PROJECT_ID.test(id)
}

function restoreBinding(value: unknown): ProjectBinding | null {
  if (!isObject(value)) return null
  const hostId = cleanText(value.hostId, PROJECT_BINDING_ID_MAX)
  const targetId = cleanText(value.targetId, PROJECT_BINDING_ID_MAX)
  const kind = value.kind
  if (hostId === null || hostId === '' || targetId === null || targetId === '') return null
  if (kind !== 'bot' && kind !== 'room') return null
  return { hostId, kind, targetId }
}

interface RestoredProject {
  project: ProjectRecord
  repaired: boolean
}

function restoreProject(value: unknown, now: number): RestoredProject | null {
  if (!isObject(value)) return null
  const id = cleanText(value.id, 64)
  const name = cleanText(value.name, PROJECT_NAME_MAX)
  if (id === null || !isValidProjectId(id)) return null
  if (name === null || name === '') return null

  let repaired = false
  const description = cleanText(value.description, PROJECT_DESCRIPTION_MAX) ?? ''
  if (description !== value.description) repaired = true
  const context = cleanText(value.workspaceContext, PROJECT_CONTEXT_MAX) ?? ''
  if (context !== value.workspaceContext) repaired = true

  const rawUrl = typeof value.businessUrl === 'string' ? value.businessUrl : ''
  const urlCheck = validateBusinessUrl(rawUrl)
  const businessUrl = urlCheck.ok ? urlCheck.url : ''
  if (!urlCheck.ok || rawUrl !== value.businessUrl || (urlCheck.ok && urlCheck.url !== rawUrl)) repaired = true

  const relatedProjectIds = Array.isArray(value.relatedProjectIds)
    ? [...new Set(value.relatedProjectIds.filter((entry): entry is string => typeof entry === 'string').map(entry => entry.trim()).filter(Boolean))]
    : []
  if (!Array.isArray(value.relatedProjectIds) || relatedProjectIds.length !== new Set(value.relatedProjectIds).size) repaired = true

  const pinned = typeof value.pinned === 'boolean' ? value.pinned : false
  if (typeof value.pinned !== 'boolean') repaired = true

  const binding = restoreBinding(value.binding)
  if (value.binding !== undefined && value.binding !== null) {
    if (binding === null) repaired = true
    else if (!isObject(value.binding) || binding.hostId !== value.binding.hostId || binding.targetId !== value.binding.targetId || binding.kind !== value.binding.kind) repaired = true
  }

  const createdAt = typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) && value.createdAt >= 0 ? value.createdAt : now
  const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) && value.updatedAt >= 0 ? value.updatedAt : createdAt
  if (createdAt !== value.createdAt || updatedAt !== value.updatedAt) repaired = true

  return {
    project: {
      id,
      name,
      description,
      businessUrl,
      workspaceContext: context,
      ...(typeof value.workspacePath === 'string' && typeof value.workspaceHostId === 'string'
        ? { workspacePath: value.workspacePath.slice(0, 2000), workspaceHostId: value.workspaceHostId.slice(0, 256) } : {}),
      relatedProjectIds,
      pinned,
      binding,
      createdAt,
      updatedAt,
    },
    repaired,
  }
}

/** Drops self references and ids that no longer exist. */
export function sanitizeRelatedProjects(projects: readonly ProjectRecord[]): ProjectRecord[] {
  const ids = new Set(projects.map(project => project.id))
  return projects.map(project => {
    const relatedProjectIds = project.relatedProjectIds.filter(id => id !== project.id && ids.has(id))
    return relatedProjectIds.length === project.relatedProjectIds.length
      ? project
      : { ...project, relatedProjectIds }
  })
}

function corruptDefaults(now: number, reason: string): ProjectsRestoreResult {
  return {
    projects: defaultProjects(now),
    recovery: { kind: 'corrupt', reason, droppedIds: [], repairedIds: [] },
    source: 'defaults',
  }
}

/**
 * Restores persisted projects without throwing on corrupt data. Valid records
 * survive a broken neighbour; a wholly unreadable store falls back to the two
 * defaults and reports why, so callers never silently lose user projects.
 */
export function parseProjectsStorage(raw: string | null | undefined, now = Date.now()): ProjectsRestoreResult {
  if (raw === null || raw === undefined) {
    return { projects: defaultProjects(now), recovery: null, source: 'defaults' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return corruptDefaults(now, 'invalid-json')
  }
  if (!isObject(parsed) || parsed.version !== PROJECTS_STORAGE_VERSION || !Array.isArray(parsed.projects)) {
    return corruptDefaults(now, 'invalid-root')
  }

  const projects: ProjectRecord[] = []
  const droppedIds: string[] = []
  const repaired = new Set<string>()
  const seen = new Set<string>()
  for (const entry of parsed.projects) {
    const restored = restoreProject(entry, now)
    if (restored === null) {
      const id = isObject(entry) && typeof entry.id === 'string' ? entry.id : '(unknown)'
      droppedIds.push(id)
      continue
    }
    if (seen.has(restored.project.id)) {
      droppedIds.push(restored.project.id)
      continue
    }
    seen.add(restored.project.id)
    projects.push(restored.project)
    if (restored.repaired) repaired.add(restored.project.id)
  }

  if (projects.length === 0 && parsed.projects.length > 0) return corruptDefaults(now, 'no-valid-records')

  const sanitized = sanitizeRelatedProjects(projects)
  sanitized.forEach((project, index) => {
    if (project !== projects[index]) repaired.add(project.id)
  })

  const recovery: ProjectsRecovery | null = droppedIds.length === 0 && repaired.size === 0
    ? null
    : { kind: 'partial', droppedIds, repairedIds: [...repaired] }
  return { projects: sanitized, recovery, source: 'stored' }
}

export function serializeProjects(projects: readonly ProjectRecord[]): string {
  const payload: PersistedProjects = { version: PROJECTS_STORAGE_VERSION, projects: projects.map(project => ({ ...project, relatedProjectIds: [...project.relatedProjectIds] })) }
  return JSON.stringify(payload)
}

function validateProjectRecord(project: ProjectRecord): ProjectValidationIssue[] {
  const issues: ProjectValidationIssue[] = []
  const projectId = typeof project?.id === 'string' ? project.id : '(unknown)'
  if (!isObject(project)) {
    issues.push({ projectId, field: 'project', reason: 'invalid-record' })
    return issues
  }
  if (!isValidProjectId(project.id)) issues.push({ projectId, field: 'id', reason: 'invalid' })
  if (typeof project.name !== 'string' || project.name.trim() === '' || project.name.trim().length > PROJECT_NAME_MAX) {
    issues.push({ projectId, field: 'name', reason: 'invalid' })
  }
  for (const [field, max] of [['description', PROJECT_DESCRIPTION_MAX], ['workspaceContext', PROJECT_CONTEXT_MAX]] as const) {
    const value = project[field]
    if (typeof value !== 'string' || value.trim().length > max) issues.push({ projectId, field, reason: 'invalid' })
  }
  if (typeof project.businessUrl !== 'string') {
    issues.push({ projectId, field: 'businessUrl', reason: 'invalid' })
  } else {
    const url = validateBusinessUrl(project.businessUrl)
    if (!url.ok) issues.push({ projectId, field: 'businessUrl', reason: url.reason })
  }
  if (!Array.isArray(project.relatedProjectIds) || project.relatedProjectIds.some(id => typeof id !== 'string')) {
    issues.push({ projectId, field: 'relatedProjectIds', reason: 'invalid' })
  } else {
    if (new Set(project.relatedProjectIds).size !== project.relatedProjectIds.length) issues.push({ projectId, field: 'relatedProjectIds', reason: 'duplicate' })
    if (project.relatedProjectIds.includes(project.id)) issues.push({ projectId, field: 'relatedProjectIds', reason: 'self-reference' })
    for (const id of project.relatedProjectIds) {
      if (typeof id === 'string' && !isValidProjectId(id)) issues.push({ projectId, field: 'relatedProjectIds', reason: `invalid-id:${id}` })
    }
  }
  if (typeof project.pinned !== 'boolean') issues.push({ projectId, field: 'pinned', reason: 'invalid' })
  if (project.binding !== null && project.binding !== undefined) {
    const binding: unknown = project.binding
    if (!isObject(binding)
      || typeof binding.hostId !== 'string' || binding.hostId.trim() === '' || binding.hostId.trim().length > PROJECT_BINDING_ID_MAX
      || (binding.kind !== 'bot' && binding.kind !== 'room')
      || typeof binding.targetId !== 'string' || binding.targetId.trim() === '' || binding.targetId.trim().length > PROJECT_BINDING_ID_MAX) {
      issues.push({ projectId, field: 'binding', reason: 'invalid' })
    }
  }
  if (typeof project.createdAt !== 'number' || !Number.isFinite(project.createdAt) || project.createdAt < 0) {
    issues.push({ projectId, field: 'createdAt', reason: 'invalid' })
  }
  if (typeof project.updatedAt !== 'number' || !Number.isFinite(project.updatedAt) || project.updatedAt < 0) {
    issues.push({ projectId, field: 'updatedAt', reason: 'invalid' })
  }
  return issues
}

/** Strict validation for writes: invalid records are rejected instead of dropped. */
export function validateProjectList(projects: readonly ProjectRecord[]): ProjectValidationIssue[] {
  const issues: ProjectValidationIssue[] = []
  const ids = new Set<string>()
  for (const project of projects) {
    issues.push(...validateProjectRecord(project))
    if (typeof project?.id === 'string') {
      if (ids.has(project.id)) issues.push({ projectId: project.id, field: 'id', reason: 'duplicate' })
      ids.add(project.id)
    }
  }
  for (const project of projects) {
    const related = Array.isArray(project?.relatedProjectIds) ? project.relatedProjectIds : []
    for (const id of related) {
      if (typeof id === 'string' && !ids.has(id)) issues.push({ projectId: project.id, field: 'relatedProjectIds', reason: `missing:${id}` })
    }
  }
  return issues
}

/** Copies and trims a project list for persistence; throws instead of dropping records. */
export function normalizeProjectList(projects: readonly ProjectRecord[]): ProjectRecord[] {
  const issues = validateProjectList(projects)
  if (issues.length > 0) {
    const first = issues[0]
    throw new Error(`Invalid project ${first.projectId}: ${first.field} ${first.reason}`)
  }
  return projects.map(project => {
    const url = validateBusinessUrl(project.businessUrl)
    return {
      ...project,
      name: project.name.trim(),
      description: project.description.trim(),
      businessUrl: url.ok ? url.url : project.businessUrl,
      workspaceContext: project.workspaceContext.trim(),
      relatedProjectIds: [...project.relatedProjectIds],
      binding: project.binding === null ? null : { ...project.binding, hostId: project.binding.hostId.trim(), targetId: project.binding.targetId.trim() },
    }
  })
}

export function createProjectRecord(input: NewProjectInput, now = Date.now()): ProjectRecord {
  const record: ProjectRecord = {
    id: input.id,
    name: input.name,
    description: input.description ?? '',
    businessUrl: input.businessUrl ?? '',
    workspaceContext: input.workspaceContext ?? '',
    ...(input.workspacePath ? { workspacePath: input.workspacePath, workspaceHostId: input.workspaceHostId } : {}),
    relatedProjectIds: input.relatedProjectIds ?? [],
    pinned: input.pinned ?? false,
    binding: input.binding ?? null,
    createdAt: now,
    updatedAt: now,
  }
  const issues = validateProjectRecord(record)
  if (issues.length > 0) {
    const first = issues[0]
    throw new Error(`Invalid project ${first.projectId}: ${first.field} ${first.reason}`)
  }
  const url = validateBusinessUrl(record.businessUrl)
  return {
    ...record,
    name: record.name.trim(),
    description: record.description.trim(),
    businessUrl: url.ok ? url.url : record.businessUrl,
    workspaceContext: record.workspaceContext.trim(),
    relatedProjectIds: [...record.relatedProjectIds],
    binding: record.binding === null ? null : { ...record.binding, hostId: record.binding.hostId.trim(), targetId: record.binding.targetId.trim() },
  }
}
