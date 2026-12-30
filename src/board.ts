// 오르카 CLI 가 준 기록을 화면용 자료로 바꾸고 정렬한다. 입출력이 없는 순수 함수만 둔다.
import { t } from './i18n.ts'
import { byUrgency } from './order.ts'
import { doing, innerAgent } from './words.ts'
import type { Board, Group, JobRow, Master, State, WorkerRow } from './protocol.ts'

export type RawChild = {
  id: string
  providerId?: string | null
  /** 'agent' 는 작업자, 'command' 는 작업자가 뒤에서 돌리는 명령 */
  kind?: string | null
  parentChildWorkId?: string | null
  name?: string | null
  description?: string | null
  agentType?: string | null
  model?: string | null
  state?: string | null
  operation?: { toolName?: string | null } | null
  firstObservedAt?: number
  observedAt?: number
}
export type RawAgent = {
  paneKey: string
  orcaSessionId?: string | null
  agentType?: string | null
  state?: string | null
  prompt?: string | null
  conversationName?: string | null
  lastAssistantMessage?: string | null
  toolName?: string | null
  mainAgent?: { state?: string | null; outcome?: string | null } | null
  stateStartedAt?: number
  updatedAt?: number
  subagentObservation?: string | null
  children?: RawChild[]
}
export type RawWorktree = {
  worktreeId: string
  path?: string | null
  isActive?: boolean
  displayName?: string | null
  repo?: string | null
  agents?: RawAgent[]
}
export type RawDispatch = {
  dispatchId: string
  taskId: string
  runId?: string | null
  workerState?: string | null
  dispatchStatus?: string | null
  resource?: {
    worktreeId?: string | null
    endpointIncarnation?: string | null
    ownershipState?: string | null
    ownerDispatchId?: string | null
    releaseCompletedAt?: string | null
  } | null
  projection?: { workspace?: { id?: string | null } | null } | null
}
export type RawTask = {
  id: string
  run_id?: string
  task_title?: string | null
  display_name?: string | null
  status: string
  result?: string | null
  created_at?: string | null
  completed_at?: string | null
}
/** 내부 서브 작업자는 끝나면 오르카 목록에서 사라질 수 있어 본 것을 적어 둔다. */
export type Seen = {
  id: string
  group: string
  parent: string
  title: string
  agent: string
  state: State
  startedAt: number
  at: number
  /** 대화 파일을 찾을 때 쓰는 번호 */
  record?: string
}

/** 대화 파일이 남아 있는 내부 작업자 */
export type PastInner = { id: string; parent: string; title: string; agent: string; at: number }

/** 일을 마치고 대화가 닫힌 오르카 작업자 */
export type ClosedWorker = { session: string; group: string; taskId: string; at: number; stopped: boolean; failed: boolean }
const CLOSED_MS = 24 * 3_600_000
const MAX_CLOSED = 20

const MAX_JOBS = 20
const MAX_SEEN = 200

/** 마크다운을 걷어낸 짧은 한 줄 */
export function brief(text: string | null | undefined, max = 120): string {
  // 한 줄만 쓰므로 앞부분만 본다. 아주 긴 글을 다 다듬으면 현황이 늦어진다.
  const line = (text ?? '')
    .slice(0, 4_000)
    .replace(/\[([^[\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = Array.from(line)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : line
}

/** 오르카 시각은 'Z' 없이 오기도 하는데 UTC 이다. */
export function time(value: string | null | undefined): number {
  if (!value) return 0
  const iso = /(Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value.replace(' ', 'T')}Z`
  return Date.parse(iso) || 0
}

export function stateOf(raw: string | null | undefined): State {
  switch (raw) {
    case 'blocked':
    case 'waiting':
      return 'needs'
    case 'failed':
    case 'error':
    case 'failure':
      return 'failed'
    case 'done':
    case 'completed':
    case 'succeeded':
    case 'cancelled':
    case 'stopped':
    case 'idle':
      return 'done'
    default:
      return 'working'
  }
}

const isStopped = (raw: string | null | undefined) =>
  raw === 'cancelled' || raw === 'stopped' || raw === 'cancellation' || raw === 'interruption'

function taskState(status: string): State {
  if (status === 'completed') return 'done'
  if (status === 'failed') return 'failed'
  if (status === 'dispatched') return 'working'
  // pending, ready, blocked(앞선 일을 기다림)
  return 'waiting'
}

function resultLine(result: string | null | undefined): string {
  if (!result) return ''
  try {
    const parsed = JSON.parse(result) as { subject?: unknown; body?: unknown } | null
    const text = parsed?.subject || parsed?.body
    return typeof text === 'string' ? brief(text) : ''
  } catch {
    return brief(result)
  }
}

export function sessionOf(dispatch: RawDispatch): string {
  return (dispatch.resource?.endpointIncarnation ?? '').replace(/^structured:/, '')
}

/** 마지막 배정이 끝났고 그 대화의 주인일 때만 닫을 수 있다. */
function closable(d: RawDispatch | undefined): string {
  const settled = d?.workerState === 'succeeded' || d?.workerState === 'failed'
  return d && settled && d.resource?.ownershipState === 'owned' && d.resource.ownerDispatchId === d.dispatchId
    ? d.dispatchId
    : ''
}

/** 최근 하루 동안 일을 마치고 닫힌 작업자. keep 에 든 대화는 오래돼도 남긴다. dispatches 는 최신순이다. */
export function closedWorkers(
  dispatches: readonly RawDispatch[], tasks: readonly RawTask[], worktrees: readonly RawWorktree[],
  now: number, keep: ReadonlySet<string> = new Set()
): ClosedWorker[] {
  const done = new Set(worktrees.flatMap((w) => w.agents ?? []).map((a) => a.orcaSessionId))
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const found: ClosedWorker[] = []
  for (const d of dispatches) {
    const session = sessionOf(d)
    if (!session || !d.resource?.endpointIncarnation?.startsWith('structured:') || done.has(session)) continue
    done.add(session)
    const at = time(taskById.get(d.taskId)?.completed_at) || time(d.resource.releaseCompletedAt)
    const settled = d.workerState && !['starting', 'running', 'working', 'pending'].includes(d.workerState) && at > 0
    if (!settled || (now - at > CLOSED_MS && !keep.has(session))) continue
    found.push({ session, group: groupOf(d), taskId: d.taskId, at, stopped: d.workerState !== 'succeeded', failed: d.workerState === 'failed' })
  }
  const count = new Map<string, number>()
  return found.sort((a, b) => b.at - a.at).filter((c) => {
    const n = (count.get(c.group) ?? 0) + 1
    count.set(c.group, n)
    return n <= MAX_CLOSED || keep.has(c.session)
  })
}

const noName = () => t('이름 없는 작업자', 'Untitled worker')
const groupOf = (d: RawDispatch) => d.projection?.workspace?.id ?? d.resource?.worktreeId ?? ''

const isAgent = (c: RawChild) => !c.kind || c.kind === 'agent'

/** 지금 보이는 내부 작업자를 기록에 합친다. 확실히 사라진 것만 끝난 것으로 본다. */
export function remember(seen: readonly Seen[], worktrees: readonly RawWorktree[], now: number): Seen[] {
  const present = new Set(worktrees.flatMap((w) => w.agents ?? []).map((a) => a.paneKey))
  const next = new Map(seen.map((s) => [s.id, s]))
  for (const wt of worktrees) {
    for (const agent of wt.agents ?? []) {
      const live = new Set<string>()
      for (const child of agent.children ?? []) {
        if (!isAgent(child)) {
          next.delete(child.id)
          continue
        }
        live.add(child.id)
        const state = stateOf(child.state)
        const before = next.get(child.id)
        next.set(child.id, {
          id: child.id,
          group: wt.worktreeId,
          parent: agent.paneKey,
          title: brief(child.description || child.name, 80),
          agent: innerAgent(child.agentType, agent.agentType),
          record: child.providerId ?? undefined,
          state,
          startedAt: child.firstObservedAt ?? before?.startedAt ?? now,
          at: state === 'done' && before?.state === 'done' ? before.at : (child.observedAt ?? now)
        })
      }
      if (agent.subagentObservation !== 'live') continue
      for (const s of next.values()) {
        if (s.parent === agent.paneKey && !live.has(s.id) && s.state !== 'done' && s.state !== 'failed') {
          next.set(s.id, { ...s, state: 'done' })
        }
      }
    }
  }
  // 부른 대화가 닫혔으면 더 일할 수 없다.
  for (const s of next.values()) {
    if (!present.has(s.parent) && s.state !== 'failed' && s.state !== 'done') next.set(s.id, { ...s, state: 'done' })
  }
  return [...next.values()].sort((a, b) => b.at - a.at).slice(0, MAX_SEEN)
}

export function buildBoard(input: {
  worktrees: readonly RawWorktree[]
  dispatches: readonly RawDispatch[]
  tasks: readonly RawTask[]
  seen: readonly Seen[]
  /** 오르카가 작업자로 띄운 대화의 id */
  workerSessions: ReadonlySet<string>
  /** 대화 파일을 찾은 내부 작업자 번호 */
  readable?: ReadonlySet<string>
  past?: readonly PastInner[]
  closed?: readonly ClosedWorker[]
  /** 닫힌 대화 → 에이전트 이름 */
  agentNames?: Readonly<Record<string, string>>
  /** 내부 작업자 번호 → 대화 파일이 마지막으로 바뀐 시각 */
  activity?: ReadonlyMap<string, number>
  /** 이만큼 새 기록이 없으면 소식 없음으로 본다(분) */
  quietMinutes?: number
  warning?: string
  now: number
}): Board {
  const { worktrees, dispatches, tasks, seen, workerSessions, now } = input
  const quietFor = (state: State, last: number): number => {
    const minutes = Math.floor((now - last) / 60_000)
    return state === 'working' && last > 0 && minutes >= (input.quietMinutes ?? 10) ? minutes : 0
  }
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  // dispatches 는 최신순이라 처음 만난 것이 그 작업자의 마지막 일이다.
  const lastTask = new Map<string, RawTask>()
  const lastDispatch = new Map<string, RawDispatch>()
  const taskGroup = new Map<string, string>()
  const runGroup = new Map<string, string>()
  for (const d of dispatches) {
    const task = taskById.get(d.taskId)
    const session = sessionOf(d)
    if (task && session && !lastTask.has(session)) lastTask.set(session, task)
    if (session && !lastDispatch.has(session)) lastDispatch.set(session, d)
    const group = groupOf(d)
    if (!group) continue
    if (!taskGroup.has(d.taskId)) taskGroup.set(d.taskId, group)
    if (d.runId && !runGroup.has(d.runId)) runGroup.set(d.runId, group)
  }

  // 두 창이 같은 Claude 대화를 이어 열면 폴더가 같다. 한 작업자는 한 번만 보여 준다.
  const shown = new Set(worktrees.flatMap((w) => w.agents ?? []).flatMap((a) => a.children ?? []).map((c) => c.providerId))

  const groups: Group[] = []
  for (const wt of worktrees) {
    const agents = wt.agents ?? []
    const closed = (input.closed ?? []).filter((c) => c.group === wt.worktreeId)
    if (!agents.length && !closed.length) continue
    const isWorker = (a: RawAgent) => !!a.orcaSessionId && workerSessions.has(a.orcaSessionId)
    const titleOf = (a: RawAgent) =>
      brief((isWorker(a) && lastTask.get(a.orcaSessionId!)?.task_title) || a.conversationName || a.prompt || t('이름 없는 대화', 'Untitled chat'), 80)

    const masters: Master[] = []
    const workers: WorkerRow[] = []
    for (const a of agents) {
      const at = a.stateStartedAt ?? a.updatedAt ?? 0
      const outcome = a.mainAgent?.outcome
      const raw = stateOf(a.state)
      const state = raw === 'done' && outcome === 'failure' ? 'failed' : raw
      if (isWorker(a)) {
        workers.push({
          id: a.paneKey,
          session: a.orcaSessionId ?? '',
          title: titleOf(a),
          state,
          detail: state === 'working' && a.toolName ? doing(a.toolName) : brief(a.lastAssistantMessage),
          said: !(state === 'working' && a.toolName),
          agent: a.agentType ?? '',
          via: '',
          at,
          stopped: state === 'done' && (isStopped(a.state) || isStopped(outcome)),
          closable: state === 'done' ? closable(lastDispatch.get(a.orcaSessionId!)) : '',
          // 자기 차례를 마치고 하위 작업자를 기다리는 중이면 조용한 것이 정상이다.
          quiet: a.mainAgent?.state === 'done' ? 0 : quietFor(state, a.updatedAt ?? 0)
        })
      } else {
        // 자기 차례는 마쳤고 뒤에서 명령만 돌고 있다. 안에서 부른 작업자가 일하는 중이면 아니다.
        const isResting = state === 'working' && a.mainAgent?.state === 'done' && !(a.children ?? []).some((c) => isAgent(c) && stateOf(c.state) !== 'done')
        const isFailed = isResting && outcome === 'failure'
        masters.push({
          id: a.paneKey,
          session: a.orcaSessionId ?? '',
          title: titleOf(a),
          agent: a.agentType ?? '',
          state: isFailed ? 'failed' : state,
          awaiting: state === 'working' && a.mainAgent?.state === 'done' && !isFailed,
          over: (state === 'done' || (isResting && !isFailed)) && !isStopped(a.state) && !isStopped(outcome),
          request: brief(a.prompt?.slice(0, 4_000).replace(/\[Image #?\d+\]/g, ''), 60),
          report: brief(a.lastAssistantMessage, 70),
          at: isFailed ? a.updatedAt ?? at : at
        })
      }
      const commandOwners = new Set(
        (a.children ?? []).filter((c) => !isAgent(c) && stateOf(c.state) === 'working').map((c) => c.parentChildWorkId)
      )
      for (const c of (a.children ?? []).filter(isAgent)) {
        const childState = stateOf(c.state)
        workers.push({
          // 대화 파일을 찾기 전후로 이름이 같아야 고정이 풀리지 않는다.
          id: c.providerId ? `inner:${c.providerId}` : c.id,
          session: c.providerId && input.readable?.has(c.providerId) ? `inner:${c.providerId}` : '',
          title: brief(c.description || c.name || noName(), 80),
          state: childState,
          stopped: isStopped(c.state),
          detail:
            childState !== 'working'
              ? ''
              : commandOwners.has(c.id)
                ? t('뒤에서 명령 실행 중', 'Running a command in the background')
                : c.operation?.toolName
                  ? doing(c.operation.toolName)
                  : '',
          agent: innerAgent(c.agentType, a.agentType),
          ...(c.model ? { model: c.model } : {}),
          via: isWorker(a) ? titleOf(a) : '',
          at: (childState === 'working' ? c.firstObservedAt : c.observedAt) ?? 0,
          quiet: quietFor(childState, input.activity?.get(c.providerId ?? '') || c.observedAt || 0)
        })
      }
      for (const p of input.past ?? []) {
        if (p.parent !== a.paneKey || shown.has(p.id)) continue
        shown.add(p.id)
        workers.push({
          id: `inner:${p.id}`,
          session: `inner:${p.id}`,
          title: brief(p.title || noName(), 80),
          state: 'done',
          detail: '',
          agent: innerAgent(p.agent, a.agentType),
          via: isWorker(a) ? titleOf(a) : '',
          at: p.at,
          quiet: 0
        })
      }
    }

    for (const c of closed) {
      const task = taskById.get(c.taskId)
      workers.push({
        id: c.session,
        session: c.session,
        title: brief(task?.task_title || task?.display_name || noName(), 80),
        state: 'done',
        stopped: c.stopped,
        failed: c.failed,
        closed: true,
        detail: resultLine(task?.result),
        agent: input.agentNames?.[c.session] ?? '',
        via: '',
        at: c.at,
        quiet: 0
      })
    }

    const jobs: JobRow[] = []
    for (const task of tasks) {
      const group = taskGroup.get(task.id) ?? (task.run_id ? runGroup.get(task.run_id) : undefined)
      if (group !== wt.worktreeId) continue
      jobs.push({
        id: task.id,
        title: brief(task.task_title || task.display_name || t('제목 없는 일', 'Untitled task'), 80),
        state: taskState(task.status),
        result: resultLine(task.result),
        at: time(task.completed_at) || time(task.created_at)
      })
    }
    for (const s of seen) {
      if (s.group !== wt.worktreeId) continue
      jobs.push({ id: s.id, title: s.title || noName(), state: s.state, result: '', at: s.state === 'working' ? s.startedAt : s.at })
    }
    // 기록은 시간순이 읽기 쉽다. 진행 중인 일만 위로 올린다.
    jobs.sort((a, b) => Number(b.state === 'working') - Number(a.state === 'working') || b.at - a.at)

    groups.push({
      id: wt.worktreeId,
      name: wt.displayName ?? t('이름 없는 작업 공간', 'Untitled workspace'),
      repo: wt.repo ?? '',
      masters: masters.sort(byUrgency),
      workers: workers.sort(byUrgency),
      jobs: jobs.slice(0, MAX_JOBS),
      jobTotal: jobs.length
    })
  }

  const top = (g: Group) => {
    const all = [...g.masters, ...g.workers].sort(byUrgency)
    return all[0] ?? { state: 'done' as const, at: 0 }
  }
  const busy = (g: Group) => Number(g.workers.some((w) => w.state !== 'done'))
  groups.sort((a, b) => busy(b) - busy(a) || byUrgency(top(a), top(b)))

  const everyone = groups.flatMap((g) => [...g.masters, ...g.workers])
  const count = (state: State) => everyone.filter((x) => x.state === state).length
  return {
    groups,
    counts: { needs: count('needs') + count('failed'), working: count('working'), done: count('done') },
    warning: input.warning ?? '',
    at: now
  }
}
