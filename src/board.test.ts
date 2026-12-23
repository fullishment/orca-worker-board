import { assert, test } from 'orca/testing'
import { brief, remember, time } from './board'
import { NOW, sampleBoard, worktrees } from './sample'

test('바쁜 작업 공간이 먼저 오고 빈 곳은 빠진다', () => {
  assert.deepEqual(sampleBoard().groups.map((g) => g.id), ['busy', 'quiet'])
})

test('작업자를 확인 필요, 진행 중, 끝남 순으로 놓고 마스터와 나눈다', () => {
  const [group] = sampleBoard().groups
  assert.deepEqual(group!.workers.map((w) => w.id), ['w2', 'c1', 'c2', 'w1'])
  assert.deepEqual(group!.masters.map((m) => m.id), ['m'])
  assert.equal(group!.masters[0]!.awaiting, true)
  assert.equal(group!.workers[3]!.title, '두 번째 일')
})

test('시킨 일은 진행 중 다음 최근 순이고 배정 전인 일도 나온다', () => {
  const [group] = sampleBoard().groups
  assert.deepEqual(group!.jobs.map((j) => j.id), ['c1', 'c2', 't3', 't2', 't1'])
  assert.equal(group!.jobs[4]!.result, '첫 일 끝')
})

test('목록에서 사라진 내부 작업자는 관찰이 확실할 때만 끝난 것으로 본다', () => {
  const seen = remember([], worktrees, NOW)
  const without = (subagentObservation: string) =>
    worktrees.map((w) => ({ ...w, agents: w.agents?.map((a) => ({ ...a, children: [], subagentObservation })) }))
  const state = (o: string) => remember(seen, without(o), NOW).find((s) => s.id === 'c1')?.state
  assert.equal(state('live'), 'done')
  assert.equal(state('unverifiable'), 'working')
})

test('시각과 글을 다듬는다', () => {
  assert.equal(time('2026-12-22 08:00:00'), Date.UTC(2026, 11, 22, 8))
  assert.equal(brief('**굵게** [링크](http://x) `코드`'), '굵게 링크 코드')
  assert.equal(brief('가나다라', 3), '가나…')
})
