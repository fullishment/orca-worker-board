import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { alertsOf, toKnown, type Known } from './alerts'
import { setLang } from './i18n'
import type { Board, Master, WorkerRow } from './protocol'
import { NOW } from './sample'
import * as main from './worker'

const MIN = 60_000
const row = (id: string, state: WorkerRow['state'], more: Partial<WorkerRow> = {}): WorkerRow =>
  ({ id, session: id, title: `일 ${id}`, state, detail: '', agent: 'codex', via: '', at: NOW, quiet: 0, ...more })
const boardOf = (workers: WorkerRow[], warning = ''): Board => ({
  groups: [{ id: 'g', name: '쇼핑몰', repo: '', masters: [], workers, jobs: [], jobTotal: 0 }],
  counts: { needs: 0, working: 0, done: 0 }, warning, at: NOW
})
const chat = (id: string, state: Master['state'], more: Partial<Master> = {}): Master =>
  ({ id, session: id, title: `대화 ${id}`, agent: 'claude', state, awaiting: false, over: state === 'done', request: '요청', report: '', at: NOW, ...more })
const chats = (masters: Master[], warning = ''): Board => {
  const board = boardOf([], warning)
  board.groups[0]!.masters = masters
  return board
}
const none: Known = { trouble: [], busy: [] }

test('새로 막히거나 실패한 작업자만 한 번 알린다', () => {
  setLang('ko')
  const stuck = boardOf([row('a', 'needs')])
  // 처음 볼 때는 외우기만 한다.
  const first = alertsOf(stuck, null, 'trouble')
  assert.deepEqual([first.alerts, first.known], [[], { trouble: ['a:needs'], busy: ['g'], masters: {} }])
  assert.deepEqual(alertsOf(stuck, first.known, 'trouble').alerts, [])
  assert.deepEqual(alertsOf(stuck, none, 'trouble').alerts, [{ title: 'Codex · 확인 필요', body: '일 a\n쇼핑몰' }])
  // 풀렸다가 다시 막히면 또 알린다. 막혔다가 실패한 것도 새 일이다.
  const freed = alertsOf(boardOf([row('a', 'working')]), first.known, 'trouble').known
  assert.equal(alertsOf(stuck, freed, 'trouble').alerts.length, 1)
  assert.equal(alertsOf(boardOf([row('a', 'failed')]), first.known, 'trouble').alerts[0]!.title, 'Codex · 실패')
  // 실패한 대화가 닫혀도 같은 일이다.
  assert.deepEqual(alertsOf(boardOf([row('a', 'done', { failed: true, closed: true })]), { trouble: ['a:failed'], busy: [] }, 'all').alerts, [])
})

test('여럿이면 하나로 묶고, 오래된 일과 끈 동안의 일은 알리지 않는다', () => {
  const many = alertsOf(boardOf(['a', 'b', 'c', 'd'].map((id) => row(id, 'failed'))), none, 'trouble').alerts
  assert.deepEqual([many.length, many[0]!.title, many[0]!.body.split('\n').at(-1)], [1, '살펴볼 작업자 4명', '그 밖에 1명'])
  assert.deepEqual(alertsOf(boardOf([row('a', 'failed', { at: NOW - 11 * MIN })]), none, 'trouble').alerts, [])
  const off = alertsOf(boardOf([row('a', 'failed')]), none, 'none')
  assert.deepEqual([off.alerts, off.known.trouble], [[], ['a:failed']])
})

test('모두 끝난 것은 골랐을 때만, 마지막 작업자가 끝나면 알린다', () => {
  const busy: Known = { trouble: [], busy: ['g'] }
  const over = boardOf([row('a', 'done'), row('b', 'done')])
  assert.deepEqual(alertsOf(over, busy, 'trouble').alerts, [])
  assert.deepEqual(alertsOf(over, busy, 'all').alerts, [{ title: '작업자가 모두 끝났습니다', body: '쇼핑몰' }])
  assert.deepEqual(alertsOf(over, none, 'all').alerts, [])
  assert.deepEqual(alertsOf(boardOf([row('a', 'done'), row('b', 'working')]), busy, 'all').alerts, [])
})

test('실패가 섞였으면 함께 적고, 실패뿐이면 끝났다고 하지 않는다', () => {
  const busy: Known = { trouble: ['b:failed'], busy: ['g'] }
  assert.equal(alertsOf(boardOf([row('a', 'done'), row('b', 'failed')]), busy, 'all').alerts[0]!.body, '쇼핑몰 (실패 1명)')
  assert.deepEqual(alertsOf(boardOf([row('b', 'failed')]), busy, 'all').alerts, [])
  // 목록에서 사라진 내부 작업자
  const gone = boardOf([])
  gone.groups[0]!.jobs = [{ id: 'j', title: '일', state: 'done', result: '', at: NOW }]
  assert.equal(alertsOf(gone, busy, 'all').alerts.length, 1)
  assert.equal(alertsOf(boardOf([row('a', 'failed', { agent: '' })]), none, 'trouble').alerts[0]!.title, '실패')
})

test('일부를 못 읽은 동안에는 알린 것을 잊지 않는다', () => {
  const known: Known = { trouble: ['a:needs'], busy: ['g'], masters: { m: 'busy:x' } }
  const cut = alertsOf(boardOf([], '못 읽음'), known, 'all')
  assert.deepEqual(cut, { known, alerts: [] })
  assert.deepEqual([toKnown(null), toKnown({ trouble: 1 }), toKnown(known)], [null, null, known])
})

test('마스터가 답을 마쳤거나 기다리면 골랐을 때만 한 번 알린다', () => {
  const seen = (m: Master, at = none) => alertsOf(chats([m]), at, 'trouble', true).known
  const told = (m: Master, at: Known, on = true) => alertsOf(chats([m]), at, 'trouble', on).alerts.map((a) => a.title)
  const busy = seen(chat('a', 'working'))
  assert.deepEqual(alertsOf(chats([chat('a', 'done')]), busy, 'trouble', true).alerts, [{ title: 'Claude · 답을 마쳤습니다', body: '대화 a\n쇼핑몰' }])
  assert.deepEqual([told(chat('a', 'done'), busy, false), told(chat('a', 'needs'), busy), told(chat('a', 'failed'), busy)], [[], ['Claude · 확인 필요'], ['Claude · 실패']])
  assert.deepEqual(alertsOf(chats([chat('a', 'done')]), busy, 'none', true).alerts, [])
  // 같은 일은 한 번만. 요청이 바뀌었으면 일하는 모습을 못 보았어도 알린다.
  const done = seen(chat('a', 'done'), busy)
  assert.deepEqual([told(chat('a', 'done'), done), told(chat('a', 'done', { at: NOW - 1 }), done), told(chat('a', 'done', { request: '다음' }), done).length], [[], [], 1])
  // 사용자가 멈춘 것, 한참 지난 것, 막 나타난 끝난 대화, 처음 외울 때는 알리지 않는다.
  assert.deepEqual([
    told(chat('a', 'done', { over: false }), busy), told(chat('a', 'done', { at: NOW - 11 * MIN }), busy), told(chat('b', 'done'), busy), told(chat('a', 'done'), none)
  ], [[], [], [], []])
  // 안에서 부른 작업자를 기다리는 동안은 아니고, 명령만 돌고 있으면 마친 것이다. 명령까지 끝나도 다시 알리지 않는다.
  assert.deepEqual(told(chat('a', 'working', { awaiting: true, over: false }), busy), [])
  const rest = chat('a', 'working', { awaiting: true, over: true, at: NOW - 60 * MIN })
  assert.deepEqual([told(rest, busy).length, told(chat('a', 'done'), seen(rest, busy))], [1, []])
  // 같은 자리에 예전 대화를 다시 열었을 때
  assert.deepEqual(told(chat('a', 'done', { session: '다른 대화', request: '예전' }), busy), [])
  // 자리만 옮긴 같은 대화는 이어서 보고, 잠깐 사라졌다 돌아와도 다시 알리지 않는다.
  assert.equal(told(chat('z', 'done', { session: 'a' }), busy).length, 1)
  const stuck = seen(chat('a', 'needs'), busy)
  assert.deepEqual(told(chat('a', 'needs'), alertsOf(chats([]), stuck, 'trouble', true).known), [])
  // 일부를 못 읽어 작업자가 마스터로 보이는 동안에는 알리지도 외우지도 않는다.
  const cut = alertsOf(chats([chat('w', 'needs')], '못 읽음'), busy, 'trouble', true)
  assert.deepEqual([cut.alerts, cut.known.masters], [[], busy.masters])
  // 여럿은 하나로 묶는다. 요청 글은 저장하지 않는다.
  const two = alertsOf(chats([chat('a', 'working'), chat('b', 'working')]), none, 'trouble', true).known
  assert.deepEqual(alertsOf(chats([chat('a', 'done'), chat('b', 'needs')]), two, 'trouble', true).alerts.map((a) => a.title), ['기다리는 대화 2개'])
  assert.ok(!JSON.stringify(two).includes('요청'))
  assert.deepEqual(toKnown(JSON.parse(JSON.stringify(two))), two)
})

test('시험 알림을 띄운다', async () => {
  const host = mockHost({ capabilities: ['storage:own', 'agent:read', 'settings:own', 'workspace:write', 'notifications:show'] })
  const worker = await mountWorker(main, { host, commands: ['agent-board.toggle', 'agent-board.open'], events: ['agent.status.changed'] })
  await worker.request('alert.test')
  assert.equal(host.callsOf('notifications.show').length, 1)
  await worker.deactivate()
})
