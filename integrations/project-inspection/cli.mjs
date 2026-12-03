#!/usr/bin/env node
import { inspectProject, listSources, loadConfig, readEvidence } from './inspection.mjs'

const args = process.argv.slice(2)
const flag = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined }
let config
try { config = await loadConfig(flag('--config') ?? process.env.WORKBENCH_CONFIG) } catch (error) { console.error(error.code ?? 'CONFIG_LOAD_FAILED'); process.exit(1) }
const objectSchema = properties => ({ type: 'object', properties, additionalProperties: false })
const tools = [
  { name: 'workbench_projects', description: 'List configured project IDs and permitted read-only resources. No secrets.', inputSchema: objectSchema({}) },
  { name: 'workbench_inspect', description: 'Collect read-only project evidence for the current Shanghai date; unknown/unauthorized remains unknown.', inputSchema: { ...objectSchema({ project: { type: 'string' }, date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } }), required: ['project'] } },
  { name: 'workbench_read', description: 'Read a named formal API resource; never accepts arbitrary URLs, HTTP methods or commands.', inputSchema: { ...objectSchema({ project: { type: 'string' }, resource: { type: 'string' }, params: { type: 'object', additionalProperties: { type: 'string' } }, year: { type: 'integer', minimum: 2000, maximum: 2100 } }), required: ['project', 'resource'] } },
]
async function invoke(name, input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_ARGUMENTS')
  if (name === 'workbench_projects') return listSources(config)
  if (name === 'workbench_inspect') return inspectProject(config, input)
  if (name === 'workbench_read') return readEvidence(config, input)
  throw new Error('UNKNOWN_TOOL')
}
if (args.includes('--mcp')) {
  // MCP stdio uses newline-delimited JSON-RPC; logs go only to stderr.
  async function* boundedLines() {
    let pending = Buffer.alloc(0)
    for await (const chunk of process.stdin) {
      pending = Buffer.concat([pending, chunk])
      let newline
      while ((newline = pending.indexOf(10)) >= 0) {
        if (newline > 65536) { console.error('REQUEST_TOO_LARGE'); process.exitCode = 1; return }
        yield pending.subarray(0, newline).toString('utf8')
        pending = pending.subarray(newline + 1)
      }
      if (pending.length > 65536) { console.error('REQUEST_TOO_LARGE'); process.exitCode = 1; return }
    }
    if (pending.length) yield pending.toString('utf8')
  }
  for await (const line of boundedLines()) {
    if (!line.trim()) continue
    let request
    try { if (Buffer.byteLength(line) > 65536) throw new Error(); request = JSON.parse(line) } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); continue }
    if (request.id === undefined) continue
    let reply
    try {
      if (request.method === 'initialize') reply = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'workbench-inspection', version: '0.1.0' } }
      else if (request.method === 'ping') reply = {}
      else if (request.method === 'tools/list') reply = { tools }
      else if (request.method === 'tools/call') {
        try { reply = { content: [{ type: 'text', text: JSON.stringify(await invoke(request.params?.name, request.params?.arguments)) }] } }
        catch (error) { reply = { isError: true, content: [{ type: 'text', text: error.code ?? (error.message === 'UNKNOWN_TOOL' ? 'UNKNOWN_TOOL' : 'INVALID_ARGUMENTS') }] } }
      } else { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: -32601, message: 'Method not found' } }) + '\n'); continue }
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: reply }) + '\n')
    } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: -32603, message: 'Internal error' } }) + '\n') }
  }
} else {
  try {
    const result = args.includes('--list') ? listSources(config) : await inspectProject(config, { project: flag('--project') ?? 'stockpro', date: flag('--date') })
    console.log(JSON.stringify(result, null, 2))
  } catch (error) { console.error(error.code ?? 'INSPECTION_FAILED'); process.exitCode = 1 }
}
