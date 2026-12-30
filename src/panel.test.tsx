import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { countChanges, draftOf, prefsOf, samePrefs, toPrefs, withDraft, type Prefs } from './prefs'
import { sampleBoard } from './sample'
import { toView, type View } from './view'

const caps = ['storage:own', 'agent:read', 'settings:own', 'workspace:write'] as const
/** 워커 대신 보기 설정을 기억해 준다. */
function viewRequests() {
  let view = toView(null)
  let prefs: Prefs | null = null
  return {
    'prefs.get': () => prefs, 'prefs.save': (input: { prefs: Prefs }) => (prefs = input.prefs), 'lang.set': ({ locale }: { locale: string }) => ({ lang: locale }), 'view.get': () => view, 'view.set': ({ patch }: { patch: Partial<View> }) => (view = toView({ ...view, ...patch, rev: view.rev + 1 })) }
}

/** 접힌 설정 묶음을 모두 펼친다. */
async function openAll(view: { toggle(target: { label: string }): Promise<unknown> }): Promise<void> {
  for (const label of ['화면 모양', '에이전트별 보기', '함께 보여 줄 정보', '컴퓨터 알림', '끝난 작업자 · 소식 없음', '설정 저장과 불러오기']) await view.toggle({ label })
}

test('마스터는 켰을 때만 그린다', async () => {
  const view = await mount(panel, { locale: 'ko', host: mockHost({ capabilities: [...caps], requests: { ...viewRequests(), 'board.get': () => sampleBoard() } }) })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  // 처음에는 설정만 보인다.
  assert.ok(has('소식 없음으로 볼 시간') && !has('장바구니 화면 수정'))
  assert.ok(has('의견 보내기') && has('https://github.com/fullishment/orca-worker-board/issues/new/choose'))
  await view.toggle({ label: '사이드바에도 작업자 목록 보기' })
  // 적용하기 전에는 아무것도 바뀌지 않는다.
  assert.ok(!has('장바구니 화면 수정') && has('적용 (1)'))
  await view.press({ testId: 'apply-top' })
  for (const text of ['장바구니 화면 수정', '확인 필요', '마스터: ']) assert.ok(has(text), text)
  for (const text of ['쇼핑몰 개편 지휘', '조용한 곳']) assert.ok(!has(text), text)

  await view.toggle({ label: 'Claude · 마스터 대화도 보기' })
  await view.press({ testId: 'apply-top' })
  assert.ok(!has('조용한 곳'))
  await view.toggle({ label: '기타 · 마스터 대화도 보기' })
  await view.press({ testId: 'apply-top' })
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
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.press({ text: '나눠보기 열기' })
  await view.toggle({ label: '현황판 켜기' })
  assert.equal(host.data().settings.enabled, false)
  assert.ok(has('현황판이 꺼져 있습니다') && !has('에이전트별 보기') && !has('나눠보기 열기'))
  await view.toggle({ label: '현황판 켜기' })
  assert.ok(has('에이전트별 보기'))
  await openAll(view)
  await view.select({ label: '소식 없음으로 볼 시간' }, '20')
  assert.ok(!has('격자 칸 수'))
  await view.select({ label: '칸 배치' }, 'grid')
  await view.select({ label: '격자 칸 수' }, '3')
  assert.ok(has('한 줄에 3칸') && has('적용 (3)'))
  assert.equal(host.data().settings.quietMinutes, undefined)
  await view.press({ testId: 'apply-top' })
  assert.equal(host.data().settings.quietMinutes, 20)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('일한 시간을 끄고, 모양을 고르고, 직접 적는다', async () => {
  const view = await mount(panel, { locale: 'ko', host: mockHost({ capabilities: [...caps], requests: { ...viewRequests(), 'board.get': () => sampleBoard() } }) })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  assert.ok(has('시간 모양') && !has('쓸 수 있는 자리'))
  await view.select({ label: '시간 모양' }, 'custom')
  assert.ok(has('8분 24초면 「8분 24초」'))
  await view.type({ label: '직접 입력' }, '{hh}:{mm}:{ss}', { replace: true })
  assert.ok(has('8분 24초면 「00:08:24」'))
  await view.type({ label: '직접 입력' }, '일하는 중', { replace: true })
  assert.ok(has('기본 모양으로 나옵니다'))
  await view.toggle({ label: '일한 시간 보기' })
  assert.ok(!has('시간 모양'))
  assert.deepEqual([view.errors, view.warnings, view.refusals], [[], [], []])
  await view.unmount()
})

test('고친 설정은 적용할 때 바뀌고, 취소하거나 불러올 수 있다', async () => {
  const host = mockHost({ capabilities: [...caps], requests: { ...viewRequests(), 'board.get': () => sampleBoard() } })
  const view = await mount(panel, { locale: 'ko', host })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  // 바꾼 것이 없으면 적용 단추는 위에 하나만 있다.
  assert.ok(has('apply-top') && !has('apply-bottom') && has('아직 저장한 설정이 없습니다'))
  await view.select({ label: '칸 배치' }, 'grid')
  assert.ok(has('적용 (1)') && has('격자 칸 수') && has('apply-bottom') && has('그 뒤에 저장할 수 있습니다'))
  await view.press({ testId: 'cancel-bottom' })
  assert.ok(!has('적용 (1)') && !has('격자 칸 수'))

  await view.select({ label: '칸 배치' }, 'grid')
  await view.select({ label: '소식 없음으로 볼 시간' }, '20')
  await view.press({ testId: 'apply-bottom' })
  assert.equal(host.data().settings.quietMinutes, 20)
  assert.ok(has('격자 칸 수') && has('바꾼 뒤 「적용」을 누르세요'))
  await view.press({ text: '지금 설정 저장' })
  assert.ok(has('저장됨') && has('저장해 둔 설정을 쓰는 중입니다') && !has('apply-bottom'))

  await view.press({ text: '기본 설정' })
  assert.ok(has('적용 (2)') && !has('격자 칸 수'))
  assert.equal(host.data().settings.quietMinutes, 20)
  await view.press({ testId: 'apply-top' })
  assert.equal(host.data().settings.quietMinutes, 10)
  await view.press({ text: '저장한 설정' })
  await view.press({ testId: 'apply-top' })
  assert.ok(has('격자 칸 수') && has('저장됨'))
  assert.equal(host.data().settings.quietMinutes, 20)
  assert.deepEqual([view.errors, view.warnings, view.refusals], [[], [], []])
  await view.unmount()
})

test('컴퓨터 알림을 고르고 시험한다', async () => {
  const requests = viewRequests()
  const view = await mount(panel, { locale: 'ko', host: mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard(), 'alert.test': () => ({ delivered: false }) } }) })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.press({ text: '알림 시험' })
  assert.ok(has('알림이 뜨지 않았습니다'))
  await view.toggle({ label: '마스터도 알리기' })
  assert.ok(has('바꿈 · 확인 필요 · 실패 · 마스터도') && has('작업 완료와 확인 필요를 끄세요'))
  await view.select({ label: '알릴 때' }, 'none')
  assert.ok(!has('알림 시험') && has('적용 (1)') && has('바꿈 · 끄기') && !has('바꿈 · 모두 기본'))
  await view.press({ testId: 'apply-top' })
  assert.equal(requests['view.get']().alerts, 'none')
  assert.deepEqual([view.errors, view.warnings, view.refusals], [[], [], []])
  await view.unmount()
})

test('대화를 숨기는 설정을 고른다', async () => {
  const requests = viewRequests()
  const view = await mount(panel, { locale: 'ko', host: mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard() } }) })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  assert.ok(!has('작은 칸으로'))
  await view.select({ label: '작업자 순서' }, 'longest')
  await view.press({ testId: 'apply-top' })
  assert.equal(requests['view.get']().order, 'longest')
  await view.select({ label: '사용량 표시' }, 'used')
  await view.press({ testId: 'apply-top' })
  assert.equal(requests['view.get']().usageAs, 'used')
  await view.post('board.changed', { ...sampleBoard(), usage: [{ family: 'Claude', limits: [{ window: 300, left: 74, resets: 0 }] }] })
  assert.ok(has('Claude · 5시간 26%') && has('쓴 사용량'))
  await view.select({ label: '대화 내용' }, 'none')
  assert.ok(has('작은 칸으로') && has('적용 (1)') && !has('영어 안내문 보기'))
  await view.press({ testId: 'apply-top' })
  assert.equal(requests['view.get']().mode, 'none')
  await view.unmount()
})

test('적용하지 못하면 초안을 남기고 알린다', async () => {
  let isBroken = true
  const requests = viewRequests()
  const host = mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard(), 'view.set': (input: { patch: Partial<View> }) => {
    if (isBroken) throw new Error('막힘')
    return requests['view.set'](input)
  } } })
  const view = await mount(panel, { locale: 'ko', host })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.select({ label: '칸 배치' }, 'down')
  await view.press({ testId: 'apply-top' })
  assert.ok(has('다 적용하지 못했습니다') && has('적용 (1)'))
  // 현황을 새로 읽어도 알림은 남는다.
  await view.post('board.changed', sampleBoard())
  assert.ok(has('다 적용하지 못했습니다'))
  isBroken = false
  await view.press({ testId: 'apply-top' })
  assert.ok(!has('다 적용하지 못했습니다') && !has('적용 (1)'))
  await view.unmount()
})

test('적용할 때 나눠보기가 그 사이 바꾼 설정을 따르고, 실패하면 남은 것만 다시 적용한다', async () => {
  const requests = viewRequests()
  const host = mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard() } })
  const view = await mount(panel, { locale: 'ko', host })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.select({ label: '칸 배치' }, 'down')
  // 나눠보기에서 다른 설정을 바꿨다.
  const other = requests['view.set']({ patch: { showModel: false } })
  await view.post('view.changed', { view: other, by: 'columns' })
  // 늦게 온 예전 설정은 쓰지 않는다.
  await view.post('view.changed', { view: toView({ guide: true }), by: 'columns' })
  assert.ok(has('적용 (1)'))
  await view.press({ testId: 'apply-top' })
  const now = requests['view.get']()
  assert.deepEqual([now.layout, now.showModel, now.guide], ['down', false, false])
  await view.unmount()
})

test('초안은 고친 것만 담아, 그 사이 다른 화면에서 바꾼 것을 덮지 않는다', () => {
  const now = prefsOf(toView({ agents: { Codex: 'done' } }), 5, 3, false)
  const draft = draftOf(now, { ...now, view: { ...now.view, agents: { Claude: 'pin' } } })
  assert.deepEqual(draft, { 'agents:Codex': null, 'agents:Claude': 'pin' })
  const later = prefsOf(toView({ layout: 'down', agents: { Codex: 'done', Gemini: 'off' } }), 5, 3, false)
  const next = withDraft(later, draft)
  assert.deepEqual([next.view.layout, next.view.agents], ['down', { Claude: 'pin', Gemini: 'off' }])
  // 켰다가 다시 끈 것은 바뀐 것으로 세지 않는다.
  assert.equal(countChanges(now, { ...now, view: { ...now.view, masters: { Claude: false }, perRow: 3, timeText: 'x' } }), 0)
})

test('되돌렸거나 이미 같아진 것은 초안에 남지 않는다', async () => {
  const now = prefsOf(toView(null), 5, 3, false)
  const at = (patch: Partial<View>) => ({ ...now, view: { ...now.view, ...patch } })
  assert.deepEqual(draftOf(now, at({ masters: { Claude: false }, perRow: 3, timeText: 'x' })), {})
  // 모든 마스터를 켜 둔 예전 설정에서 기본 설정으로 가면 모두 꺼진다.
  const old = at({ masters: { '*': true, Claude: true } })
  assert.deepEqual(withDraft(old, draftOf(old, now)).view.masters, {})

  const requests = viewRequests()
  const host = mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard() } })
  const view = await mount(panel, { locale: 'ko', host })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.select({ label: '칸 배치' }, 'down')
  // 나눠보기에서 같은 것으로 바꿨다가 다시 다른 것으로 바꾼다.
  await view.post('view.changed', { view: requests['view.set']({ patch: { layout: 'down' } }), by: 'columns' })
  assert.ok(!has('적용 (1)'))
  await view.post('view.changed', { view: requests['view.set']({ patch: { layout: 'side' } }), by: 'columns' })
  assert.ok(!has('적용 (1)'))
  await view.unmount()
})

test('적용하는 사이에 고친 것은 지우지 않는다', async () => {
  const requests = viewRequests()
  let go = () => {}
  const gate = new Promise<void>((done) => { go = done })
  const host = mockHost({ capabilities: [...caps], requests: { ...requests, 'board.get': () => sampleBoard(), 'view.set': async (input: { patch: Partial<View> }) => {
    await gate
    return requests['view.set'](input)
  } } })
  const view = await mount(panel, { locale: 'ko', host })
  await openAll(view)
  const has = (text: string) => JSON.stringify(view.tree()).includes(text)
  await view.select({ label: '칸 배치' }, 'down')
  const pressed = view.press({ testId: 'apply-top' })
  // 응답을 막아 둔 동안에는 화면이 잠잠해지지 않으므로, 고르기를 기다리지 않는다.
  const picked = view.select({ label: '소식 없음으로 볼 시간' }, '20')
  await new Promise((done) => setTimeout(done, 50))
  const isMidway = has('적용 (2)')
  go()
  await Promise.all([pressed, picked])
  assert.ok(isMidway)
  assert.equal(requests['view.get']().layout, 'down')
  assert.equal(host.data().settings.quietMinutes, undefined)
  assert.ok(has('적용 (1)'))
  await view.unmount()
})

test('저장한 설정에는 고정한 작업자를 담지 않고, 이상한 값은 고친다', () => {
  const view = toView({ fixed: ['a'], chosen: 'w', agents: { Codex: 'done', Claude: 'pin' } })
  const mine = prefsOf(view, 5, 3, false)
  assert.ok(!('fixed' in mine.view) && !('chosen' in mine.view))
  assert.ok(samePrefs(mine, prefsOf({ ...view, agents: { Claude: 'pin', Codex: 'done' } }, 5, 3, false)))
  assert.equal(toPrefs(null), null)
  assert.deepEqual([toPrefs({ quietMinutes: 9e9, autoTidyHours: 7 })!.quietMinutes, toPrefs({ autoTidyHours: 7 })!.autoTidyHours], [10, 3])
})
