import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { buildBoard } from './board'
import { toItems } from './chat'
import { findInner, isClaudeFolder, parseInner } from './inner'
import { NOW, worktrees } from './sample'
import * as main from './worker'
import { setLang } from './i18n'

setLang('ko')

test('대화 파일에서 지시, 도구, 글을 뽑고 깨진 줄은 건너뛴다', () => {
  const line = (type: string, content: unknown) => JSON.stringify({ type, message: { content } })
  const text = [
    'e":"잘린 줄"}', line('user', '시킨 일'), line('assistant', [{ type: 'thinking', thinking: '생각' }]),
    line('assistant', [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'x', description: '시험 실행' } }]),
    line('user', [{ type: 'tool_result', tool_use_id: 'a', is_error: true, content: [{ type: 'text', text: '오류남' }] }]), line('assistant', [{ type: 'text', text: '끝' }]),
    '{"type":"assistant","mess'
  ].join('\n')
  assert.deepEqual(toItems(parseInner(text), true), [
    { role: 'user', text: '시킨 일' }, {
      role: 'tools', steps: [{ id: 'a', label: '명령 실행: 시험 실행', failed: true, input: 'x', result: '오류남' }]
    }, { role: 'assistant', text: '끝' }
  ])
})

test('파일 이름이 될 수 없는 번호는 찾지 않는다', async () => {
  assert.equal(await findInner('../../secret', []), '')
  assert.equal(isClaudeFolder('C:/Windows'), false)
})

test('끝난 내부 작업자를 겹치지 않게 더한다', () => {
  const live = worktrees.map((w) => ({
    ...w, agents: w.agents?.map((a) => ({ ...a, children: a.children?.map((c) => ({ ...c, providerId: `p-${c.id}` })) }))
  }))
  const past = ['p-c1', 'old'].map((id) => ({ id, parent: 'm', title: id, agent: '', at: NOW }))
  const [group] = buildBoard({
    worktrees: live, dispatches: [], tasks: [], seen: [], workerSessions: new Set(), readable: new Set(['p-c1']), past, now: NOW
  }).groups
  assert.deepEqual(group!.workers.map((w) => [w.id, w.session]), [['inner:p-c1', 'inner:p-c1'], ['inner:old', 'inner:old'], ['inner:p-c2', '']])
})

test('두 창이 같은 대화를 열어도 내부 작업자는 한 번만 나온다', () => {
  const child = { id: 'c', providerId: 'live', description: 'live', state: 'working' }
  const past = ['a', 'b'].flatMap((parent) => ['live', 'old'].map((id) => ({ id, parent, title: id, agent: '', at: NOW })))
  const [group] = buildBoard({
    worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'a', children: [child] }, { paneKey: 'b' }] }],
    dispatches: [], tasks: [], seen: [], workerSessions: new Set(), readable: new Set(['live']), past, now: NOW
  }).groups
  assert.deepEqual(group!.workers.map((w) => w.session), ['inner:live', 'inner:old'])
})

test('실제 내부 작업자의 대화를 읽는다', async () => {
  const worker = await mountWorker(main, { commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed'], host: mockHost({ capabilities: ['storage:own', 'agent:read', 'settings:own'] }) })
  const board = await worker.request('board.get', {})
  const inner = board.groups.flatMap((g) => g.workers).filter((w) => w.session.startsWith('inner:'))
  const started = Date.now()
  const chats = await worker.request('chat.get', { sessions: inner.slice(0, 12).map((w) => w.session), detail: true })
  console.log('내부 작업자', inner.length, '읽음', Object.keys(chats).length, `${Date.now() - started}ms`, `${JSON.stringify(chats).length}자`)
  for (const chat of Object.values(chats)) {
    assert.equal(chat.error, '')
    assert.ok(chat.items.length)
  }
  assert.equal(board.warning, '')
  await worker.deactivate()
})
