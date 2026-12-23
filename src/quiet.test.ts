import { assert, test } from 'orca/testing'
import { buildBoard, remember, type RawAgent } from './board'
import { people } from './people'
import { NOW } from './sample'
import { setLang } from './i18n'

setLang('ko')

const MIN = 60_000
const child = (id: string, state = 'working') => ({
  id, providerId: id, description: id, state, firstObservedAt: NOW - 30 * MIN, observedAt: NOW
})
const run = (agents: RawAgent[], activity: [string, number][], quietMinutes = 5) =>
  buildBoard({
    worktrees: [{ worktreeId: 'w', agents }], dispatches: [], tasks: [], seen: [],
    workerSessions: new Set(['s']), activity: new Map(activity), quietMinutes, now: NOW
  }).groups[0]!

test('기준보다 오래 조용한 작업자만 표시하고 앞에 둔다', () => {
  const master = { paneKey: 'm', state: 'working', children: [child('busy'), child('stuck'), child('over', 'done')] }
  const activity: [string, number][] = [['busy', NOW - 4 * MIN], ['stuck', NOW - 9 * MIN], ['over', NOW - 60 * MIN]]
  const group = run([master], activity)
  assert.deepEqual(group.workers.map((w) => [w.id, w.quiet]), [['inner:stuck', 9], ['inner:busy', 0], ['inner:over', 0]])
  assert.equal(people(group)[1]!.status, '9분째 소식 없음')
  assert.deepEqual(run([master], activity, 10).workers.map((w) => w.quiet), [0, 0, 0])
})

test('하위 작업자를 기다리는 작업자는 조용해도 표시하지 않는다', () => {
  const agent = (main: string) => ({
    paneKey: 'a', orcaSessionId: 's', state: 'working', mainAgent: { state: main }, updatedAt: NOW - 20 * MIN
  })
  assert.equal(run([agent('done')], []).workers[0]!.quiet, 0)
  assert.equal(run([agent('working')], []).workers[0]!.quiet, 20)
})

test('작업자가 뒤에서 돌리는 명령은 작업자로 세지 않고 그 작업자에게 적는다', () => {
  const command = { id: 'x', providerId: 'x', kind: 'command', description: 'sleep', state: 'working', parentChildWorkId: 'stuck' }
  const master = { paneKey: 'm', state: 'working', children: [{ ...child('stuck'), kind: 'agent' }, command] }
  const group = run([master], [['stuck', NOW - 9 * MIN]])
  assert.deepEqual(group.workers.map((w) => [w.id, w.detail, w.quiet]), [['inner:stuck', '뒤에서 명령 실행 중', 9]])
  assert.deepEqual(remember([], [{ worktreeId: 'w', agents: [master] }], NOW).map((x) => x.id), ['stuck'])
})
