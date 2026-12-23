import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { sampleBoard } from './sample'
import { toView, type View } from './view'

const caps = ['storage:own', 'agent:read', 'settings:own', 'workspace:write'] as const
/** 워커 대신 보기 설정을 기억해 준다. */
function viewRequests() {
  let view = toView(null)
  return { 'lang.set': ({ locale }: { locale: string }) => ({ lang: locale }), 'view.get': () => view, 'view.set': ({ patch }: { patch: Partial<View> }) => (view = toView({ ...view, ...patch })) }
}

test('마스터는 켰을 때만 그린다', async () => {
  const view = await mount(panel, { locale: 'ko', host: mockHost({ capabilities: [...caps], requests: { ...viewRequests(), 'board.get': () => sampleBoard() } }) })
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  // 처음에는 설정만 보인다.
  assert.ok(has('소식 없음으로 볼 시간') && !has('장바구니 화면 수정'))
  assert.ok(has('의견 보내기') && has('https://github.com/fullishment/orca-worker-board/issues/new/choose'))
  await view.toggle({ label: '여기서 작업 내용 보기' })
  for (const text of ['장바구니 화면 수정', '확인 필요', '마스터: ']) assert.ok(has(text), text)
  for (const text of ['쇼핑몰 개편 지휘', '조용한 곳']) assert.ok(!has(text), text)

  await view.toggle({ label: 'Claude · 마스터 대화도 보기' })
  assert.ok(!has('조용한 곳'))
  await view.toggle({ label: '기타 · 마스터 대화도 보기' })
  const drawn = JSON.stringify(view.tree())
  assert.ok(drawn.indexOf('쇼핑몰 개편 지휘') > drawn.indexOf('장바구니 화면 수정'))
  assert.ok(has('조용한 곳'))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('현황판을 끄고 다시 켠다', async () => {
  const host = mockHost({
    capabilities: [...caps],
    requests: {
      ...viewRequests(),
      'board.get': () => (host.data().settings.enabled === false ? { ...sampleBoard(), off: true, groups: [] } : sampleBoard()),
      'columns.open': () => ({ opened: true })
    }
  })
  const view = await mount(panel, { locale: 'ko', host })
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.press({ text: '나눠보기 열기' })
  await view.toggle({ label: '현황판 켜기' })
  assert.equal(host.data().settings.enabled, false)
  assert.ok(has('현황판이 꺼져 있습니다') && !has('나눠보기 설정') && !has('나눠보기 열기'))
  await view.toggle({ label: '현황판 켜기' })
  assert.ok(has('나눠보기 설정'))
  await view.select({ label: '소식 없음으로 볼 시간' }, '10')
  assert.ok(!has('격자 칸 수'))
  await view.select({ label: '칸 배치' }, 'grid')
  await view.select({ label: '격자 칸 수' }, '3')
  assert.ok(has('한 줄에 3칸'))
  assert.equal(host.data().settings.quietMinutes, 10)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
