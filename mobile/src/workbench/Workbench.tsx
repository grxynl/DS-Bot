import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as LocalStorage from '../storage'
import { readPrefs } from '../store.ts'
import { DirectoryPicker } from './DirectoryPicker.tsx'
import { ProjectAccess } from './ProjectAccess.tsx'
import { deviceLabel } from './device-label.ts'
import { reportPrefix, type ActivityEntry } from './report-policy.ts'
import type { BotTask, TeamState } from '../connection.ts'
import { ComputersCtx } from '../nav/computers.ts'
import { chatTargetOf, pendingItemsOf, type PendingItem } from '../nav/pending.ts'
import type { ChatTarget } from '../screens/TeamList.tsx'
import { useTeam } from '../team/context.tsx'
import { classifyNotice, type NoticeEntry } from '../team/notifications.ts'
import { ChevronLeftIcon, ChevronRightIcon, PinMarkIcon, PlusIcon } from '../ui/icons.tsx'
import { roomTitle } from '../ui/phrases.ts'
import { radius, shadow, type as typeScale, useTheme } from '../ui/tokens.ts'
import { BusinessBrowser } from './BusinessBrowser'
import { useAppBack } from '../nav/AppBack.tsx'
import {
  buildDailyInspectionPrompt,
  buildDataSubscriptionPrompt,
  buildDailyInspectionSchedulePlan,
  buildInspectionRequestId,
  buildInspectionSendPlan,
  DEFAULT_INSPECTION_TIME,
  DEFAULT_SCHEDULE_TIME_ZONE,
  interpretSchedulesView,
  inspectionScheduleTitle,
  isValidScheduleTime,
  isValidScheduleTimeZone,
  resolveChatSession,
  type ScheduleServiceState,
  type ScheduleCreatePayload,
  type ScheduleTaskSummary,
} from './inspection.ts'
import {
  createProjectRecord,
  DATACENTER_PROJECT_ID,
  defaultProjects,
  projectWebsite,
  PROJECT_CONTEXT_MAX,
  PROJECT_DESCRIPTION_MAX,
  PROJECT_NAME_MAX,
  type ProjectRecord,
} from './projects.ts'
import {
  getProjectsSnapshot,
  loadProjects,
  removeProject,
  replaceProjects,
  saveProjects,
  setProjectPinned,
  subscribeProjects,
  upsertProject,
  type ProjectsSnapshot,
} from './store.ts'
import { validateBusinessUrl } from './projects.ts'
import { clearPendingSchedule, readPendingSchedule, writePendingSchedule, type PendingSchedule } from './pending-schedule.ts'
import {
  projectBindingState,
  projectIdFromName,
  reconciledScheduleTask,
  scheduleStatusLabel,
  scheduleTasksForSession,
  sortedProjects,
  type WorkbenchTab,
} from './ui-state.ts'

function scheduleCanPause(state: ScheduleServiceState | null): boolean {
  return state?.state === 'available' && state.canPause
}

type WorkbenchCall = (endpoint: string, payload?: unknown) => Promise<unknown>

export interface WorkbenchScreenProps {
  tab: WorkbenchTab
  active?: boolean
  unpaired: boolean
  notices: ActivityEntry[]
  onConnect: () => void
  onOpenChat: (target: ChatTarget) => void
  onOpenActivity?: (entry: ActivityEntry) => void
  onOpenScreen: (name: string, params?: Record<string, unknown>) => void
}

export function WorkbenchScreen(props: WorkbenchScreenProps) {
  const { p } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: p.main, paddingTop: insets.top }}>
      <View style={{ flex: 1, display: props.tab === 'projects' ? 'flex' : 'none' }}>
        <ProjectsScreen {...props} active={props.active !== false && props.tab === 'projects'} />
      </View>
      {props.tab === 'activity' ? <ActivityScreen {...props} /> : props.tab === 'mine' ? <MineScreen {...props} /> : null}
    </KeyboardAvoidingView>
  )
}

function WorkbenchHeader({ title, caption, action }: { title: string; caption?: string; action?: ReactNode }) {
  const { p } = useTheme()
  return (
    <View style={[styles.header, { borderBottomColor: p.line }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[typeScale.largeTitle, { color: p.ink, fontSize: 26, lineHeight: 32 }]}>{title}</Text>
        {caption ? <Text style={[typeScale.small, { color: p.ink3, marginTop: 2 }]}>{caption}</Text> : null}
      </View>
      {action}
    </View>
  )
}

function IconButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const { p } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.iconButton, { borderColor: p.line, backgroundColor: pressed ? p.active : p.card }]}>
      {children}
    </Pressable>
  )
}

function TextButton({ label, onPress, disabled = false, primary = false }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean }) {
  const { p } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy: false }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: primary ? p.accent : p.hover, opacity: disabled ? 0.38 : pressed ? 0.72 : 1 }]}>
      <Text style={[typeScale.small, { color: primary ? p.accentInk : p.ink, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  )
}

function Card({ children, style }: { children: ReactNode; style?: object }) {
  const { p } = useTheme()
  return <View style={[styles.card, { backgroundColor: p.card, borderColor: p.line }, style]}>{children}</View>
}

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; hint?: string }) {
  const { p } = useTheme()
  const { label: _label, hint, ...inputProps } = props
  return (
    <View style={{ gap: 6 }}>
      <Text style={[typeScale.small, { color: p.ink, fontWeight: '600' }]}>{props.label}</Text>
      <TextInput {...inputProps}
        style={[typeScale.settingsRow, styles.input, { color: p.ink, backgroundColor: p.hover, borderColor: p.line }, inputProps.multiline && styles.multiline, inputProps.style]} />
      {hint ? <Text style={[typeScale.caption, { color: p.ink3 }]}>{hint}</Text> : null}
    </View>
  )
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  const { p } = useTheme()
  return (
    <View style={[styles.empty, { borderColor: p.line }]}>
      <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>{title}</Text>
      <Text style={[typeScale.small, { color: p.ink2, textAlign: 'center', maxWidth: 320 }]}>{body}</Text>
      {action}
    </View>
  )
}

function ProjectsScreen({ unpaired, onConnect, onOpenChat, onOpenScreen, active = true }: WorkbenchScreenProps) {
  const { p } = useTheme()
  const { team, computer, online, call, hello } = useTeam()
  const [snapshot, setSnapshot] = useState<ProjectsSnapshot>(getProjectsSnapshot)
  const [projectTrail, setProjectTrail] = useState<string[]>([])
  const selectedId = projectTrail.at(-1) ?? null
  const selectProject = (id: string) => setProjectTrail(trail => trail.at(-1) === id ? trail : [...trail, id])
  const backProject = () => setProjectTrail(trail => trail.slice(0, -1))
  const [editing, setEditing] = useState<ProjectRecord | 'new' | null>(null)
  const [operation, setOperation] = useState<string | null>(null)
  const [uiError, setUiError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [sites, setSites] = useState<{ id: string; url: string; title: string }[]>([])
  const [activeSite, setActiveSite] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const sync = () => { if (live) setSnapshot(getProjectsSnapshot()) }
    const off = subscribeProjects(sync)
    void loadProjects().catch(error => { if (live) setUiError(String((error as Error)?.message ?? error)) })
    return () => { live = false; off() }
  }, [])
  const projects = useMemo(() => sortedProjects(snapshot.projects), [snapshot.projects])
  const selected = selectedId === null ? null : projects.find(project => project.id === selectedId) ?? null
  const blockWrites = !snapshot.loaded
  const saveError = (failure: unknown) => setUiError(String((failure as Error)?.message ?? failure))
  const persist = async (action: () => Promise<unknown>) => {
    if (blockWrites) return
    setOperation('save'); setUiError(null)
    try { await action() } catch (failure) { saveError(failure) } finally { setOperation(null) }
  }
  useAppBack(20, active && activeSite === null, () => {
    if (editing !== null) { setEditing(null); return true }
    if (selectedId !== null) { backProject(); return true }
    return false
  })
  const openWebsite = (project: ProjectRecord) => {
    const url = projectWebsite(project)
    if (!url) { setEditing(project); setUiError('请先配置有效的网站地址'); return }
    if (Platform.OS === 'web') { void Linking.openURL(url).catch(saveError); return }
    // 保留最近两个网站的当前页面；关闭或切换标签不会清空站点存储。
    setSites(previous => [...previous.filter(site => site.id !== project.id), { id: project.id, url, title: project.name }].slice(-2))
    setActiveSite(project.id)
  }
  const recovery = snapshot.recovery
  const recoveryView = recovery === null ? null : (
    <Card style={{ marginHorizontal: 14, marginBottom: 12, borderColor: recovery.kind === 'read-failed' ? p.danger : p.line2 }}>
      <View style={{ padding: 14, gap: 8 }}>
        <Text style={[typeScale.small, { color: recovery.kind === 'read-failed' ? p.danger : p.ink, fontWeight: '600' }]}>
          {recovery.kind === 'read-failed' ? '项目存储暂时无法读取' : recovery.kind === 'corrupt' ? '项目存储已损坏，当前显示安全默认项' : '部分项目记录已自动修复'}
        </Text>
        <Text style={[typeScale.caption, { color: p.ink2 }]}>
          {recovery.droppedIds.length > 0 ? `已跳过：${recovery.droppedIds.join('、')}。` : ''}
          {recovery.repairedIds.length > 0 ? `已修复：${recovery.repairedIds.join('、')}。` : ''}
          {recovery.reason ? `原因：${recovery.reason}。` : ''}
          {recovery.kind === 'read-failed' ? '编辑已锁定，重试成功前不会覆盖原数据。' : '确认后才会写入修复后的项目列表。'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {recovery.kind === 'read-failed' ? (
            <>
              <TextButton label="重试读取" onPress={() => { setUiError(null); void loadProjects().then(setSnapshot, saveError) }} primary />
              <TextButton label={confirmReset ? '再次确认重建' : '重建默认项目'} disabled={operation !== null}
                onPress={() => {
                  if (!confirmReset) { setConfirmReset(true); return }
                  setOperation('reset'); setUiError(null)
                  void replaceProjects(defaultProjects()).then(value => { setSnapshot(value); setConfirmReset(false) }, saveError).finally(() => setOperation(null))
                }} />
            </>
          ) : (
            <TextButton label={operation === 'save' ? '保存中…' : '保存修复版本'} disabled={operation !== null}
              onPress={() => void persist(() => saveProjects(snapshot.projects).then(setSnapshot))} primary />
          )}
        </View>
      </View>
    </Card>
  )
  const renderPage = () => {
  if (editing !== null) {
    return <ProjectEditor project={editing === 'new' ? null : editing} projects={projects} team={team} connectedHostId={computer?.hostDeviceId ?? null}
      disabled={blockWrites || operation !== null}
      onCancel={() => setEditing(null)}
      onSave={async record => {
        setOperation('save'); setUiError(null)
        try {
          const next = await upsertProject(record)
          setSnapshot(next); setEditing(null); selectProject(record.id)
        } catch (failure) { saveError(failure) } finally { setOperation(null) }
      }} />
  }
  if (selected !== null) {
    return <ProjectDetail key={selected.id} active={active && activeSite === null} project={selected} projects={projects} snapshot={snapshot} recovery={recoveryView} onBack={backProject} onOpenChat={onOpenChat} onOpenScreen={onOpenScreen}
      onEdit={() => setEditing(selected)} onOpenProject={selectProject}
      onOpenBrowser={openWebsite}
      onPin={pinned => void persist(() => setProjectPinned(selected.id, pinned).then(setSnapshot))}
      onDelete={() => void persist(async () => { await removeProject(selected.id); setSites(sites => sites.filter(site => site.id !== selected.id)); backProject() })}
      connectedHostId={computer?.hostDeviceId ?? null} online={online} unpaired={unpaired}
      onConnect={onConnect} call={call} capabilities={hello?.capabilities ?? []} />
  }
  return (
    <View style={{ flex: 1 }}>
      <WorkbenchHeader title="项目" caption={`${projects.length} 个项目 · ${deviceLabel(computer)}`}
        action={<IconButton label="添加项目" onPress={() => !blockWrites && setEditing('new')}><PlusIcon size={18} color={p.ink2} /></IconButton>} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {recoveryView}
        {uiError ? <Text accessibilityRole="alert" style={[typeScale.small, { color: p.danger, paddingHorizontal: 16, paddingBottom: 10 }]}>{uiError}</Text> : null}
        {!snapshot.loaded && recovery?.kind !== 'read-failed' ? <ActivityIndicator color={p.accent} style={{ marginTop: 60 }} /> : null}
        {snapshot.loaded && projects.length === 0 ? <EmptyState title="还没有项目" body="项目只保存本地配置，不会写入假健康、余额或账户信息。"
          action={<TextButton label="添加项目" onPress={() => setEditing('new')} primary />} /> : null}
        {projects.map(project => {
          const binding = projectBindingState(project, computer?.hostDeviceId, online, team)
          return (
            <View key={project.id} style={[styles.projectRow, { backgroundColor: p.card, borderColor: p.line, flexDirection: 'column', alignItems: 'stretch', gap: 12 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${project.name} 项目设置`} onPress={() => selectProject(project.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]} numberOfLines={1}>{project.name}</Text>
                  {project.pinned ? <PinMarkIcon size={12} color={p.star} /> : null}
                </View>
                <Text style={[typeScale.small, { color: p.ink2 }]} numberOfLines={2}>{project.description || '未填写说明'}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  <Text style={[typeScale.caption, { color: projectWebsite(project) ? p.accent : p.ink3 }]}>{projectWebsite(project) ? '已配置网站入口' : '未配置网站地址'}</Text>
                  <Text style={[typeScale.caption, { color: binding === 'connected' ? p.green : p.ink3 }]}>{bindingLabel(binding)}</Text>
                </View>
              </View>
              <ChevronRightIcon size={16} color={p.ink3} />
              </Pressable>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`打开 ${project.name} 网站`} onPress={() => openWebsite(project)} style={[styles.button, { backgroundColor: p.accent, flex: 1 }]}>
                  <Text style={[typeScale.small, { color: p.accentInk, fontWeight: '600' }]}>{projectWebsite(project) ? '打开网站' : '配置网站'}</Text>
                </Pressable>
                <TextButton label="项目设置" onPress={() => selectProject(project.id)} />
              </View>
            </View>
          )
        })}
        {unpaired ? <Card style={{ marginHorizontal: 14, marginTop: 8 }}><View style={{ padding: 16, gap: 10 }}>
          <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>连接 Bot 主机后启用巡检</Text>
          <Text style={[typeScale.small, { color: p.ink2 }]}>项目可以离线浏览和编辑；发送巡检、绑定 Bot/群聊与定时任务需要已连接的主机。</Text>
          <TextButton label="连接电脑" onPress={onConnect} primary />
        </View></Card> : null}
        {!unpaired ? <Pressable accessibilityRole="button" onPress={() => onOpenScreen('Settings')} style={{ minHeight: 44, alignSelf: 'center', justifyContent: 'center', marginTop: 6 }}>
          <Text style={[typeScale.small, { color: p.ink3 }]}>应用与电脑设置</Text>
        </Pressable> : null}
      </ScrollView>
    </View>
  )
  }
  return <View style={{ flex: 1 }}>
    <View style={{ flex: 1, display: activeSite === null ? 'flex' : 'none' }}>{renderPage()}</View>
    {sites.map(site => <View key={`${site.id}:${site.url}`} style={[StyleSheet.absoluteFill, { display: activeSite === site.id ? 'flex' : 'none' }]}>
      <BusinessBrowser url={site.url} title={site.title} active={active && activeSite === site.id} onBack={() => setActiveSite(null)} />
    </View>)}
  </View>
}

function bindingLabel(state: ReturnType<typeof projectBindingState>): string {
  if (state === 'connected') return '绑定可用'
  if (state === 'unbound') return '未绑定会话'
  if (state === 'offline') return '主机离线'
  if (state === 'host-mismatch') return '绑定其他主机'
  return '目标会话不存在'
}

function ProjectEditor({ project, projects, team, connectedHostId, disabled, onCancel, onSave }: {
  project: ProjectRecord | null
  projects: ProjectRecord[]
  team: TeamState | null
  connectedHostId: string | null
  disabled: boolean
  onCancel: () => void
  onSave: (project: ProjectRecord) => Promise<void>
}) {
  const { p } = useTheme()
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [businessUrl, setBusinessUrl] = useState(project ? projectWebsite(project) : '')
  const [workspaceContext, setWorkspaceContext] = useState(project?.workspaceContext ?? '')
  const { computer, online } = useTeam()
  const [workspacePath, setWorkspacePath] = useState(project?.workspacePath ?? '')
  const [workspaceHostId, setWorkspaceHostId] = useState(project?.workspaceHostId ?? '')
  const [pickingDirectory, setPickingDirectory] = useState(false)
  const [bindingChanged, setBindingChanged] = useState(false)
  const [bindingKind, setBindingKind] = useState<'none' | 'bot' | 'room'>(project?.binding?.kind ?? 'none')
  const [targetId, setTargetId] = useState(project?.binding?.targetId ?? '')
  const [relatedDataCenter, setRelatedDataCenter] = useState(project?.relatedProjectIds.includes(DATACENTER_PROJECT_ID) ?? false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const targets = bindingKind === 'bot' ? (team?.bots ?? []).map(bot => ({ id: bot.id, name: bot.name }))
    : bindingKind === 'room' ? (team?.rooms ?? []).map(room => ({ id: room.id, name: roomTitle(room) })) : []
  const urlCheck = validateBusinessUrl(businessUrl)
  const save = async () => {
    setError(null)
    if (name.trim() === '') { setError('请填写项目名称'); return }
    if (!urlCheck.ok) { setError(urlReason(urlCheck.reason)); return }
    if (bindingKind !== 'none' && (!connectedHostId || targetId === '')) {
      if (project?.binding?.kind !== bindingKind || project.binding.targetId !== targetId) {
        setError('请先连接电脑，并选择一个明确的 Bot 或群聊'); return
      }
    }
    const relatedProjectIds = relatedDataCenter && projects.some(entry => entry.id === DATACENTER_PROJECT_ID) && project?.id !== DATACENTER_PROJECT_ID
      ? [DATACENTER_PROJECT_ID] : []
    let binding = project?.binding ?? null
    if (bindingKind === 'none') binding = null
    else if (bindingChanged && connectedHostId && targetId) binding = { hostId: connectedHostId, kind: bindingKind, targetId }
    if (workspacePath && binding && workspaceHostId !== binding.hostId) { setError('项目目录与会话属于不同设备，请切换设备或重新选择目录'); return }
    const now = Date.now()
    const record = project === null
      ? createProjectRecord({ id: projectIdFromName(name, projects.map(entry => entry.id)), name, description, businessUrl: urlCheck.url, workspaceContext, workspacePath, workspaceHostId, relatedProjectIds, binding, pinned: false }, now)
      : { ...project, name: name.trim(), description: description.trim(), businessUrl: urlCheck.url, workspaceContext: workspaceContext.trim(), workspacePath, workspaceHostId, relatedProjectIds, binding, updatedAt: now }
    setSaving(true)
    try { await onSave(record) } finally { setSaving(false) }
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.detailHead, { borderBottomColor: p.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="取消编辑" onPress={onCancel} style={styles.back}><ChevronLeftIcon size={20} color={p.ink2} /></Pressable>
        <Text style={[typeScale.headerTitle, { color: p.ink, flex: 1, textAlign: 'center' }]}>{project === null ? '添加项目' : '编辑项目'}</Text>
        <Pressable accessibilityRole="button" disabled={disabled || saving} onPress={() => void save()} style={styles.headAction}>
          <Text style={[typeScale.small, { color: disabled || saving ? p.ink3 : p.accent, fontWeight: '600' }]}>{saving ? '保存中…' : '保存'}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {error ? <Text accessibilityRole="alert" style={[typeScale.small, { color: p.danger }]}>{error}</Text> : null}
        <Field label="名称" value={name} onChangeText={setName} placeholder="例如 StockPro" maxLength={PROJECT_NAME_MAX} autoCapitalize="none" />
        <Field label="说明" value={description} onChangeText={setDescription} placeholder="这个项目负责什么" maxLength={PROJECT_DESCRIPTION_MAX} multiline />
        <Field label="业务地址" value={businessUrl} onChangeText={setBusinessUrl} placeholder="https://… 或局域网地址" autoCapitalize="none" autoCorrect={false}
          hint="仅接受 HTTPS；HTTP 只允许 localhost、私有网段或 .local 地址。不会自动探测可用性。" />
        {!urlCheck.ok && businessUrl.trim() !== '' ? <Text style={[typeScale.caption, { color: p.danger }]}>{urlReason(urlCheck.reason)}</Text> : null}
        <Text style={[typeScale.small, { color: p.ink2 }]}>项目目录 · {workspaceHostId && workspaceHostId !== connectedHostId ? workspaceHostId.slice(0, 8) : deviceLabel(computer)}</Text>
        <Text selectable style={[typeScale.small, { color: p.ink }]}>{workspacePath || '尚未选择目录'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}><TextButton label="逐层选择目录" disabled={!online} onPress={() => setPickingDirectory(true)} /><TextButton label="清除目录" onPress={() => { setWorkspacePath(''); setWorkspaceHostId('') }} /></View>
        <Field label="工作区上下文" value={workspaceContext} onChangeText={setWorkspaceContext} placeholder="输入来源、只读约束等；未知内容请留空" maxLength={PROJECT_CONTEXT_MAX} multiline />
        <Card><View style={{ padding: 14, gap: 10 }}>
          <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>项目会话绑定</Text>
          <Text style={[typeScale.caption, { color: p.ink3 }]}>绑定只指向当前电脑上的 Bot 或群聊。当前主机：{connectedHostId ? (team ? team.bots.length + ' 个 Bot 可用' : '等待团队数据') : '未连接'}。</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {([['none', '不绑定'], ['bot', 'Bot'], ['room', '群聊']] as const).map(([kind, label]) => (
              <Pressable key={kind} accessibilityRole="button" accessibilityState={{ selected: bindingKind === kind }}
                onPress={() => { setBindingKind(kind); setTargetId(''); setBindingChanged(true) }}
                style={[styles.choice, { backgroundColor: bindingKind === kind ? p.accent : p.hover, borderColor: p.line }]}>
                <Text style={[typeScale.small, { color: bindingKind === kind ? p.accentInk : p.ink, fontWeight: '600' }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {bindingKind !== 'none' ? targets.length > 0 ? targets.map(target => (
            <Pressable key={target.id} accessibilityRole="button" accessibilityState={{ selected: targetId === target.id && (!project?.binding || bindingChanged || project.binding.hostId === connectedHostId) }} onPress={() => { setTargetId(target.id); setBindingChanged(true) }}
              style={[styles.targetRow, { backgroundColor: targetId === target.id ? p.active : 'transparent', borderColor: p.line }]}>
              <Text style={[typeScale.settingsRow, { color: p.ink, flex: 1 }]} numberOfLines={1}>{target.name}</Text>
              <Text style={[typeScale.caption, { color: p.ink3 }]}>{deviceLabel(computer)}</Text>
            </Pressable>
          )) : <Text style={[typeScale.small, { color: p.ink3 }]}>连接主机并加载团队后才能选择目标。</Text> : null}
          {project?.binding && project.binding.hostId !== connectedHostId ? <Text style={[typeScale.caption, { color: p.danger }]}>原绑定属于主机 {project.binding.hostId}；改绑后才会保存到当前主机。</Text> : null}
        </View></Card>
        {projects.some(entry => entry.id === DATACENTER_PROJECT_ID) ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: relatedDataCenter }} onPress={() => setRelatedDataCenter(value => !value)} style={[styles.checkRow, { borderColor: p.line }]}>
            <View style={[styles.checkbox, { borderColor: relatedDataCenter ? p.accent : p.line2, backgroundColor: relatedDataCenter ? p.accent : 'transparent' }]}>
              {relatedDataCenter ? <Text style={{ color: p.accentInk, fontSize: 13, lineHeight: 16 }}>✓</Text> : null}
            </View>
            <View style={{ flex: 1 }}><Text style={[typeScale.settingsRow, { color: p.ink }]}>关联 DataCenter</Text><Text style={[typeScale.caption, { color: p.ink3 }]}>在详情中提供数据采集与发布的入口</Text></View>
          </Pressable>
        ) : null}
      </ScrollView>
      {pickingDirectory ? <DirectoryPicker initial={workspaceHostId === connectedHostId ? workspacePath : ''} onClose={() => setPickingDirectory(false)} onPick={(path, hostId) => { setWorkspacePath(path); setWorkspaceHostId(hostId); setPickingDirectory(false) }} /> : null}
    </View>
  )
}

function ProjectDetail({ project, projects, snapshot, recovery, onBack, onEdit, onOpenProject, onOpenBrowser, onPin, onDelete, connectedHostId, online, unpaired, onConnect, call, capabilities, onOpenChat, onOpenScreen, active }: {
  active: boolean
  project: ProjectRecord
  projects: ProjectRecord[]
  snapshot: ProjectsSnapshot
  recovery: ReactNode
  onBack: () => void
  onEdit: () => void
  onOpenProject: (id: string) => void
  onOpenBrowser: (project: ProjectRecord) => void
  onPin: (pinned: boolean) => void
  onDelete: () => void
  connectedHostId: string | null
  online: boolean
  unpaired: boolean
  onConnect: () => void
  call: (endpoint: string, payload?: unknown) => Promise<unknown>
  capabilities: string[]
  onOpenChat: (target: ChatTarget) => void
  onOpenScreen: (name: string, params?: Record<string, unknown>) => void
}) {
  const { p } = useTheme()
  const { team } = useTeam()
  const bindingState = projectBindingState(project, connectedHostId, online, team)
  const related = project.relatedProjectIds.map(id => projects.find(entry => entry.id === id)).filter((entry): entry is ProjectRecord => entry !== undefined)
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.detailHead, { borderBottomColor: p.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="返回上一层项目" onPress={onBack} style={styles.back}><ChevronLeftIcon size={20} color={p.ink2} /></Pressable>
        <View style={{ flex: 1, minWidth: 0 }}><Text style={[typeScale.headerTitle, { color: p.ink }]} numberOfLines={1}>{project.name}</Text><Text style={[typeScale.caption, { color: p.ink3 }]}>{bindingLabel(bindingState)}</Text></View>
        <Pressable accessibilityRole="button" onPress={onEdit} style={styles.headAction}><Text style={[typeScale.small, { color: p.accent, fontWeight: '600' }]}>编辑</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {recovery}
        <Card><View style={{ padding: 16, gap: 12 }}>
          <Text style={[typeScale.small, { color: p.ink2 }]}>{project.description || '未填写项目说明'}</Text>
          <DetailRow label="业务地址" value={projectWebsite(project) || '未配置'} />
          <DetailRow label="工作区上下文" value={project.workspaceContext || '未知（未配置）'} multiline />
          <DetailRow label="项目目录" value={project.workspacePath ? `${project.workspacePath} · 设备 ${project.workspaceHostId?.slice(0, 8)}` : '未配置'} multiline />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <TextButton label="打开网站" disabled={!projectWebsite(project)} onPress={() => onOpenBrowser(project)} primary={Boolean(projectWebsite(project))} />
            <TextButton label={project.pinned ? '取消置顶' : '置顶'} disabled={!snapshot.loaded} onPress={() => onPin(!project.pinned)} />
          </View>
          <Text style={[typeScale.caption, { color: p.ink3 }]}>应用内保留站点登录状态和缓存，切换标签后可继续浏览。登录过期时需要重新登录。</Text>
        </View></Card>
        <Card><View style={{ padding: 16, gap: 9 }}>
          <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>会话绑定</Text>
          <Text style={[typeScale.small, { color: bindingState === 'connected' ? p.green : p.ink2 }]}>{bindingLabel(bindingState)}</Text>
          <Text style={[typeScale.caption, { color: p.ink3 }]}>{project.binding ? `${project.binding.kind === 'bot' ? 'Bot' : '群聊'} · ${project.binding.targetId} · 主机 ${project.binding.hostId}` : '尚未选择 Bot 或群聊；发送与计划任务会保持禁用。'}</Text>
          {unpaired ? <TextButton label="连接电脑" onPress={onConnect} /> : null}
        </View></Card>
        <Card><View style={{ padding: 16, gap: 8 }}>
          <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>关联项目</Text>
          {related.length > 0 ? related.map(entry => (
            <Pressable key={entry.id} accessibilityRole="button" onPress={() => onOpenProject(entry.id)} style={styles.linkRow}>
              <Text style={[typeScale.settingsRow, { color: p.ink, flex: 1 }]}>{entry.name}</Text>
              <ChevronRightIcon size={16} color={p.ink3} />
            </Pressable>
          )) : <Text style={[typeScale.small, { color: p.ink3 }]}>没有关联项目。</Text>}
          {project.id !== DATACENTER_PROJECT_ID && projects.some(entry => entry.id === DATACENTER_PROJECT_ID) && !related.some(entry => entry.id === DATACENTER_PROJECT_ID) ? (
            <TextButton label="打开 DataCenter" onPress={() => onOpenProject(DATACENTER_PROJECT_ID)} />
          ) : null}
        </View></Card>
        <ProjectAccess project={project} />
        <InspectionTools active={active} project={project} team={team} connectedHostId={connectedHostId} online={online} call={call} onOpenChat={onOpenChat} onOpenScreen={onOpenScreen} />
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !snapshot.loaded }} disabled={!snapshot.loaded} onPress={onDelete} style={styles.dangerLink}>
            <Text style={[typeScale.small, { color: p.danger }]}>删除项目</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  )
}

function urlReason(reason: 'invalid' | 'unsupported-scheme' | 'embedded-credentials' | 'insecure-http'): string {
  if (reason === 'embedded-credentials') return '地址不能包含账号或密码'
  if (reason === 'insecure-http') return 'HTTP 仅允许本地或私有网段地址'
  if (reason === 'unsupported-scheme') return '只支持 http(s) 地址'
  return '地址格式无效'
}

function DetailRow({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  const { p } = useTheme()
  return (
    <View style={{ gap: 3 }}>
      <Text style={[typeScale.caption, { color: p.ink3 }]}>{label}</Text>
      <Text selectable style={[typeScale.small, { color: p.ink }]} numberOfLines={multiline ? undefined : 1}>{value}</Text>
    </View>
  )
}

function InspectionTools({ project, team, connectedHostId, online, call, onOpenChat, onOpenScreen, active }: {
  active: boolean
  project: ProjectRecord
  team: TeamState | null
  connectedHostId: string | null
  online: boolean
  call: WorkbenchCall
  onOpenChat: (target: ChatTarget) => void
  onOpenScreen: (name: string, params?: Record<string, unknown>) => void
}) {
  const { p } = useTheme()
  const [mode, setMode] = useState<'inspection' | 'subscription'>('inspection')
  const [time, setTime] = useState(DEFAULT_INSPECTION_TIME)
  const [timeZone, setTimeZone] = useState(DEFAULT_SCHEDULE_TIME_ZONE)
  const [request, setRequest] = useState('')
  const [prompt, setPrompt] = useState(() => buildDailyInspectionPrompt({ project }))
  const [promptEdited, setPromptEdited] = useState(false)
  const [marker, setMarker] = useState('【报告】')
  const [draftReady, setDraftReady] = useState(false)
  const draftKey = `dsbot.workbench.draft.${project.id}.${connectedHostId ?? 'offline'}`
  const [busy, setBusy] = useState<'send' | 'schedule' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [scheduleState, setScheduleState] = useState<ScheduleServiceState | null>(null)
  const [pending, setPending] = useState<PendingSchedule | null>(null)
  const [pendingReadBlocked, setPendingReadBlocked] = useState(true)
  const reconcileOnce = useRef<string | null>(null)
  const scopeRef = useRef({ hostId: connectedHostId, projectId: project.id })
  scopeRef.current = { hostId: connectedHostId, projectId: project.id }
  const requestId = useRef(buildInspectionRequestId(project.id))
  const session = project.binding ? resolveChatSession(team, project.binding) : null
  const sessionId = session?.ok ? session.sessionId : null
  const bindingState = projectBindingState(project, connectedHostId, online, team)
  const ready = bindingState === 'connected'

  useEffect(() => {
    requestId.current = buildInspectionRequestId(project.id)
    setMode('inspection')
    setRequest('')
    setTime(DEFAULT_INSPECTION_TIME)
    setTimeZone(DEFAULT_SCHEDULE_TIME_ZONE)
    setPrompt(buildDailyInspectionPrompt({ project }))
    setPromptEdited(false)
    setPending(null)
    setPendingReadBlocked(false)
  }, [project.id])

  useEffect(() => {
    let live = true
    setDraftReady(false)
    void Promise.all([LocalStorage.getItemAsync(draftKey), readPrefs()]).then(([raw, prefs]) => {
      if (!live) return
      const prefix = reportPrefix(prefs.reportPrefix)
      setMarker(prefix)
      const saved = raw ? JSON.parse(raw) : null
      if (saved && typeof saved.prompt === 'string' && typeof saved.time === 'string' && typeof saved.timeZone === 'string') {
        setMode(saved.mode === 'subscription' ? 'subscription' : 'inspection'); setPrompt(saved.prompt); setRequest(saved.request ?? ''); setTime(saved.time); setTimeZone(saved.timeZone); setPromptEdited(true)
      } else setPrompt(buildDailyInspectionPrompt({ project, reportPrefix: prefix }))
      setDraftReady(true)
    }).catch(() => { if (live) setError('草稿读取失败，未覆盖已存内容，请返回后重试') })
    return () => { live = false }
  }, [draftKey])

  const saveDraft = async () => {
    try { await LocalStorage.setItemAsync(draftKey, JSON.stringify({ mode, time, timeZone, request, prompt })); setNotice('草稿已保存到当前应用；已有定时任务请点“编辑”后保存。') }
    catch (e) { setError(String((e as Error).message ?? e)) }
  }

  const loadSchedules = async (): Promise<ScheduleServiceState> => {
    const state = interpretSchedulesView(await call('schedules', {}))
    setScheduleState(state)
    return state
  }
  useEffect(() => {
    let live = true
    if (ready && active) void call('schedules', {}).then(view => { if (live) setScheduleState(interpretSchedulesView(view)) }).catch(() => { if (live) setScheduleState(null) })
    return () => { live = false }
  }, [ready, active, call, project.id, connectedHostId, sessionId])
  useEffect(() => {
    let live = true
    reconcileOnce.current = null
    setPending(null)
    setPendingReadBlocked(true)
    if (connectedHostId === null) return
    void readPendingSchedule(connectedHostId, project.id).then(entry => {
      if (!live) return
      setPendingReadBlocked(false)
      if (entry !== null) {
        setPending(entry)
        setNotice('发现上次未确认的每日任务创建，正在对账。')
      }
    }).catch(() => {
      if (!live) return
      setPendingReadBlocked(true)
      setError('待确认任务状态无法读取；为避免重复创建，已暂停创建。')
    })
    return () => { live = false }
  }, [connectedHostId, project.id])

  const resetPrompt = (next: 'inspection' | 'subscription') => {
    setMode(next)
    setPromptEdited(false)
    setError(null)
    setNotice(null)
    if (next === 'inspection') setPrompt(buildDailyInspectionPrompt({ project, reportPrefix: marker }))
    else if (request.trim() !== '' && isValidScheduleTime(time) && isValidScheduleTimeZone(timeZone)) {
      setPrompt(buildDataSubscriptionPrompt({ project, request, cadence: { time, timeZone }, reportPrefix: marker }))
    } else setPrompt('')
  }

  const title = mode === 'inspection' ? inspectionScheduleTitle(project.name) : `${project.name} 数据订阅`
  const scheduleTasks = scheduleTasksForSession(scheduleState, sessionId)

  const preflight = (kind: 'send' | 'schedule'): string | null => {
    if (!ready) return bindingReason(bindingState)
    if (project.workspacePath && project.workspaceHostId !== connectedHostId) return '项目目录属于另一设备，请重新选择目录'
    if (!sessionId) return '目标会话不存在，无法发送或创建任务'
    if (kind === 'schedule' && !isValidScheduleTime(time)) return '时间格式应为 09:00 或 09:00:00'
    if (kind === 'schedule' && !isValidScheduleTimeZone(timeZone)) return '时区无效'
    if (prompt.trim() === '') return '请填写请求内容'
    return null
  }

  const send = async () => {
    const failure = preflight('send')
    if (failure !== null || sessionId === null) { setError(failure ?? '当前会话不可用'); return }
    setBusy('send'); setError(null); setNotice(null)
    try {
      const plan = buildInspectionSendPlan({ binding: project.binding, connectedHostId, team, text: prompt, requestId: requestId.current })
      if (!plan.ok) { setError(sendReason(plan.reason)); return }
      await call(plan.endpoint, plan.payload)
      requestId.current = buildInspectionRequestId(project.id)
      setNotice('巡检请求已提交，正在打开绑定会话。')
      onOpenChat({ kind: plan.chat.kind, id: plan.chat.id })
    } catch (failure) {
      setError(`提交结果未知：${String((failure as Error)?.message ?? failure)}。请检查会话，不要重复发送。`)
    } finally { setBusy(null) }
  }

  const pendingSignature = (entry: PendingSchedule): string => `${entry.hostId}:${entry.projectId}:${entry.createdAt}`
  const isCurrentScope = (hostId: string, projectId: string): boolean => scopeRef.current.hostId === hostId && scopeRef.current.projectId === projectId

  const checkPending = async (record: PendingSchedule, previousUncertain: boolean): Promise<boolean> => {
    if (!isCurrentScope(record.hostId, record.projectId)) return false
    try {
      const after = await loadSchedules()
      if (!isCurrentScope(record.hostId, record.projectId)) return false
      const match = reconciledScheduleTask(after, record.payload, record.sessionId)
      if (match !== null) {
        try {
          await clearPendingSchedule(record.hostId, record.projectId)
          if (!isCurrentScope(record.hostId, record.projectId)) return true
          setPending(null)
          setNotice(previousUncertain ? '已通过对账确认任务存在，无需再次提交。' : `已确认每日任务：${match.title ?? record.payload.title}`)
        } catch {
          if (isCurrentScope(record.hostId, record.projectId)) setNotice('任务已确认，但未能清除待确认记录；创建仍会保持锁定，重启后会再次核对。')
        }
        return true
      }
      setPending(record)
      setNotice(previousUncertain ? '提交结果未知，对账未找到任务；未自动重试，请稍后重新检查。' : '已提交，但尚未在任务列表中看到；请稍后重新检查。')
      return false
    } catch (failure) {
      if (!isCurrentScope(record.hostId, record.projectId)) return false
      setPending(record)
      setError(`结果待确认：${String((failure as Error)?.message ?? failure)}。未自动重试。`)
      return false
    }
  }

  useEffect(() => {
    if (pending === null || !ready) return
    const signature = pendingSignature(pending)
    if (reconcileOnce.current === signature) return
    reconcileOnce.current = signature
    void checkPending(pending, true)
  }, [pending, ready])

  const createSchedule = async () => {
    if (pending !== null || pendingReadBlocked) { setError('上一次提交仍在等待对账，不能重复创建。'); return }
    const failure = preflight('schedule')
    if (failure !== null || sessionId === null || connectedHostId === null) { setError(failure ?? '当前会话不可用'); return }
    const scopeHost = connectedHostId
    const scopeProject = project.id
    setBusy('schedule'); setError(null); setNotice(null)
    try {
      const state = await loadSchedules()
      if (!isCurrentScope(scopeHost, scopeProject)) return
      const plan = buildDailyInspectionSchedulePlan({ binding: project.binding, connectedHostId, team, title, prompt, time, timeZone, scheduleState: state })
      if (!plan.ok) { setError(scheduleReason(plan.reason)); return }
      const payload: ScheduleCreatePayload = plan.payload
      const existing = reconciledScheduleTask(state, payload, sessionId)
      if (existing !== null) {
        setNotice(`已存在相同任务：${existing.title ?? payload.title}；没有重复创建。`)
        return
      }
      const record: PendingSchedule = { hostId: scopeHost, projectId: scopeProject, sessionId, payload, createdAt: Date.now() }
      try {
        await writePendingSchedule(record)
      } catch {
        setError('无法保存待确认任务状态，未提交创建。')
        return
      }
      if (!isCurrentScope(scopeHost, scopeProject)) {
        await clearPendingSchedule(scopeHost, scopeProject).catch(() => {})
        return
      }
      setPending(record)
      reconcileOnce.current = pendingSignature(record)
      let uncertain = false
      try {
        await call(plan.endpoint, payload)
      } catch (failure) {
        uncertain = true
        if (isCurrentScope(scopeHost, scopeProject)) setError(String((failure as Error)?.message ?? failure))
      }
      await checkPending(record, uncertain)
    } catch (failure) {
      if (isCurrentScope(scopeHost, scopeProject)) {
        setError(`${String((failure as Error)?.message ?? failure)}。${pending === null ? '尚未提交创建请求。' : '提交结果仍待确认。'}`)
      }
    } finally { setBusy(null) }
  }

  const recheckOutcome = async () => {
    if (pending === null) return
    setBusy('schedule'); setError(null); setNotice(null)
    try { await checkPending(pending, true) } finally { setBusy(null) }
  }

  const clearOutcome = async () => {
    if (pending === null && connectedHostId === null) return
    setBusy('schedule'); setError(null)
    try {
      await clearPendingSchedule(pending?.hostId ?? connectedHostId!, pending?.projectId ?? project.id)
      setPending(null)
      setPendingReadBlocked(false)
      setNotice('已结束本次未确认的创建；不会自动重试。')
    } catch (failure) {
      setError(`无法清除待确认记录：${String((failure as Error)?.message ?? failure)}`)
    } finally { setBusy(null) }
  }
const manageTask = async (task: ScheduleTaskSummary, endpoint: 'schedule-pause' | 'schedule-delete') => {
    if (task.sessionId === null) { setError('任务没有可识别的会话，不能安全修改'); return }
    if (endpoint === 'schedule-pause' && !isTaskPausable(task)) { setError('只有运行中或已暂停的任务可以暂停或恢复'); return }
    setBusy('schedule'); setError(null)
    try {
      const active = endpoint === 'schedule-pause' ? !isTaskActive(task) : false
      await call(endpoint, { sessionId: task.sessionId, id: task.scheduleId, ...(endpoint === 'schedule-pause' ? { active } : {}) })
      await loadSchedules()
      setNotice(endpoint === 'schedule-delete' ? '任务已删除' : active ? '任务已恢复' : '任务已暂停')
    } catch (failure) { setError(String((failure as Error)?.message ?? failure)) } finally { setBusy(null) }
  }

  return (
    <Card><View style={{ padding: 16, gap: 10 }}>
      <Text style={[typeScale.rowName, { color: p.ink, fontWeight: '600' }]}>巡检与数据订阅</Text>
      <Text style={[typeScale.caption, { color: p.ink3 }]}>所有请求均为只读；缺失证据保留“未知”，不执行实盘交易或写入业务数据。</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['inspection', '每日巡检'], ['subscription', '数据订阅']] as const).map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: mode === id }} onPress={() => resetPrompt(id)} style={[styles.choice, { backgroundColor: mode === id ? p.accent : p.hover }]}>
            <Text style={[typeScale.small, { color: mode === id ? p.accentInk : p.ink, fontWeight: '600' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {mode === 'subscription' ? <Field label="订阅需求" value={request} onChangeText={setRequest} placeholder="需要核对的数据、来源和时间口径" multiline /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field label="每日时间" value={time} onChangeText={setTime} placeholder="09:00" autoCapitalize="none" /></View>
        <View style={{ flex: 1 }}><Field label="时区" value={timeZone} onChangeText={setTimeZone} placeholder={DEFAULT_SCHEDULE_TIME_ZONE} autoCapitalize="none" /></View>
      </View>
      <View style={{ alignItems: 'flex-start' }}>
        <TextButton label="重新生成提示词（替换编辑内容）" onPress={() => resetPrompt(mode)} />
      </View>
      <Field label="可编辑请求内容" value={prompt} onChangeText={text => { setPrompt(text); setPromptEdited(true) }} multiline hint={promptEdited ? '内容已手动修改' : '可直接使用生成内容，也可以按需修改'} />
      {!ready ? <Text style={[typeScale.small, { color: p.ink2 }]}>{bindingReason(bindingState)}。项目与请求可离线编辑，不会自动重发。</Text> : null}
      {error ? <Text accessibilityRole="alert" style={[typeScale.small, { color: p.danger }]}>{error}</Text> : null}
      {notice ? <Text style={[typeScale.small, { color: p.green }]}>{notice}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <TextButton label="保存草稿" disabled={!draftReady || busy !== null} onPress={() => void saveDraft()} />
        <TextButton label={busy === 'send' ? '提交中…' : '发送一次'} disabled={busy !== null || !ready} onPress={() => void send()} primary />
        <TextButton label={busy === 'schedule' ? '检查中…' : '创建每日任务'} disabled={busy !== null || !ready || pending !== null || pendingReadBlocked} onPress={() => void createSchedule()} />
        {pending !== null ? <TextButton label="重新检查" disabled={busy !== null} onPress={() => void recheckOutcome()} /> : null}
        {pending !== null ? <TextButton label="已核对，结束本次创建" disabled={busy !== null} onPress={() => void clearOutcome()} /> : null}
        {pendingReadBlocked && error !== null && connectedHostId !== null ? <TextButton label="已核对任务，清除异常记录" disabled={busy !== null} onPress={() => void clearOutcome()} /> : null}
      </View>
      <Text style={[typeScale.caption, { color: p.ink3 }]}>创建前会核对同名同内容任务；提交结果不确定时只做对账，不自动重试。</Text>
      {scheduleTasks.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={[typeScale.small, { color: p.ink, fontWeight: '600' }]}>该会话的定时任务</Text>
          {scheduleTasks.map(task => (
            <View key={task.scheduleId} style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: p.line, borderRadius: radius.input, padding: 10, gap: 6 }}>
              <Text style={[typeScale.small, { color: p.ink }]} numberOfLines={2}>{task.title ?? '未命名任务'} · {scheduleStatusLabel(task)}</Text>
              <Text style={[typeScale.caption, { color: p.ink3 }]}>{task.timing ? `每日 ${task.timing.time} ${task.timing.timeZone}` : '时间未知'}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextButton label="编辑" disabled={busy !== null} onPress={() => onOpenScreen('ScheduleEditor', { id: task.scheduleId })} />
                {scheduleCanPause(scheduleState) && isTaskPausable(task) ? <TextButton label={isTaskActive(task) ? '暂停' : '恢复'} disabled={busy !== null} onPress={() => void manageTask(task, 'schedule-pause')} /> : null}
                <TextButton label="删除" disabled={busy !== null} onPress={() => void manageTask(task, 'schedule-delete')} />
              </View>
            </View>
          ))}
        </View>
      ) : scheduleState?.state !== 'available' || scheduleState.tasks.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={[typeScale.caption, { color: p.ink3 }]}>{scheduleState === null ? '尚未读取定时任务。' : scheduleState.state !== 'available' ? scheduleUnavailableText(scheduleState) : '这里会显示该会话已创建的任务。'}</Text>
          <TextButton label="管理全部定时任务" onPress={() => onOpenScreen('Schedules', {
            ...(project.binding?.kind === 'bot' ? { botId: project.binding.targetId } : { roomId: project.binding?.targetId }),
            sessionId: sessionId ?? undefined,
          })} />
        </View>
      ) : null}
    </View></Card>
  )
}
function isTaskActive(task: { state?: string; status?: string }): boolean {
  return task.state === 'scheduled' || task.state === 'overdue' || task.status === 'active'
}

function isTaskPausable(task: { status?: string }): boolean {
  return task.status === 'active' || task.status === 'paused'
}

function bindingReason(state: ReturnType<typeof projectBindingState>): string {
  if (state === 'unbound') return '项目尚未绑定 Bot 或群聊'
  if (state === 'offline') return '主机离线或尚未连接'
  if (state === 'host-mismatch') return '绑定属于其他主机'
  return '目标会话不存在'
}

function sendReason(reason: string): string {
  if (reason === 'empty-prompt' || reason === 'invalid-request-id') return '请求内容无效'
  if (reason === 'bot-not-found' || reason === 'room-not-found') return '目标会话不存在'
  return bindingReason(reason as ReturnType<typeof projectBindingState>)
}

function scheduleReason(reason: string): string {
  if (reason === 'schedule-unavailable') return '主机侧定时任务不可用，尚未创建'
  if (reason === 'invalid-time') return '时间格式无效'
  if (reason === 'invalid-time-zone') return '时区无效'
  if (reason === 'empty-prompt' || reason === 'invalid-title') return '任务内容无效'
  if (reason === 'unsupported-target' || reason === 'unsupported-group-target') return '当前主机不支持该任务目标'
  return sendReason(reason)
}

function scheduleUnavailableText(state: ScheduleServiceState | null): string {
  if (state === null) return '尚未读取定时任务状态，不会创建任务。'
  if (state.state === 'pending') return '定时任务正在启动，请稍后再试。'
  if (state.state === 'restart-required') return '主机需要重启后才能使用定时任务。'
  if (state.state !== 'unavailable') return '定时任务状态未知，尚未创建。'
  return state.error ?? state.reason ?? '定时任务不可用，尚未创建。'
}

function ActivityScreen({ unpaired, notices, onOpenChat, onConnect, onOpenActivity, onOpenScreen }: WorkbenchScreenProps) {
  const { p } = useTheme()
  const { team, refresh } = useTeam()
  const pending = pendingItemsOf(team)
  const tasks = useMemo<BotTask[]>(() => (team?.bots ?? []).flatMap(bot => bot.tasks ?? []), [team])
  useEffect(() => { refresh?.() }, [refresh])
  const recent = [...notices].reverse().slice(0, 12)
  return (
    <View style={{ flex: 1 }}>
      <WorkbenchHeader title="动态" caption="已配对设备的报告与重要事项" action={<TextButton label="收录规则" onPress={() => onOpenScreen('NotificationsSettings')} />} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {unpaired ? <EmptyState title="尚未连接电脑" body="连接后才能读取团队动态；不会用演示数据填充列表。"
          action={<TextButton label="连接电脑" onPress={onConnect} primary />} /> : null}
        {!unpaired && pending.length === 0 && recent.length === 0 ? <EmptyState title="暂时没有新动态" body="收到通知或 Bot 需要你处理时，会出现在这里。" /> : null}
        {pending.length > 0 ? <ActivitySection title="等你处理" count={pending.length}>
          {pending.map(item => <PendingRow key={item.key} item={item} onOpen={onOpenChat} />)}
        </ActivitySection> : null}
        {recent.length > 0 ? <ActivitySection title="最近通知" count={recent.length}>
          {recent.map((entry, index) => {
            const classified = classifyNotice(entry)
            const target = classified?.target
            return (
              <Pressable key={`${entry.seq ?? index}-${entry.kind ?? 'notice'}`} accessibilityRole="button" disabled={target === undefined}
                onPress={() => { if (onOpenActivity) onOpenActivity(entry); else if (target !== undefined) onOpenChat(target) }} style={styles.linkRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[typeScale.settingsRow, { color: p.ink }]} numberOfLines={1}>{entry.title ?? entry.name ?? entry.kind ?? '通知'}</Text>
                  <Text style={[typeScale.caption, { color: p.ink3 }]}>{entry.hostName} · {entry.hostId.slice(0, 8)} · {new Date(entry.time ?? entry.receivedAt).toLocaleString()}</Text>
                  <Text style={[typeScale.small, { color: p.ink2 }]} numberOfLines={2}>{entry.text ?? '打开会话查看详情'}</Text>
                </View>
                <ChevronRightIcon size={16} color={p.ink3} />
              </Pressable>
            )
          })}
        </ActivitySection> : null}
        {tasks.length > 0 ? <ActivitySection title="后台任务" count={tasks.length}>
          {tasks.map(task => <View key={task.id} style={styles.linkRow}><Text style={[typeScale.settingsRow, { color: p.ink, flex: 1 }]}>{task.title}</Text><Text style={[typeScale.small, { color: p.ink3 }]}>{task.status}</Text></View>)}
        </ActivitySection> : null}
      </ScrollView>
    </View>
  )
}

function ActivitySection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const { p } = useTheme()
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginBottom: 6 }}>
        <Text style={[typeScale.caption, { color: p.ink3, flex: 1, fontWeight: '600' }]}>{title}</Text>
        <Text style={[typeScale.caption, { color: p.ink3 }]}>{count}</Text>
      </View>
      <Card>{children}</Card>
    </View>
  )
}

function PendingRow({ item, onOpen }: { item: PendingItem; onOpen: (target: ChatTarget) => void }) {
  const { p } = useTheme()
  const target = chatTargetOf(item)
  return (
    <Pressable accessibilityRole="button" disabled={target === null} onPress={() => { if (target !== null) onOpen(target) }} style={styles.linkRow}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[typeScale.settingsRow, { color: p.ink }]} numberOfLines={1}>{item.summary || item.kind}</Text>
        <Text style={[typeScale.caption, { color: p.ink3 }]}>{item.group === 'decide' ? '等你决定' : item.group === 'fix' ? '需要修复' : '建议'}</Text>
      </View>
      <ChevronRightIcon size={16} color={p.ink3} />
    </Pressable>
  )
}

function MineScreen({ unpaired, onConnect, onOpenScreen }: WorkbenchScreenProps) {
  const { p } = useTheme()
  const { computer, team, hello, online } = useTeam()
  const computers = useContext(ComputersCtx)
  const bots = team?.bots ?? []
  const models = team?.models ?? []
  const open = (name: string) => unpaired ? onConnect() : onOpenScreen(name)
  const value = (connected: string) => unpaired ? '需连接电脑' : connected
  return (
    <View style={{ flex: 1 }}>
      <WorkbenchHeader title="我的" caption="AI Workbench · 电脑、团队与设置" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <MineSection title="电脑">
          <MineRow label="当前电脑" value={deviceLabel(computer)} onPress={() => unpaired ? onConnect() : onOpenScreen('Computers')} />
          <MineRow label="链接状态" value={unpaired ? '需连接电脑' : online ? '已连接' : '离线'} onPress={() => unpaired ? onConnect() : onOpenScreen('Computers')} />
          <MineRow label="设备管理 / 切换" onPress={() => unpaired ? computers.add() : onOpenScreen('Computers')} />
          <MineRow label="App 密钥登录" onPress={computers.add} />
        </MineSection>
        <MineSection title="团队">
          <MineRow label="会话与归档" onPress={() => open('Conversations')} />
          <MineRow label="全部定时任务" onPress={() => open('Schedules')} />
          <MineRow label="Bot" value={value(String(bots.length))} onPress={() => open('Settings')} />
          <MineRow label="模型" value={value(String(models.length))} onPress={() => open('Providers')} />
          <MineRow label="模型服务商" value={value(hello ? '已连接主机' : '未知')} onPress={() => open('Providers')} />
          <MineRow label="连接器" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('Connectors')} />
          <MineRow label="能力" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('Capabilities')} />
          <MineRow label="Bot 配置" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('Settings')} />
        </MineSection>
        <MineSection title="设置">
          <MineRow label="应用更新" onPress={() => onOpenScreen('AppUpdate')} />
          <MineRow label="通知" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('NotificationsSettings')} />
          <MineRow label="应用设置" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('Settings')} />
          <MineRow label="关于" value={unpaired ? '需连接电脑' : undefined} onPress={() => open('About')} />
        </MineSection>
      </ScrollView>
    </View>
  )
}

function MineSection({ title, children }: { title: string; children: ReactNode }) {
  const { p } = useTheme()
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[typeScale.caption, { color: p.ink3, paddingHorizontal: 16, marginBottom: 6, fontWeight: '600' }]}>{title}</Text>
      <Card>{children}</Card>
    </View>
  )
}

function MineRow({ label, value, onPress }: { label: string; value?: string; onPress: () => void }) {
  const { p } = useTheme()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.linkRow, pressed && { backgroundColor: p.hover }]}>
      <Text style={[typeScale.settingsRow, { color: p.ink, flex: 1 }]}>{label}</Text>
      {value ? <Text style={[typeScale.small, { color: p.ink2 }]} numberOfLines={1}>{value}</Text> : null}
      <ChevronRightIcon size={16} color={p.ink3} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 28 },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: 14, marginBottom: 12, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', ...shadow(1) },
  projectRow: { marginHorizontal: 14, marginBottom: 8, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, minHeight: 96, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  empty: { marginHorizontal: 14, marginTop: 20, marginBottom: 12, padding: 24, gap: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, alignItems: 'center' },
  detailHead: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingRight: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headAction: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  form: { padding: 14, gap: 12, paddingBottom: 32 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  choice: { minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  targetRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, minHeight: 56, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  linkRow: { minHeight: 50, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(128,128,128,0.12)' },
  dangerLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18 },
})
