// 화면에 나오는 개발 용어를 쉬운 말로 바꾼다. 모르는 이름은 그대로 둔다.
import { t } from './i18n.ts'
import type { State } from './protocol.ts'

/** 한국어, 영어, 영어로 '하는 중' */
type Words = readonly [ko: string, en: string, doing: string]
const RUN: Words = ['명령 실행', 'Run command', 'Running a command']
const READ: Words = ['파일 읽기', 'Read file', 'Reading a file']
const EDIT: Words = ['파일 수정', 'Edit file', 'Editing a file']
const WRITE: Words = ['파일 쓰기', 'Write file', 'Writing a file']
const SEARCH: Words = ['내용 찾기', 'Search text', 'Searching text']
const FIND: Words = ['파일 찾기', 'Find files', 'Finding files']
const FETCH: Words = ['웹 읽기', 'Read web page', 'Reading a web page']
const WEB: Words = ['웹 검색', 'Search the web', 'Searching the web']
const CALL: Words = ['작업자 부르기', 'Start worker', 'Starting a worker']
const SEND: Words = ['작업자에게 전달', 'Message worker', 'Messaging a worker']
const TODO: Words = ['할 일 정리', 'Update to-dos', 'Updating to-dos']
const SKILL: Words = ['스킬 사용', 'Use skill', 'Using a skill']
const VIEW: Words = ['그림 보기', 'View image', 'Viewing an image']
const LIST: Words = ['폴더 보기', 'List folder', 'Listing a folder']
const PLAN: Words = ['계획 정리', 'Update plan', 'Updating the plan']
const WAIT: Words = ['기다리기', 'Wait', 'Waiting']
const TOOLS: Record<string, Words> = {
  Bash: RUN, PowerShell: RUN, Read: READ, Edit: EDIT, MultiEdit: EDIT,
  Write: WRITE, NotebookEdit: EDIT, Grep: SEARCH, Glob: FIND, WebFetch: FETCH,
  WebSearch: WEB, Agent: CALL, Task: CALL, SendMessage: SEND,
  TodoWrite: TODO, Skill: SKILL,
  // 안티그래비티·제미나이·코덱스가 쓰는 이름
  read_file: READ, view_file: READ, read_many_files: READ, view_image: VIEW,
  write_file: WRITE, write_to_file: WRITE, edit_file: EDIT, replace: EDIT,
  replace_file_content: EDIT, multi_replace_file_content: EDIT, apply_patch: EDIT,
  exec: RUN, sleep: WAIT, schedule: WAIT, spawn_agent: CALL, invoke_subagent: CALL, send_message: SEND, run_command: RUN, run_shell_command: RUN, exec_command: RUN, shell: RUN,
  grep_search: SEARCH, codebase_search: SEARCH, search_file_content: SEARCH,
  glob: FIND, find_by_name: FIND, list_dir: LIST, list_directory: LIST,
  read_url_content: FETCH, web_fetch: FETCH, search_web: WEB, google_web_search: WEB,
  web_search: WEB, update_plan: PLAN
}
const AGENTS: Record<string, string> = {
  'general-purpose': 'Claude', claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', gemini: 'Gemini', grok: 'Grok',
  cursor: 'Cursor', copilot: 'Copilot', opencode: 'OpenCode', Explore: 'Claude', Plan: 'Claude'
}
const pick = (map: Record<string, string>, name: string) => (Object.hasOwn(map, name) ? map[name]! : name)
const wordsOf = (name: string) => (Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined)

export function toolName(name: string): string {
  const words = wordsOf(name)
  return words ? t(words[0], words[1]) : name
}
/** 지금 하는 일 한마디 */
export function doing(name: string): string {
  const words = wordsOf(name)
  return words ? t(`${words[0]} 중`, words[2]) : t(`${name} 실행 중`, `Running ${name}`)
}

export function stateLabel(state: State): string {
  switch (state) {
    case 'needs': return t('확인 필요', 'Needs you')
    case 'failed': return t('실패', 'Failed')
    case 'working': return t('진행 중', 'Working')
    case 'waiting': return t('대기', 'Waiting')
    case 'done': return t('끝남', 'Done')
  }
}
/** 작업자 상태 한마디. 두 화면이 같은 말을 쓰게 한다. */
export const workerStatus = (w: { state: State; quiet: number; failed?: boolean; stopped?: boolean }) =>
  w.quiet ? t(`${w.quiet}분째 소식 없음`, `No activity for ${w.quiet} min`)
  : w.failed ? t('실패로 끝남', 'Ended in failure')
  : w.stopped ? t('중단됨', 'Stopped')
  : stateLabel(w.state)
export const masterStatus = (m: { state: State; awaiting: boolean }) =>
  m.awaiting ? t('작업자 기다리는 중', 'Waiting for workers') : stateLabel(m.state)

const LOGOS = ['claude', 'codex', 'antigravity', 'gemini', 'grok', 'cursor', 'copilot', 'opencode']
const CLAUDE_ROLES = ['general-purpose', 'Explore', 'Plan']
/** assets 폴더의 로고 파일. 대화 파일을 찾은 내부 작업자는 이름이 무엇이든 Claude 다. 모르면 빈 글. */
export function logoOf(agent: string, session: string): string {
  const name = LOGOS.includes(agent) ? agent : CLAUDE_ROLES.includes(agent) || session.startsWith('inner:') ? 'claude' : ''
  return name && `assets/${name}.png`
}

/** 안에서 부른 작업자의 에이전트. 스스로 밝히지 않으면 부른 에이전트와 같다. 역할 이름(Explore 등)은 에이전트로 치지 않는다. */
export const innerAgent = (own: string | null | undefined, caller: string | null | undefined) =>
  own && LOGOS.includes(own) ? own : caller || own || ''

/** 마스터 대화를 켜는 칸의 글. 에이전트 보기 때문에 안 보일 수 있으면 까닭을 붙인다. */
export const masterSwitch = (hasWorkers: boolean, mode: string | undefined) =>
  (hasWorkers ? t('마스터 대화도 보기', 'Show the coordinator chat too') : t('이 대화도 보기', 'Show this chat too')) +
  (mode === 'off' ? t(' · 「항상 숨기기」라 안 보임', ' · hidden by “Always hide”') : mode === 'done' ? t(' · 끝나면 숨김', ' · hidden when done') : '')

/** 켜고 끄는 묶음. 아직 이름을 모르면 빈 글. 탐색·설계 같은 Claude 의 내부 작업자는 모두 Claude 로 묶는다. */
export function familyOf(agent: string, session: string): string {
  const known = /^assets\/(.+)\.png$/.exec(logoOf(agent, session))?.[1]
  return known ? pick(AGENTS, known) : agentName(agent)
}

/** 이름을 모르는 마스터의 묶음. 설정에 저장하는 값이라 말이 바뀌어도 같아야 한다. */
export const UNKNOWN = 'other'
/** 마스터는 이름을 몰라도 켜고 끌 수 있게 한 묶음으로 둔다. */
export const masterFamilyOf = (agent: string, session: string) => familyOf(agent, session) || UNKNOWN
export const familyLabel = (family: string) => (family === UNKNOWN ? t('기타', 'Other') : family)

export const agentName = (name: string) => pick(AGENTS, name)
export const quietHint = () => t('오래 걸리는 일을 하는 중일 수도 있습니다', 'It may be busy with a long step')

/** 'claude-opus-5-6' → 'Opus 5.6', 'gpt-6-luna' → 'GPT-6 Luna'. 모르는 이름은 읽기 좋게만 다듬는다. */
export function modelName(id: string): string {
  // 빈칸이 있으면 이미 사람이 읽는 이름이다.
  if (/\s/.test(id)) return id.trim()
  const parts = id
    .replace(/^.*(?=claude-)|^.*\//, '')
    .replace(/\[.*$|:.*$/g, '')
    .replace(/-v\d+$/, '')
    .split('-')
    .filter((part) => part && !/^\d{8}$/.test(part))
  const word = (part: string) => part.charAt(0).toUpperCase() + part.slice(1)
  if (parts[0] === 'claude') {
    const rest = parts.slice(1)
    const version = rest.filter((part) => /^\d/.test(part)).join('.')
    return [...rest.filter((part) => !/^\d/.test(part)).map(word), version].filter(Boolean).join(' ')
  }
  if (parts[0] === 'gpt') return [`GPT-${parts[1] ?? ''}`, ...parts.slice(2).map(word)].join(' ')
  return parts.map(word).join(' ')
}
