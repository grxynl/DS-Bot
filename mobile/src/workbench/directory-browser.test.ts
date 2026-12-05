import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { initialFolder, selectableFolder } from './bot-settings.ts'

type Node = { type: unknown; props: Record<string, any> }
const source = ts.transpileModule(readFileSync(new URL('./DirectoryPicker.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
const nodes = (node: any): Node[] => Array.isArray(node) ? node.flatMap(nodes) : node?.props ? [node, ...nodes(node.props.children)] : []
function harness(call: (name: string, body?: any) => Promise<any>, initial = '') {
  const state: any[] = [], effects: { deps: any[]; cleanup?: () => void }[] = []
  let cursor = 0, ec = 0
  let pending: (() => void)[] = []
  const picked: string[] = []
  const exports: Record<string, any> = {}
  const modules: Record<string, any> = {
    react: {
      useRef: (value: any) => { const i = cursor++; return state[i] ??= { current: value } },
      useState: (value: any) => { const i = cursor++; if (!(i in state)) state[i] = value; return [state[i], (next: any) => { state[i] = typeof next === 'function' ? next(state[i]) : next }] },
      useEffect: (fn: () => any, deps: any[]) => { const i = ec++; if (!effects[i] || deps.some((v, j) => v !== effects[i].deps[j])) { effects[i]?.cleanup?.(); effects[i] = { deps }; pending.push(() => { effects[i].cleanup = fn() }) } },
    },
    'react/jsx-runtime': { jsx: (type: any, props: any) => ({ type, props }), jsxs: (type: any, props: any) => ({ type, props }) },
    'react-native': {},
    '../team/context.tsx': { useTeam: () => ({ call, online: true, computer: { hostDeviceId: 'h1' } }) },
    '../ui/tokens.ts': { useTheme: () => ({ p: {} }), type: {} },
    './device-label.ts': { deviceLabel: () => 'Test device' },
    './bot-settings.ts': { initialFolder, selectableFolder },
  }
  runInNewContext(source, { exports, require: (name: string) => modules[name] ?? {} })
  const render = () => { cursor = 0; ec = 0; const tree = exports.DirectoryBrowser({ initial, onPick: (path: string) => picked.push(path) }); const jobs = pending; pending = []; jobs.forEach(job => job()); return nodes(tree) }
  const settle = async () => { for (let i = 0; i < 3; i++) { render(); await new Promise(setImmediate) } return render() }
  const press = (text: string) => { const tree = render(); const button = tree.find(n => n.props.onPress && nodes(n).some(child => child.props.children === text)); assert.ok(button, text); button.props.onPress() }
  return { render, settle, press, picked }
}

test('directory starts at workspace, follows crumbs and saves the resolved host path', async () => {
  const asked: string[] = []
  const h = harness(async (name, body) => {
    if (name === 'folders') return { team: '/workspace', folders: [] }
    asked.push(body.path)
    return { path: body.path === '/workspace/projects' ? '/real/projects' : body.path, crumbs: [{ path: '/' }, { path: '/workspace' }], entries: [{ name: 'projects', path: '/workspace/projects' }] }
  })
  await h.settle(); h.press('▸ projects'); await h.settle(); h.press('使用此目录')
  assert.deepEqual(asked, ['/workspace', '/workspace/projects'])
  assert.deepEqual(h.picked, ['/real/projects'])
})

test('late replies and failures cannot replace a newer directory, failed paths cannot be saved', async () => {
  const replies: { resolve: (value: any) => void; reject: (e: Error) => void }[] = []
  const h = harness(async name => name === 'folders' ? { team: '/workspace', folders: [{ title: 'Next', path: '/next' }] } : new Promise((resolve, reject) => replies.push({ resolve, reject })))
  await h.settle(); h.press('Next'); await h.settle()
  replies[1].resolve({ path: '/next', entries: [] }); await h.settle()
  replies[0].resolve({ path: '/stale', entries: [{ name: 'stale', path: '/stale' }] }); await h.settle()
  h.press('使用此目录'); assert.deepEqual(h.picked, ['/next'])
  h.press('Next'); await h.settle(); replies[2].reject(new Error('Unavailable')); const tree = await h.settle()
  assert.ok(tree.some(n => n.props.children === 'Unavailable'))
  const use = tree.find(n => n.props.onPress && nodes(n).some(c => c.props.children === '使用此目录'))!
  assert.equal(use.props.disabled, true); use.props.onPress(); assert.deepEqual(h.picked, ['/next'])
  h.press('Next'); await h.settle(); replies[3].resolve({ path: '/next', entries: [] }); await h.settle(); h.press('使用此目录')
  assert.equal(h.picked.length, 2)
})
