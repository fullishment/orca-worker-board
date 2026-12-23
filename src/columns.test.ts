import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { blocks, inline, toItems } from './chat'
import { split, type View } from './people'
import { sampleBoard } from './sample'
import * as main from './worker'
import { setLang } from './i18n'

setLang('ko')

const base: View = { showDone: false, expanded: new Set(), fixed: [], onlyFixed: false }
const ids = (view: Partial<View>, at = 0) => {
  const { groups } = sampleBoard()
  const { open, folded } = split(groups, groups[at], { ...base, ...view })
  return [open.map((p) => p.id), folded.map((p) => p.id)]
}

test('마스터는 켰을 때만 나오고 끝난 작업자는 접힌다', () => {
  assert.deepEqual(ids({}), [['s2', 'c1'], ['c2', 's1']])
  assert.deepEqual(ids({ masters: { '*': true } }), [['master', 's2', 'c1'], ['c2', 's1']])
  assert.deepEqual(ids({ showDone: true }), [['s2', 'c1', 'c2', 's1'], []])
  assert.deepEqual(ids({ expanded: new Set(['s1']) }), [['s2', 'c1', 's1'], ['c2']])
  // 작업자 없이 혼자 쓰는 대화도 마스터와 함께 숨긴다.
  assert.deepEqual(ids({ showDone: true }, 1), [[], []])
})

test('고정한 작업자는 끝나도, 다른 작업 공간에서도 고정한 순서로 맨 앞에 남는다', () => {
  const fixed = ['s1', 'c1']
  assert.deepEqual(ids({ fixed }), [['s1', 'c1', 's2'], ['c2']])
  assert.deepEqual(ids({ fixed }, 1), [['s1', 'c1'], []])
  assert.deepEqual(ids({ fixed, onlyFixed: true }), [['s1', 'c1'], ['s2', 'c2']])
  assert.deepEqual(ids({ fixed, onlyFixed: true, masters: { '*': true } })[0], ['s1', 'c1', 'master'])
  // 고정한 작업자가 사라지면 평소처럼 보여 준다.
  assert.deepEqual(ids({ fixed: ['gone'], onlyFixed: true }), ids({}))
})

test('대화만 볼 때는 도구를 빼고, 상세에서는 순서대로 담는다', () => {
  const entries = [
    { kind: 'tool', name: 'Bash', detail: '시험', input: 'npm test', result: 'ok', id: 'a' },
    { kind: 'tool', name: 'Edit', state: 'failed' }, { kind: 'message', role: 'system', text: '숨김' },
    { kind: 'message', role: 'assistant', text: '끝' }
  ]
  assert.deepEqual(toItems(entries, false), [{ role: 'assistant', text: '끝' }])
  assert.deepEqual(toItems(entries, true), [
    {
      role: 'tools',
      steps: [
        { id: 'a', label: '명령 실행: 시험', failed: false, input: 'npm test', result: 'ok' },
        { id: '1', label: '파일 수정', failed: true, input: '', result: '' }
      ]
    },
    { role: 'assistant', text: '끝' }
  ])
})

test('자동 요약문은 한 줄로 줄인다', () => {
  const text = 'This session is being continued from a previous conversation that ran out of context.\n길다'
  const [item] = toItems([{ kind: 'message', role: 'user', text }], false)
  assert.ok(item?.role === 'user' && item.text.startsWith('(대화가 길어져'))
})

test('긴 대화는 지시와 최근 글을 남긴다', () => {
  const entries = ['a', 'b', 'c', 'd'].map((c) => ({
    kind: 'message', role: 'assistant', text: c.repeat(10_000), pin: c === 'a'
  }))
  assert.deepEqual(toItems(entries, false).map((i) => (i.role === 'tools' || i.role === 'gap' ? i.role : i.text[0])), ['a', 'gap', 'c', 'd'])
})

test('구분선이 있는 표만 표로 나눈다', () => {
  assert.deepEqual(blocks('| 이름 | 값 |\n|:--|--|\n| 가\\|나 | **1** |\n\n글'), [
    { type: 'table', rows: [['이름', '값'], ['가|나', '**1**']] }, { type: 'p', text: '글' }
  ])
  assert.deepEqual(blocks('```\n|a|\n|-|\n```').map((b) => b.type), ['pre'])
})

test('마크다운을 토막으로 나눈다', () => {
  assert.deepEqual(blocks('# 제목\n글\n이어짐\n\n- 하나\n  - 둘\n1. 셋\n```js\n<b>\n```\n|a|\n|b|').map((b) => [b.type, b.type === 'table' ? '' : b.text]), [
    ['h', '제목'], ['p', '글\n이어짐'], ['li', '하나'], ['li', '둘'], ['li', '셋'], ['pre', '<b>'], ['pre', '|a|\n|b|']
  ])
  assert.deepEqual(blocks('```\n안 닫힘'), [{ type: 'pre', text: '안 닫힘' }])
  assert.deepEqual(inline('가 **나** `다` [라](http://x)').map((i) => i.type), ['text', 'b', 'text', 'code', 'text'])
})

test('실제 오르카에서 대화를 읽고 모르는 대화는 거절한다', async () => {
  const worker = await mountWorker(main, { commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed'], host: mockHost({ capabilities: ['storage:own', 'agent:read', 'settings:own'] }) })
  const board = await worker.request('board.get', {})
  const session = board.groups.flatMap((g) => [...g.masters, ...g.workers]).find((p) => p.session)?.session
  const chats = await worker.request('chat.get', { sessions: ['--help', ...(session ? [session] : [])] })
  assert.deepEqual(Object.keys(chats), session ? [session] : [])
  if (session) assert.equal(chats[session]!.error, '')
  await worker.deactivate()
})
