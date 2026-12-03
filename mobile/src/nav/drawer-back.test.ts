import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handleDrawerBack } from './drawer-back.ts'

test('返回关闭侧栏，不直接退出或重新打开侧栏', () => {
  let isOpen = true, closes = 0
  const close = () => { isOpen = false; closes++ }
  assert.equal(handleDrawerBack({ isOpen, close }), true)
  assert.equal(isOpen, false)
  assert.equal(handleDrawerBack({ isOpen, close }), false)
  assert.equal(closes, 1)
})
