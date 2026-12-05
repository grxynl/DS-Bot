import assert from 'node:assert/strict'
import { test } from 'node:test'
import { engineOfModel, engineOptions, modelsForEngine, modelForEngine, initialFolder, selectableFolder } from './bot-settings.ts'

const models = [
  { ref: 'magpie/group/group', name: '低价组' },
  { ref: 'magpie/apikey/gpt-6-astra', name: 'Astra' },
  { ref: 'local-codex-cli/default', name: 'CLI default', providerName: 'Codex CLI' },
  { ref: 'local-codex-cli/group/group', name: '低价组' },
]

test('execution selection separates DSH provider models from CLI models including slash IDs', () => {
  assert.equal(engineOfModel('magpie/apikey/gpt-6-astra'), 'dsh')
  assert.equal(engineOfModel('local-codex-cli/group/group'), 'local-codex-cli')
  assert.deepEqual(engineOptions(models).map(e => e.value), ['dsh', 'local-codex-cli'])
  assert.equal(modelsForEngine(models, 'dsh').length, 2)
  assert.equal(modelForEngine(models, 'local-codex-cli', 'magpie/group/group'), 'local-codex-cli/default')
  assert.equal(modelForEngine(models, 'dsh', 'magpie/apikey/gpt-6-astra'), 'magpie/apikey/gpt-6-astra')
  assert.equal(modelForEngine(models, 'local-missing', undefined), undefined)
})

test('folder picker starts in the real team workspace and cannot save a stale or failed listing', () => {
  assert.equal(initialFolder('', { team: '/workspace' }), '/workspace')
  assert.equal(initialFolder('E:\\project', { team: 'C:\\team' }), 'E:\\project')
  assert.equal(selectableFolder('/workspace', null, true), false)
  assert.equal(selectableFolder('/workspace/new', { path: '/workspace' }, true), false)
  assert.equal(selectableFolder('/workspace', { path: '/workspace' }, false), false)
  assert.equal(selectableFolder('/workspace', { path: '/workspace' }, true), true)
})
