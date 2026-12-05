import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { roomTitle } from '../ui/phrases.ts'

type Node = { type: unknown; props: Record<string, any> }

const source = ts.transpileModule(readFileSync(new URL('../screens/manage.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText

function screen(room: Record<string, unknown>, call = async (_name: string, _body: any): Promise<unknown> => ({}), runEffects = false) {
  const states: unknown[] = []
  const effects: (() => void)[] = []
  let mounted = false
  let cursor = 0
  const jsx = (type: unknown, props: Node['props']) => ({ type, props })
  const modules: Record<string, unknown> = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef: (initial: unknown) => {
        const index = cursor++
        if (!(index in states)) states[index] = { current: initial }
        return states[index]
      },
      useState: (initial: unknown) => {
        const index = cursor++
        if (!(index in states)) states[index] = initial
        return [states[index], (value: unknown) => { states[index] = value }]
      },
      useEffect: (effect: () => void) => { if (runEffects && !mounted) effects.push(effect) },
    },
    'react-native': { StyleSheet: { create: (styles: unknown) => styles }, Platform: { OS: 'android' } },
    '../team/context.tsx': { useTeam: () => ({ team: { rooms: [room], bots: [] }, call, computer: { hostDeviceId: 'host-1' } }) },
    '../ui/tokens.ts': { useTheme: () => ({ p: {}, dark: false }), type: {}, radius: {}, shadow: () => ({}) },
    '../ui/i18n.ts': { t: (value: string) => value },
    '../ui/phrases.ts': { roomTitle },
  }
  const exports: Record<string, any> = {}
  runInNewContext(source, { exports, require: (name: string) => modules[name] ?? {} })
  const render = (name: string, props: unknown) => {
    cursor = 0
    const tree = exports[name](props) as Node
    mounted = true
    for (const effect of effects.splice(0)) effect()
    return tree
  }
  return { render }
}

function nodes(node: unknown): Node[] {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (!node || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Node
  return [element, ...nodes(element.props.children)]
}

test('group settings opens the shared folder picker with the group and saved path', () => {
  for (const workDir of ['/work/project', 'C:\\work\\project\\', undefined]) {
    const { render } = screen({ id: 'room-1', name: 'Project', workDir })
    const visits: unknown[] = []
    const tree = render('GroupSettings', { route: { params: { roomId: 'room-1' } }, navigation: { navigate: (...args: unknown[]) => visits.push(args) } })
    const row = nodes(tree).find(node => node.props.label === 'Folder')!
    assert.ok(row)
    assert.equal(row.props.value, workDir ? 'project' : "Each Bot's own folder")
    row.props.onPress()
    assert.deepEqual(JSON.parse(JSON.stringify(visits)), [['Folder', { ...(workDir ? { current: workDir } : {}), onPick: 'room', roomId: 'room-1' }]])
  }
})

test('folder wrapper saves each target on its own device and returns only after success', async () => {
  for (const onPick of ['room', 'bot', 'team']) {
    const calls: unknown[] = []
    let back = 0
    const { render } = screen({}, async (name, body) => { calls.push([name, body]); return {} })
    const props = { route: { params: { current: '/project', onPick, roomId: onPick === 'room' ? 'r1' : undefined, botId: 'b1' } }, navigation: { goBack: () => { back++ } } }
    const browser = () => nodes(render('Folder', props)).find(node => node.props.initial === '/project')!
    browser().props.onPick('/other-device', 'host-2')
    assert.equal(calls.length, 0)
    browser().props.onPick('/project', 'host-1')
    browser().props.onPick('/project', 'host-1')
    await new Promise(setImmediate)
    const endpoint = onPick === 'room' ? 'update-room' : onPick === 'team' ? 'team-workspace' : 'update-bot'
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), [[endpoint, onPick === 'team' ? { path: '/project' } : { id: onPick === 'room' ? 'r1' : 'b1', workDir: '/project' }]])
    assert.equal(back, 1)
  }
})

test('rejected folder writes leave the page open, show the failure, and allow retry', async () => {
  let back = 0, count = 0
  const { render } = screen({}, async () => { if (++count === 1) throw new Error('Folder is not accessible'); return {} })
  const props = { route: { params: { current: '/project', onPick: 'bot', botId: 'b1' } }, navigation: { goBack: () => { back++ } } }
  const pick = () => nodes(render('Folder', props)).find(node => node.props.initial === '/project')!.props.onPick('/project', 'host-1')
  pick(); await new Promise(setImmediate)
  assert.equal(back, 0)
  assert.ok(nodes(render('Folder', props)).some(node => node.props.children === 'Folder is not accessible'))
  pick(); await new Promise(setImmediate)
  assert.equal(back, 1)
})

test('group can explicitly return to each member folder', async () => {
  const calls: unknown[] = []
  const { render } = screen({}, async (name, body) => { calls.push([name, body]); return {} })
  const tree = render('Folder', { route: { params: { onPick: 'room', roomId: 'r1' } }, navigation: { goBack() {} } })
  nodes(tree).find(node => node.props.label === '使用各 Bot 自己的目录')!.props.onPress()
  await new Promise(setImmediate)
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['update-room', { id: 'r1', workDir: '' }]])
})

test('group settings shows a root folder by its own name rather than blank', () => {
  for (const [workDir, shown] of [['/', '/'], ['C:\\', 'C:'], ['/work/project/', 'project']]) {
    const { render } = screen({ id: 'room-1', name: 'Project', workDir })
    const tree = render('GroupSettings', { route: { params: { roomId: 'room-1' } }, navigation: {} })
    assert.equal(nodes(tree).find(node => node.props.label === 'Folder')!.props.value, shown)
  }
})
