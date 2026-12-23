import { existsSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { buildBoard, closedWorkers, remember, type RawAgent } from './board'
import { comparing } from './order'
import { families, people, split, type View } from './people'
import { NOW, sampleBoard } from './sample'
import { awake } from './tidy'
import { doing, familyOf, logoOf } from './words'
import { setLang } from './i18n'

setLang('ko')

const status = (agent: Partial<RawAgent>) =>
  people(
    buildBoard({
      worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'p', orcaSessionId: 's', ...agent }] }],
      dispatches: [], tasks: [], seen: [], workerSessions: new Set(['s']), now: NOW
    }).groups[0]!
  )[0]!.status

test('실패하거나 중단된 작업자를 끝난 것으로 보이지 않게 한다', () => {
  assert.equal(status({ state: 'done', mainAgent: { state: 'done', outcome: 'success' } }), '끝남')
  assert.equal(status({ state: 'done', mainAgent: { state: 'done', outcome: 'failure' } }), '실패')
  assert.equal(status({ state: 'done', mainAgent: { state: 'done', outcome: 'interruption' } }), '중단됨')
  assert.equal(status({ state: 'cancelled' }), '중단됨')
})

test('부른 대화가 닫힌 내부 작업자는 진행 중으로 남지 않는다', () => {
  const agents = [{ paneKey: 'm', state: 'working', children: [{ id: 'c', description: 'c', state: 'working' }] }]
  const seen = remember([], [{ worktreeId: 'w', agents }], NOW)
  assert.equal(seen[0]!.state, 'working')
  assert.equal(remember(seen, [{ worktreeId: 'w', agents: [] }], NOW)[0]!.state, 'done')
})

test('내부 작업자는 대화 파일을 찾기 전후로 이름이 같고, 접히는 칸만 접기를 보인다', () => {
  const group = (readable: Set<string>, state: string) =>
    buildBoard({
      worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'm', state: 'working', children: [{ id: 'c', providerId: 'x', description: 'c', state }] }] }],
      dispatches: [], tasks: [], seen: [], workerSessions: new Set(), readable, now: NOW
    }).groups[0]!
  const id = people(group(new Set(), 'working'))[1]!.id
  assert.equal(id, people(group(new Set(['x']), 'done'))[1]!.id)
  const view = { showDone: false, expanded: new Set([id]), fixed: [], onlyFixed: false }
  const working = group(new Set(), 'working')
  assert.equal(split([working], working, view).foldable.has(id), false)
  const done = group(new Set(), 'done')
  // 일하는 작업자가 따로 있어야 끝난 칸이 접힌다.
  done.workers.push({ ...working.workers[0]!, id: '다른 작업자' })
  assert.equal(split([done], done, view).foldable.has(id), true)
})

test('에이전트 로고 파일이 실제로 있고, 모르는 에이전트는 비워 둔다', () => {
  for (const name of ['claude', 'codex', 'antigravity', 'gemini', 'grok', 'cursor', 'copilot', 'opencode']) {
    assert.ok(existsSync(logoOf(name, '')), name)
  }
  assert.equal(logoOf('fable-advisor', 'inner:x'), logoOf('claude', ''))
  assert.equal(logoOf('새것', 's'), '')
  assert.equal(doing('read_file'), '파일 읽기 중')
  assert.equal(doing('새도구'), '새도구 실행 중')
})

test('일을 마치고 닫힌 작업자도 하루 동안 보인다', () => {
  const at = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString()
  const d = (id: string, hours: number, workerState = 'succeeded') => ({
    dispatchId: 'd' + id, taskId: 't' + id, workerState,
    resource: { worktreeId: 'w', endpointIncarnation: 'structured:' + id, releaseCompletedAt: at(hours) }
  })
  const dispatches = [d('new', 1), d('new', 2), d('cut', 1, 'failed'), d('live', 1), d('run', 1, 'running'), d('old', 30), d('pin', 40)]
  const worktrees = [{ worktreeId: 'w', agents: [{ paneKey: 'p', orcaSessionId: 'live', state: 'done' }] }]
  const tasks = [{ id: 'tnew', task_title: '코덱스 검토', status: 'completed', completed_at: at(1) }]
  const closed = closedWorkers(dispatches, tasks, worktrees, NOW, new Set(['pin']))
  assert.deepEqual(closed.map((c) => c.session).sort(), ['cut', 'new', 'pin'])
  const group = buildBoard({
    worktrees, dispatches, tasks, seen: [], workerSessions: new Set(['live']), closed, agentNames: { new: 'codex' }, now: NOW
  }).groups[0]!
  const view = { showDone: false, expanded: new Set<string>(), fixed: [], onlyFixed: false }
  const row = people(group).find((p) => p.id === 'new')!
  assert.deepEqual([row.title, row.agent, row.status], ['코덱스 검토', 'Codex', '끝남'])
  assert.equal(people(group).find((p) => p.id === 'cut')!.status, '실패로 끝남')
  // 일하는 작업자가 없으면 최근 셋을 펼치고, 있으면 접는다.
  assert.equal(split([group], group, view).open.length, 3)
  group.workers[0] = { ...group.workers[0]!, state: 'working' }
  assert.equal(split([group], group, view).open.length, 1)
})

test('에이전트별로 끄면 숨기되 고정한 작업자와 알림은 남긴다', () => {
  const agents = [['a', 'codex', 'working'], ['b', 'codex', 'blocked'], ['c', 'antigravity', 'working']].map(([id, agentType, state]) => ({
    paneKey: id!, orcaSessionId: id!, agentType, state
  }))
  const group = buildBoard({
    worktrees: [{ worktreeId: 'w', agents }], dispatches: [], tasks: [], seen: [], workerSessions: new Set(['a', 'b', 'c']), now: NOW
  }).groups[0]!
  const view = { showDone: false, expanded: new Set<string>(), fixed: ['a'], onlyFixed: false, agents: { Codex: 'off' as const } }
  const { open, folded, agents: list } = split([group], group, view)
  assert.deepEqual([open.map((p) => p.id), folded.length], [['a', 'c'], 0])
  assert.deepEqual(list, [{ name: 'Antigravity', count: 1, busy: 1, active: 1, alerts: 0, failed: false, mode: undefined }, { name: 'Codex', count: 2, busy: 1, active: 1, alerts: 1, failed: false, mode: 'off' }])
  assert.equal(familyOf('Explore', ''), 'Claude')
  assert.equal(familyOf('fable-advisor', 'inner:x'), 'Claude')
})

test('에이전트 버튼은 이름을 모르거나 정리함에만 있는 작업자로 만들지 않고, 고정한 작업자로 알리지 않는다', () => {
  const w = (family: string, more = {}) => ({ family, state: 'done' as const, quiet: 0, tidied: false, fixed: false, ...more })
  const list = families([w(''), w('Claude', { tidied: true }), w('Codex', { state: 'needs', fixed: true }), w('Gemini', { state: 'failed' })], { Codex: 'off', Gemini: 'off' })
  assert.deepEqual(list.map((f) => [f.name, f.alerts, f.failed]), [['Codex', 0, false], ['Gemini', 1, true]])
})

test('에이전트별로 끝나면 숨기거나 끝나도 남긴다', () => {
  const agents = [['a', 'codex', 'done'], ['b', 'codex', 'blocked'], ['c', 'antigravity', 'done'], ['d', 'claude', 'done']].map(([id, agentType, state]) => ({
    paneKey: id!, orcaSessionId: id!, agentType, state
  }))
  const group = buildBoard({
    worktrees: [{ worktreeId: 'w', agents }], dispatches: [], tasks: [], seen: [], workerSessions: new Set(['a', 'b', 'c', 'd']), now: NOW
  }).groups[0]!
  const base = { showDone: false, expanded: new Set<string>(), fixed: [], onlyFixed: false }
  const show = (more: Partial<View>) => {
    const { open, folded } = split([group], group, { ...base, ...more })
    return [open, folded].map((list) => list.map((p) => p.id).sort().join(''))
  }
  assert.deepEqual(show({}), ['b', 'acd'])
  assert.deepEqual(show({ agents: { Codex: 'done' } }), ['b', 'cd'])
  // 끝나면 숨기기는 「끝난 작업자도 펼치기」보다 우선한다.
  assert.deepEqual(show({ agents: { Codex: 'done' }, showDone: true }), ['bcd', ''])
  assert.deepEqual(show({ agents: { Antigravity: 'pin' } }), ['bc', 'ad'])
  assert.deepEqual(show({ agents: { Antigravity: 'pin' }, onlyFixed: true }), ['c', 'abd'])
})

test('마스터와 작업자가 같은 에이전트면 버튼 하나로 묶고, 마스터도 같은 설정을 따른다', () => {
  const show = (state: string, agents: View['agents'], on = true) => {
    const child = { id: 'c', description: 'c', state: 'working', firstObservedAt: 1, observedAt: NOW }
    const group = buildBoard({
      worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'm', orcaSessionId: 'm', agentType: 'claude', state, children: [child] }, { paneKey: 'a', orcaSessionId: 'a', agentType: 'codex', state: 'working' }] }],
      dispatches: [], tasks: [], seen: [], workerSessions: new Set(['a']), now: NOW
    }).groups[0]!
    const { open, agents: list } = split([group], group, { showDone: false, expanded: new Set(), fixed: [], onlyFixed: false, masters: { Claude: on }, agents })
    assert.deepEqual(list.map((f) => [f.name, f.count, f.master?.role]), [['Claude', 1, '마스터'], ['Codex', 1, undefined]])
    return open.map((p) => p.id).sort().join('')
  }
  assert.equal(show('working', {}, false), 'ac')
  assert.equal(show('done', {}), 'acm')
  assert.equal(show('working', { Claude: 'done' }), 'acm')
  assert.equal(show('done', { Claude: 'done' }), 'ac')
  assert.equal(show('working', { Claude: 'off' }), 'a')
})

test('정리한 작업자가 다시 일하면 정리를 푼다', () => {
  const board = (state: string) => buildBoard({
    worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'p', orcaSessionId: 's', state }] }],
    dispatches: [], tasks: [], seen: [], workerSessions: new Set(['s']), now: NOW
  })
  assert.deepEqual(awake(board('done'), ['s']), [])
  assert.deepEqual(awake(board('working'), ['s', 'x']), ['s'])
})

test('안에서 부른 작업자도 다른 작업자와 같고, 부른 에이전트와 함께 켜고 꺼진다', () => {
  const child = (id: string, agentType?: string) => ({ id, description: id, agentType, state: 'working', firstObservedAt: 1, observedAt: NOW })
  const group = buildBoard({
    worktrees: [{ worktreeId: 'w', agents: [
      { paneKey: 'm', orcaSessionId: 'm', agentType: 'claude', state: 'working', children: [child('m1', 'web-fetch'), child('m2', 'Explore')] },
      { paneKey: 'x', orcaSessionId: 'x', agentType: 'codex', state: 'working', updatedAt: NOW, children: [child('x1', 'reviewer'), child('x2')] }
    ] }],
    dispatches: [], tasks: [], seen: [], workerSessions: new Set(['x']), now: NOW
  }).groups[0]!
  const team = people(group).filter((p) => !p.master)
  assert.deepEqual([...new Set(team.map((p) => p.role))], ['작업자'])
  assert.deepEqual(Object.fromEntries(team.map((p) => [p.id, p.agent])), { m1: 'Claude', m2: 'Claude', x: 'Codex', x1: 'Codex', x2: 'Codex' })
  const open = split([group], group, { showDone: false, expanded: new Set(), fixed: [], onlyFixed: false, agents: { Codex: 'off' } }).open
  assert.deepEqual(open.map((p) => p.id).sort(), ['m1', 'm2'])
})

test('대화를 숨기면 요청과 작업자가 쓴 말은 메모에서 뺀다', () => {
  const group = sampleBoard().groups[0]!
  const base = { ...group.workers[0]!, state: 'working' as const, quiet: 0, via: '', closed: false }
  const [lead, talker, doer] = people({ ...group, workers: [{ ...base, id: 'a', detail: '원인을 찾았습니다', said: true }, { ...base, id: 'b', detail: '파일 수정 중', said: false }] })
  assert.equal(lead!.fact, '')
  assert.deepEqual([talker!.note, talker!.fact], ['원인을 찾았습니다', ''])
  assert.deepEqual([doer!.note, doer!.fact], ['파일 수정 중', '파일 수정 중'])
})

test('다른 작업 공간에서 고정한 작업자는 대화를 숨겨도 작업 공간 이름이 나온다', () => {
  const { groups } = sampleBoard()
  const { open } = split(groups, groups[1], { showDone: false, expanded: new Set(), fixed: ['c1'], onlyFixed: false })
  assert.ok(open.find((p) => p.id === 'c1')!.fact.startsWith(groups[0]!.name))
})

test('작업자를 급한 순서, 오래 일한 순서, 최근 시작한 순서로 놓는다', () => {
  const rows = [
    { id: 'new', state: 'working' as const, at: 90 }, { id: 'old', state: 'working' as const, at: 10 }, { id: 'unknown', state: 'working' as const, at: 0 },
    { id: 'needs', state: 'needs' as const, at: 50 }, { id: 'failed', state: 'failed' as const, at: 60 },
    { id: 'done1', state: 'done' as const, at: 20 }, { id: 'done2', state: 'done' as const, at: 80 }
  ]
  const ids = (order: 'urgent' | 'longest' | 'newest') => [...rows].sort(comparing(order)).map((r) => r.id).join(' ')
  assert.equal(ids('urgent'), 'needs failed new old unknown done2 done1')
  assert.equal(ids('longest'), 'needs failed old new unknown done2 done1')
  assert.equal(ids('newest'), 'needs failed new old unknown done2 done1')
})
