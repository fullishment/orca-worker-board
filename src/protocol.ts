// 패널과 워커가 주고받는 형식. 양쪽이 함께 읽는다.
import type { View } from './view.ts'
import type { Prefs } from './prefs.ts'
import type { Usage } from './usage.ts'

export type State = 'needs' | 'failed' | 'working' | 'waiting' | 'done'

export type WorkerRow = {
  id: string
  /** 대화 id. Claude 내부 작업자는 'inner:번호', 대화를 못 찾으면 빈 글 */
  session: string
  title: string
  state: State
  /** 지금 하는 일이나 마지막 보고 한 줄 */
  detail: string
  /** `detail` 이 하는 일이 아니라 작업자가 쓴 말인지. 대화를 숨기면 함께 숨긴다. */
  said?: boolean
  /** 어떤 에이전트인지: claude, codex, general-purpose … */
  agent: string
  /** 대화에 쓰는 모델. 모르거나 표시를 껐으면 없다. */
  model?: string
  /** 마스터가 아닌 다른 작업자가 부른 경우 그 작업자 이름 */
  via: string
  at: number
  /** 일하는 중인데 새 기록이 없는 시간(분). 기준보다 짧으면 0 */
  quiet: number
  /** 끝까지 하지 못하고 멈춘 작업자 */
  stopped?: boolean
  /** 실패로 끝나고 닫힌 작업자 */
  failed?: boolean
  /** 나눠보기에서 고정한 작업자 */
  fixed?: boolean
  /** 오르카에서 대화가 닫힌 작업자. 기록만 볼 수 있다. */
  closed?: boolean
  /** 화면에서 치운 작업자 */
  tidied?: boolean
  /** 보고까지 끝나 대화를 닫아도 되는 오르카 작업자의 배정 번호. 아니면 빈 글 */
  closable?: string
}

export type JobRow = {
  id: string
  title: string
  state: State
  result: string
  at: number
}

export type Master = {
  id: string
  session: string
  title: string
  agent: string
  model?: string
  state: State
  /** 본인 차례는 끝났고 작업자 결과를 기다리는 중 */
  awaiting: boolean
  /** 답을 마쳐 사용자 차례인지. 뒤에서 명령만 돌고 있을 때도 맞고, 사용자가 멈춘 것은 아니다. */
  over?: boolean
  request: string
  report: string
  at: number
}

export type Group = {
  id: string
  name: string
  repo: string
  masters: Master[]
  workers: WorkerRow[]
  jobs: JobRow[]
  jobTotal: number
}

export type Board = {
  /** 사용자가 꺼 둔 상태 */
  off?: boolean
  groups: Group[]
  counts: { needs: number; working: number; done: number }
  /** 일부 정보를 못 읽었을 때 까닭 */
  warning: string
  /** 에이전트마다 남은 사용량. 모르거나 표시를 껐으면 비어 있다. */
  usage?: Usage[]
  at: number
}

/** 도구를 한 번 쓴 기록. 내용과 결과는 읽을 수 있을 때만 있다. */
export type Step = { id: string; label: string; failed: boolean; input: string; result: string }
export type ChatItem = { role: 'user' | 'assistant'; text: string } | { role: 'tools'; steps: Step[] } | { role: 'gap' }
export type Chat = { items: ChatItem[]; error: string }

declare module 'orca' {
  interface PluginRequests {
    'board.get': { input: { force?: boolean }; output: Board }
    /** 끝난 작업자를 화면에서 치우거나 되돌린다. */
    'tidy.set': { input: { ids: string[]; hide: boolean }; output: Board }
    /** 보고까지 끝난 오르카 작업자의 대화를 닫는다. */
    'worker.close': { input: { id: string }; output: { closed: boolean; message: string } }
    /** 가운데 탭에 나눠보기를 연다. */
    'columns.open': { output: { opened: boolean } }
    /** 화면이 쓰는 말을 알린다. 워커는 오르카의 언어를 직접 알 수 없다. */
    'lang.set': { input: { locale: string }; output: { lang: string } }
    /** 컴퓨터 알림이 뜨는지 시험한다. */
    'alert.test': { output: { delivered: boolean } }
    'view.get': { output: View }
    /** 보기 설정을 바꾼다. by 는 바꾼 화면의 이름표 */
    'view.set': { input: { patch: Partial<View>; by: string }; output: View }
    /** 저장해 둔 설정. 저장한 적이 없으면 null */
    'prefs.get': { output: Prefs | null }
    'prefs.save': { input: { prefs: Prefs }; output: Prefs | null }
    /** 나눠보기에서 펼친 칸의 대화 */
    'chat.get': { input: { sessions: string[]; detail?: boolean; guide?: boolean }; output: Record<string, Chat> }
  }
  interface PluginPanelEvents {
    'board.changed': Board
    'view.changed': { view: View; by: string }
  }
}
