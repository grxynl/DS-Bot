import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { inspectProject, readEvidence, validateConfig } from './inspection.mjs'

async function fixture(handler, fn) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  try { await fn(origin) } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
}
const configFor = (origin, extra = {}) => validateConfig({ timeoutMs: 200, projects: { stockpro: { kind: 'stockpro', baseUrl: origin, ...extra } } })

test('configured origins and resources reject credential URLs and arbitrary routes', async () => {
  for (const origin of ['http://example.com', 'https://user:pass@example.com', 'https://example.com/a', 'https://example.com/?token=x', 'file:///tmp/test']) {
    assert.throws(() => configFor(origin))
  }
  const config = configFor('https://example.com')
  await assert.rejects(readEvidence(config, { project: 'stockpro', resource: '../../admin' }), /UNKNOWN_RESOURCE/)
  await assert.rejects(readEvidence(config, { project: 'stockpro', resource: 'news', params: { url: 'http://attacker.test' } }), /INVALID_PARAMETERS/)
  await assert.rejects(readEvidence(config, { project: 'stockpro', resource: 'news', params: { limit: 9999 } }), /INVALID_LIMIT/)
  for (const name of ['__proto__', 'constructor', 'toString']) {
    await assert.rejects(readEvidence(config, { project: name, resource: 'news' }), /UNKNOWN_PROJECT/)
    await assert.rejects(readEvidence(config, { project: 'stockpro', resource: name }), /UNKNOWN_RESOURCE/)
  }
  assert.throws(() => validateConfig(JSON.parse('{"projects":{"__proto__":{"kind":"stockpro","baseUrl":"https://example.com"}}}')), /INVALID_PROJECT/)
})

test('real GET returns evidence with token redaction and no fabricated healthy state', async () => {
  await fixture((request, response) => {
    assert.equal(request.method, 'GET')
    assert.equal(request.url, '/api/v1/text/news?limit=5')
    assert.equal(request.headers.authorization, 'Bearer fixture-private-token')
    response.end(JSON.stringify({ code: 0, data: { token: 'fixture-private-token', password: 'do-not-output', clientSecret: 'hidden-client', private_key: 'hidden-private', note: 'token=hidden-query Bearer hidden-auth', title: 'news', source_time: '2026-12-03T08:00:00+08:00' } }))
  }, async origin => {
    const result = await readEvidence(configFor(origin, { tokenEnv: 'TEST_READ_TOKEN' }), { project: 'stockpro', resource: 'news', params: { limit: 5 } }, { env: { TEST_READ_TOKEN: 'fixture-private-token' } })
    assert.equal(result.state, 'evidence')
    assert.equal(result.businessStatus, 'unknown')
    assert.equal(result.freshness, 'unknown')
    assert.equal(result.data.data.title, 'news')
    assert.ok(!JSON.stringify(result).includes('fixture-private-token'))
    assert.ok(!JSON.stringify(result).includes('do-not-output'))
    for (const text of ['hidden-client', 'hidden-private', 'hidden-query', 'hidden-auth']) assert.ok(!JSON.stringify(result).includes(text))
  })
})

test('missing credentials, authorization errors and redirects stay unknown', async () => {
  let calls = 0
  await fixture((request, response) => { calls++; response.writeHead(request.url.includes('news') ? 302 : 401, { Location: 'https://attacker.test' }); response.end('private error') }, async origin => {
    const absent = await readEvidence(configFor(origin, { tokenEnv: 'MISSING' }), { project: 'stockpro', resource: 'news' }, { env: {} })
    assert.equal(absent.reason, 'credential_not_configured')
    assert.equal(calls, 0)
    const denied = await readEvidence(configFor(origin), { project: 'stockpro', resource: 'trading' })
    assert.equal(denied.reason, 'unauthorized')
    const redirect = await readEvidence(configFor(origin), { project: 'stockpro', resource: 'news' })
    assert.equal(redirect.reason, 'redirect_refused')
    assert.equal(calls, 2)
  })
})

test('DataCenter calendar uses the consumer credential separately from control reads', async () => {
  await fixture((request, response) => {
    const expected = request.url.includes('/calendar/') ? 'consumer-fixture' : 'control-fixture'
    assert.equal(request.headers.authorization, `Bearer ${expected}`)
    response.end(JSON.stringify({ status: 'UNKNOWN', rows: [] }))
  }, async origin => {
    const config = validateConfig({ projects: { dc: { kind: 'datacenter', baseUrl: origin, tokenEnv: 'CONTROL', resourceTokenEnv: { calendar: 'CONSUMER' } } } })
    const deps = { env: { CONTROL: 'control-fixture', CONSUMER: 'consumer-fixture' } }
    assert.equal((await readEvidence(config, { project: 'dc', resource: 'calendar', year: 2026 }, deps)).state, 'evidence')
    assert.equal((await readEvidence(config, { project: 'dc', resource: 'overview' }, deps)).state, 'evidence')
  })
})

test('timeout, malformed JSON and HTTP-200 business errors do not become evidence', async () => {
  await fixture((request, response) => {
    if (request.url.includes('news')) return
    if (request.url.includes('trading')) response.end(JSON.stringify({ code: 1, error: { message: 'secret diagnostic' } }))
    else response.end('<html>not json</html>')
  }, async origin => {
    const config = configFor(origin)
    assert.equal((await readEvidence(config, { project: 'stockpro', resource: 'news' })).reason, 'timeout')
    const failed = await readEvidence(config, { project: 'stockpro', resource: 'trading' })
    assert.equal(failed.reason, 'business_api_error')
    assert.ok(!JSON.stringify(failed).includes('secret diagnostic'))
    assert.equal((await readEvidence(config, { project: 'stockpro', resource: 'services' })).reason, 'invalid_json')
  })
})

test('bounded reads and partial aggregate preserve exact request dates', async () => {
  const urls = []
  await fixture((request, response) => {
    urls.push(request.url)
    if (request.url.includes('news')) { response.end('x'.repeat(2 * 1024 * 1024 + 1)); return }
    response.end(JSON.stringify({ code: 0, data: { status: 'fixture' } }))
  }, async origin => {
    const result = await inspectProject(configFor(origin), { project: 'stockpro', date: '2026-12-03' })
    assert.equal(result.state, 'partial')
    assert.equal(result.evidence.find(item => item.resource === 'news').reason, 'response_too_large')
    assert.ok(urls.includes('/api/v1/ops/reports/daily-trading?trade_date=2026-12-03'))
    assert.ok(urls.some(url => url.includes('start_date=2026-12-03&end_date=2026-12-03')))
  })
})

test('MCP stdio initialization and tools produce valid JSON-RPC without credential output', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'workbench-mcp-test-'))
  try {
    const configFile = join(folder, 'config.json')
    await writeFile(configFile, JSON.stringify({ projects: { stockpro: { kind: 'stockpro', baseUrl: 'https://example.com', tokenEnv: 'ABSENT_FIXTURE_TOKEN' } } }))
    const child = spawn(process.execPath, [new URL('./cli.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), '--mcp', '--config', configFile], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', chunk => { output += chunk })
    let errors = ''
    child.stderr.on('data', chunk => { errors += chunk })
    child.stdin.end([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'workbench_inspect', arguments: { project: 'stockpro', date: '2026-12-03' } } },
    ].map(row => JSON.stringify(row)).join('\n') + '\n')
    const [code] = await once(child, 'exit')
    assert.equal(code, 0, errors)
    const replies = output.trim().split('\n').map(line => JSON.parse(line))
    assert.equal(replies.length, 3)
    assert.equal(replies[0].result.protocolVersion, '2024-11-05')
    assert.equal(replies[1].result.tools.length, 3)
    const report = JSON.parse(replies[2].result.content[0].text)
    assert.equal(report.state, 'partial')
    assert.ok(report.evidence.every(row => row.reason === 'credential_not_configured'))
  } finally { await rm(folder, { recursive: true }) }
})
