import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectWebsite } from './projects.ts'

test('旧版空地址使用已核实入口，用户自定义地址优先且不泄漏凭据', () => {
  assert.equal(projectWebsite({ id: 'stockpro', businessUrl: '' }), 'https://stock.grxynl.com/')
  assert.equal(projectWebsite({ id: 'datacenter', businessUrl: '' }), 'https://122.51.166.38:8443/')
  assert.equal(projectWebsite({ id: 'stockpro', businessUrl: 'https://private.example/site' }), 'https://private.example/site')
  assert.equal(projectWebsite({ id: 'stockpro', businessUrl: 'https://user:secret@example.com' }), '')
  assert.equal(projectWebsite({ id: 'custom', businessUrl: '' }), '')
})
