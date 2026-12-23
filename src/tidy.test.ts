import { assert, test } from 'orca/testing'
import { buildBoard, type RawDispatch } from './board'
import { split } from './people'
import { NOW, sampleBoard } from './sample'
import { applyTidy, moveTidy, type Tidy } from './tidy'

const HOUR = 3_600_000
const none: Tidy = { hidden: [], kept: [], fixed: [], hours: 0 }
const tidied = (tidy: Partial<Tidy>, now = NOW) =>
  applyTidy(sampleBoard(), { ...none, ...tidy }, now).groups[0]!.workers.filter((w) => w.tidied).map((w) => w.session || w.id)

test('끝난 작업자만 정리하고 고정한 작업자는 남긴다', () => {
  assert.deepEqual(tidied({}), [])
  // s2 는 확인 필요, c1 은 진행 중이라 정리하라고 해도 남는다.
  assert.deepEqual(tidied({ hidden: ['s1', 's2', 'c1'] }), ['s1'])
  assert.deepEqual(tidied({ hidden: ['s1'], fixed: ['s1'] }), [])
})

test('자동 정리는 시간이 지난 끝난 작업자만, 되돌린 것은 빼고 한다', () => {
  assert.deepEqual(tidied({ hours: 3 }), [])
  assert.deepEqual(tidied({ hours: 3 }, NOW + 4 * HOUR), ['c2', 's1'])
  assert.deepEqual(tidied({ hours: 3, kept: ['c2'] }, NOW + 4 * HOUR), ['s1'])
  // 에이전트를 고정하면 자동으로는 치우지 않고 직접 정리할 수는 있다.
  assert.deepEqual(tidied({ hours: 3, agents: { Claude: 'pin', Codex: 'pin', Antigravity: 'pin' } }, NOW + 4 * HOUR), [])
  assert.deepEqual(tidied({ hidden: ['s1'], agents: { Claude: 'pin', Codex: 'pin', Antigravity: 'pin' } }), ['s1'])
  assert.deepEqual(tidied({ hours: 0 }, NOW + 400 * HOUR), [])
})

test('정리와 되돌리기는 서로를 지운다', () => {
  const hidden = moveTidy({ hidden: ['a'], kept: ['b'] }, ['b'], true)
  assert.deepEqual(hidden, { hidden: ['a', 'b'], kept: [] })
  assert.deepEqual(moveTidy(hidden, ['a'], false), { hidden: ['b'], kept: ['a'] })
})

test('정리한 작업자는 끝난 작업자를 모두 펼쳐도 정리함에 있다', () => {
  const { groups } = applyTidy(sampleBoard(), { ...none, hidden: ['s1'] }, NOW)
  const view = { showDone: true, expanded: new Set<string>(), fixed: [], onlyFixed: false }
  const { open, tidied: box } = split(groups, groups[0], view)
  assert.deepEqual([open.map((p) => p.id), box.map((p) => p.id)], [['s2', 'c1', 'c2'], ['s1']])
})

test('보고까지 끝난 자기 대화만 닫을 수 있다', () => {
  const closable = (state: string, workerState: string, owner = 'd', ownershipState = 'owned') => {
    const dispatch: RawDispatch = {
      dispatchId: 'd', taskId: 't', workerState,
      resource: { worktreeId: 'w', endpointIncarnation: 'structured:s', ownershipState, ownerDispatchId: owner }
    }
    return buildBoard({
      worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'p', orcaSessionId: 's', state }] }],
      dispatches: [dispatch], tasks: [], seen: [], workerSessions: new Set(['s']), now: NOW
    }).groups[0]!.workers[0]!.closable
  }
  assert.equal(closable('done', 'succeeded'), 'd')
  assert.equal(closable('working', 'succeeded'), '')
  assert.equal(closable('done', 'ready'), '')
  assert.equal(closable('done', 'succeeded', 'other'), '')
  assert.equal(closable('done', 'succeeded', 'd', 'external'), '')
})
