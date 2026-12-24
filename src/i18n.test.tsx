import { assert, mockHost, mount, mountWorker, test } from 'orca/testing'
import { currentLang, langOf, setLang } from './i18n'
import * as panel from './panel'
import { people } from './people'
import { englishBoard, sampleBoard } from './sample'
import { toView, type View } from './view'
import * as main from './worker'

const caps = ['storage:own', 'agent:read', 'settings:own', 'workspace:write'] as const
const korean = /[가-힣]+/g

/** 접힌 설정 묶음을 모두 펼친다. */
async function openAll(view: { toggle(target: { label: string }): Promise<unknown> }): Promise<void> {
  for (const label of ['Look', 'Agents', 'Details to show', 'Desktop notifications', 'Finished · no activity', 'Save and load settings']) await view.toggle({ label })
}

test('한국어가 아니면 영어로 보여 준다', () => {
  assert.deepEqual(['ko', 'ko-KR', 'en-US', 'ja', 'kok-IN', ''].map(langOf), ['ko', 'ko', 'en', 'en', 'en', 'en'])
})

test('영어 화면에는 플러그인이 쓴 한글이 남지 않는다', async () => {
  let view = toView(null)
  let locale = ''
  const host = mockHost({
    capabilities: [...caps],
    requests: {
      'lang.set': (input: { locale: string }) => ({ lang: (locale = input.locale) }),
      'view.get': () => view,
      'view.set': ({ patch }: { patch: Partial<View> }) => (view = toView({ ...view, ...patch })),
      'board.get': () => (host.data().settings.enabled === false ? { ...englishBoard(), off: true, groups: [] } : englishBoard())
    }
  })
  const drawn = await mount(panel, { locale: 'en-US', host })
  await openAll(drawn)
  const isEnglish = () => assert.deepEqual(JSON.stringify(drawn.tree()).match(korean), null)
  assert.equal(locale, 'en-US')
  await drawn.toggle({ label: 'List workers in this sidebar too' })
  isEnglish()
  await drawn.toggle({ label: 'Claude · Show the coordinator chat too' })
  await drawn.toggle({ label: 'Other · Show the coordinator chat too' })
  await drawn.select({ label: 'Layout' }, 'grid')
  await drawn.select({ label: /^Codex/ }, 'off')
  isEnglish()
  await drawn.toggle({ label: 'Board on' })
  isEnglish()
  assert.deepEqual(drawn.errors, [])
  await drawn.unmount()
  assert.deepEqual(JSON.stringify(englishBoard().groups.flatMap(people)).match(korean), null)
  assert.ok(JSON.stringify(sampleBoard().groups.flatMap(people)).includes('진행 중'))
})

test('워커는 화면이 알려 준 말로 답하고 다음에도 기억한다', async () => {
  const host = mockHost({ capabilities: [...caps] })
  const options = { host, commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed'] }
  setLang('en')
  const worker = await mountWorker(main, options)
  assert.equal((await worker.request('lang.set', { locale: 'ko-KR' })).lang, 'ko')
  assert.equal(await worker.command('agent-board.toggle'), '작업자 현황판을 껐습니다')
  await worker.deactivate()
  setLang('en')
  const next = await mountWorker(main, options)
  assert.equal(await next.command('agent-board.toggle'), '작업자 현황판을 켰습니다')
  assert.equal(currentLang(), 'ko')
  await next.request('lang.set', { locale: 'en-US' })
  assert.equal(await next.command('agent-board.toggle'), 'Worker Board is off')
  await next.deactivate()
})
