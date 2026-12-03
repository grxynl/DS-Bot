import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CommonActions, StackRouter } from '@react-navigation/routers'
import { createBackActions, handleShellBack } from './app-back.ts'

test('网页先退历史，再关闭网页、返回项目列表、首页，最后才请求退出确认', () => {
  const actions = createBackActions()
  let web = true, webHistory = 1, detail = true, tab = 'projects', confirmations = 0
  actions.register(20, () => { if (!detail) return false; detail = false; return true })
  const removeWeb = actions.register(30, () => {
    if (!web) return false
    if (webHistory > 0) webHistory--
    else web = false
    return true
  })
  const back = () => actions.handle() || handleShellBack({
    tab, homeTab: 'chat', canGoBack: false, goBack: () => assert.fail('no navigation'),
    goHome: () => { tab = 'chat' }, confirmExit: () => { confirmations++ },
  })
  assert.equal(back(), true); assert.equal(webHistory, 0); assert.equal(web, true)
  back(); assert.equal(web, false); assert.equal(detail, true)
  removeWeb(); back(); assert.equal(detail, false); assert.equal(tab, 'projects')
  back(); assert.equal(tab, 'chat'); assert.equal(confirmations, 0)
  back(); assert.equal(confirmations, 1)
})

test('弹层先关闭，卸载和重复注销不会留下拦截器', () => {
  const actions = createBackActions(), seen: string[] = []
  const low = actions.register(10, () => { seen.push('page'); return true })
  const high = actions.register(40, () => { seen.push('drawer'); return true })
  actions.handle(); assert.deepEqual(seen, ['drawer'])
  high(); high(); actions.handle(); assert.deepEqual(seen, ['drawer', 'page'])
  low(); assert.equal(actions.handle(), false)
})

test('原生子页面逐级返回，返回来源标签后才能回首页，未配对以项目为首页', () => {
  const router = StackRouter({})
  const options = { routeNames: ['Chat', 'Settings', 'Details'], routeParamList: {}, routeGetIdList: {} }
  let state = router.getInitialState(options), tab = 'mine', confirms = 0
  for (const name of ['Settings', 'Details']) state = router.getRehydratedState(router.getStateForAction(state, CommonActions.navigate(name), options)!, options)
  const back = () => handleShellBack({
    tab, homeTab: 'chat', canGoBack: state.index > 0,
    goBack: () => { state = router.getRehydratedState(router.getStateForAction(state, CommonActions.goBack(), options)!, options) },
    goHome: () => { tab = 'chat' }, confirmExit: () => { confirms++ },
  })
  back(); assert.equal(state.routes[state.index].name, 'Settings')
  back(); assert.equal(state.routes[state.index].name, 'Chat'); assert.equal(tab, 'mine')
  back(); assert.equal(tab, 'chat'); assert.equal(confirms, 0)
  back(); assert.equal(confirms, 1)
  handleShellBack({ tab: 'projects', homeTab: 'projects', canGoBack: false, goBack: () => {}, goHome: () => assert.fail('already home'), confirmExit: () => { confirms++ } })
  assert.equal(confirms, 2)
})
