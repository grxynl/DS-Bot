import { fork } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, delimiter, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 使用桌面 App 公开的 profile-boot 入口，独立 DSH_HOME；不启动窗口、不修改 DSH。
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const home = join(root, '.ds-bot-local')
const status = join(home, 'shell', 'background-host.json')
mkdirSync(dirname(status), { recursive: true })
const hostEnv = { ...process.env }
delete hostEnv.WORKBENCH_SSH_PASSWORD
const child = fork(join(root, 'app/src/host.mjs'), [join(root, 'app/node_modules/pnpm/bin/pnpm.cjs')], {
  cwd: join(home, 'workspace'),
  execArgv: ['--expose-internals'],
  env: { ...hostEnv, DSH_HOME: join(home, 'data'), DS_BOT_PORT: '18789', DS_BOT_APP: '1',
    WORKBENCH_MAGPIE_LOCAL_KEY: 'local-magpie',
    DS_BOT_WORKSPACE: join(home, 'workspace'), DS_BOT_UI_DIR: join(root, 'app/ui/dist'),
    PATH: join(root, '.local-tools/codex-runtime/node_modules/.bin') + delimiter + process.env.PATH,
    DSH_TELEMETRY_DISABLED: '1', DS_BOT_TELEMETRY_DISABLED: '1' },
  // 引擎可能输出 launch URL；后台启动器不保存或转发原始日志。
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
})
let ready = false
const timer = setTimeout(() => { if (!ready) { console.error('Background host startup timed out'); child.kill() } }, 120_000)
child.on('message', async message => {
  if (message?.type === 'fatal') { console.error('Background host failed to start'); return }
  if (message?.type !== 'ready') return
  ready = true; clearTimeout(timer)
  writeFileSync(status, JSON.stringify({ pid: process.pid, hostPid: child.pid, port: 18789, readyAt: new Date().toISOString() }))
  console.log('Windows team ready on loopback port 18789')
  // 一次性管理员脚本只在本机显式传入，接收内存中的认证 URL，不落盘。
  const setupIndex = process.argv.indexOf('--setup-script')
  if (setupIndex >= 0) {
    try { await (await import(pathToFileURL(resolve(process.argv[setupIndex + 1])).href)).setup({ url: message.url }) }
    catch { console.error('Host enrollment failed; team remains running') }
  }
})
child.once('exit', code => {
  clearTimeout(timer)
  try { if (JSON.parse(readFileSync(status, 'utf8')).pid === process.pid) rmSync(status, { force: true }) } catch {}
  process.exit(code ?? 1)
})
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { if (child.connected) child.send({ type: 'shutdown' }) })
