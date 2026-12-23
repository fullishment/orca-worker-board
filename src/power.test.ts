import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { changes, gridColumns, toView } from './view'
import * as main from './worker'

test('명령으로 끄면 아무것도 읽지 않고, 다시 켤 수 있다', async () => {
  const host = mockHost({ capabilities: ['storage:own', 'agent:read', 'settings:own', 'workspace:write'] })
  const worker = await mountWorker(main, {
    host, commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed']
  })
  await worker.command('agent-board.toggle')
  const board = await worker.request('board.get', { force: true })
  assert.equal(board.off, true)
  assert.deepEqual(board.groups, [])
  assert.deepEqual(await worker.request('chat.get', { sessions: ['x'] }), {})
  assert.equal(host.callsOf('storage.set').length, 0)
  await worker.command('agent-board.toggle')
  assert.equal(host.data().settings.enabled, true)
  await worker.deactivate()
})

test('보기 설정은 바꾼 것만 합치고 이상한 값은 버린다', async () => {
  const host = mockHost({ capabilities: ['storage:own', 'agent:read', 'settings:own', 'workspace:write'] })
  const worker = await mountWorker(main, {
    host, commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed']
  })
  await Promise.all([
    worker.request('view.set', { patch: { agents: { Codex: 'off' } }, by: 'panel' }),
    worker.request('view.set', { patch: { masters: { Claude: true } }, by: 'columns' })
  ])
  const view = await worker.request('view.get')
  assert.equal(view.rev, 2)
  assert.deepEqual([view.agents, view.masters, view.mode], [{ Codex: 'off' }, { Claude: true }, 'talk'])
  assert.deepEqual([view.layout, view.perRow, toView({ layout: 'grid', perRow: 3 }).perRow], ['side', 0, 3])
  // 자동은 가로세로를 비슷하게, 작업자가 모자라면 빈자리 없이 놓는다.
  assert.deepEqual([0, 1, 2, 4, 5, 9].map((n) => gridColumns(0, n)), [1, 1, 2, 2, 3, 3])
  assert.deepEqual([gridColumns(4, 2), gridColumns(2, 9)], [2, 2])
  assert.deepEqual([gridColumns(0, 17, 900), gridColumns(0, 9, 200), gridColumns(4, 9, 900)], [3, 1, 4])
  assert.deepEqual([toView({ showMaster: true }).masters, toView({ showMaster: true, masters: { Codex: 'off', Claude: 'show' } }).masters], [{ '*': true }, { Codex: false, Claude: true }])
  assert.deepEqual([view.showModel, toView({ showModel: false }).showModel], [true, false])
  assert.deepEqual(changes(view, { ...view, guide: true }), { guide: true })
  assert.equal(toView({ mode: 'none' }).mode, 'none')
  assert.deepEqual(toView({ fixed: 'x', mode: 3, hidden: [1, 'a'], layout: 'x', perRow: 9 }), { ...toView(null), agents: { a: 'off' } })
  assert.deepEqual(toView({ hidden: ['a'], agents: { b: 'pin', c: 'x' } }).agents, { b: 'pin' })
  await worker.deactivate()
})
