// 시험과 화면 점검에 쓰는 지어낸 자료
import { setLang } from './i18n'
import { buildBoard, remember, type RawDispatch, type RawTask, type RawWorktree } from './board'

export const NOW = Date.UTC(2026, 11, 23, 1, 0, 0)
export const worktrees: RawWorktree[] = [
  { worktreeId: 'quiet', displayName: '조용한 곳', repo: 'demo', agents: [{ paneKey: 'q', state: 'done', conversationName: '끝난 대화', stateStartedAt: NOW }] },
  { worktreeId: 'empty', displayName: '빈 곳', agents: [] },
  {
    worktreeId: 'busy', displayName: '지휘자', repo: 'demo',
    agents: [
      { paneKey: 'w1', orcaSessionId: 's1', agentType: 'claude', state: 'done', conversationName: '예전 제목', lastAssistantMessage: '**끝냈습니다**', stateStartedAt: NOW - 9e5 },
      { paneKey: 'w2', orcaSessionId: 's2', agentType: 'codex', state: 'blocked', conversationName: '권한을 묻는 작업자', stateStartedAt: NOW - 6e4 },
      {
        paneKey: 'm', orcaSessionId: 'master', agentType: 'claude', state: 'working', mainAgent: { state: 'done' },
        conversationName: '쇼핑몰 개편 지휘', prompt: '장바구니를 고쳐줘', lastAssistantMessage: '작업자 둘에게 나눠 맡겼습니다.',
        subagentObservation: 'live', stateStartedAt: NOW - 3e5,
        children: [
          { id: 'c1', description: '장바구니 화면 수정', agentType: 'general-purpose', state: 'working', operation: { toolName: 'Edit' }, firstObservedAt: NOW - 2e5, observedAt: NOW },
          { id: 'c2', description: '결제 시험', agentType: 'general-purpose', state: 'done', firstObservedAt: NOW - 3e5, observedAt: NOW - 1e5 }
        ]
      }
    ]
  }
]
export const dispatches: RawDispatch[] = [
  { dispatchId: 'd2', taskId: 't2', runId: 'r', resource: { worktreeId: 'busy', endpointIncarnation: 'structured:s1' } },
  { dispatchId: 'd1', taskId: 't1', runId: 'r', resource: { worktreeId: 'busy', endpointIncarnation: 'structured:s1' } }
]
export const tasks: RawTask[] = [
  { id: 't1', run_id: 'r', task_title: '첫 번째 일', status: 'completed', result: '{"subject":"첫 일 끝"}', created_at: '2026-12-22 08:00:00', completed_at: '2026-12-22T08:10:00Z' },
  { id: 't2', run_id: 'r', task_title: '두 번째 일', status: 'failed', result: 'not json', created_at: '2026-12-22 09:00:00' },
  { id: 't3', run_id: 'r', task_title: '아직 안 맡긴 일', status: 'pending', created_at: '2026-12-22 10:00:00' }
]
export const sampleBoard = () => {
  setLang('ko')
  return buildBoard({ worktrees, dispatches, tasks, seen: remember([], worktrees, NOW), workerSessions: new Set(['s1', 's2']), now: NOW })
}
/** 자료에는 한글이 없고 이름도 비어 있어, 남은 한글은 모두 플러그인이 쓴 것이다. */
export function englishBoard() {
  setLang('en-US')
  const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replace(/[가-힣]+/g, 'x')) as T
  const spaces: RawWorktree[] = [...plain(worktrees), {
    worktreeId: 'bare', agents: [{ paneKey: 'b', state: 'working', children: [
      { id: 'n1', state: 'working', operation: { toolName: 'Unknown' }, firstObservedAt: NOW - 9e5, observedAt: NOW - 9e5 },
      { id: 'n2', state: 'stopped', agentType: 'Explore' }
    ] }]
  }]
  return buildBoard({ worktrees: spaces, dispatches, tasks: plain(tasks), seen: remember([], spaces, NOW), workerSessions: new Set(['s1', 's2']), now: NOW })
}
