// 나눠보기와 사이드바가 함께 쓰는 보기 설정. 플러그인 저장소의 `columns` 에 둔다.
import { toAlertMode, type AlertMode } from './alerts.ts'
import { MAX_TIME_TEXT, type TimeFormat } from './clock.ts'
import { t } from './i18n.ts'
import { toOrder, type Order } from './order.ts'
import { toUsageAs, type UsageAs } from './usage.ts'

export type Layout = 'side' | 'down' | 'grid'
export const layouts = (): { value: Layout; label: string }[] => [
  { value: 'side', label: t('▥ 나란히', '▥ Side by side') },
  { value: 'down', label: t('▤ 위아래', '▤ Stacked') },
  { value: 'grid', label: t('▦ 격자', '▦ Grid') }
]
/** 격자에서 한 줄에 놓을 칸 수. 0 이면 자동 */
export const PER_ROW = [0, 2, 3, 4]
export const perRowLabel = (n: number) => (n ? t(`한 줄에 ${n}칸`, `${n} per row`) : t('한 줄에 자동', 'Auto per row'))

/** 한 줄에 놓을 칸 수. 작업자가 적으면 빈자리를 남기지 않고, 자동이면 가로세로를 비슷하게 맞추되 화면 폭을 넘지 않는다. */
export function gridColumns(perRow: number, count: number, width = Infinity): number {
  const auto = Math.min(Math.ceil(Math.sqrt(count)), Math.floor(width / 280))
  return Math.max(1, Math.min(perRow || auto, count))
}

/** 에이전트마다 고르는 보기. 고르지 않으면 끝난 작업자를 아래에 접어 둔다. */
export type AgentMode = 'done' | 'off' | 'pin'
export type AgentModes = Readonly<Record<string, AgentMode>>
export const agentModes = (): { value: AgentMode | 'auto'; label: string; short: string }[] => [
  { value: 'auto', label: t('기본 · 끝나면 아래에 이름만 남김', 'Default · when done, keep only the name below'), short: '' },
  { value: 'done', label: t('끝나면 숨기기 · 이름도 안 남김', 'Hide when done · leave no name'), short: t('끝나면 숨김', 'hide when done') },
  { value: 'off', label: t('항상 숨기기 · 일할 때도 안 보임', 'Always hide · even while working'), short: t('숨김', 'hidden') },
  { value: 'pin', label: t('고정 · 끝나도 펼쳐 둠', 'Pin · stay open when done'), short: t('고정', 'pinned') }
]
/** 고른 에이전트만 바꾼 새 목록 */
export function withMode(modes: AgentModes, name: string, value: string): Record<string, AgentMode> {
  const { [name]: _, ...rest } = modes
  const mode = agentModes().find((m) => m.value === value)?.value ?? 'auto'
  return mode === 'auto' ? rest : { ...rest, [name]: mode }
}
/** 에이전트 설정 때문에 어디에도 보이지 않는 작업자인지 */
export const isAway = (mode: AgentMode | undefined, state: string) => mode === 'off' || (mode === 'done' && state === 'done')

/** 마스터 대화도 볼지. 에이전트마다 기억하며, 고르지 않으면 보이지 않는다. */
export type MasterModes = Readonly<Record<string, boolean>>
/** 따로 고르지 않은 에이전트에 쓰는 값의 이름 */
const REST = '*'
export const isMasterOn = (masters: MasterModes, family: string): boolean => masters[family] ?? masters[REST] ?? false
/** 마스터 대화도 그 에이전트에 고른 보기(항상 숨기기, 끝나면 숨기기)를 똑같이 따른다. */
export const isMasterShown = (masters: MasterModes, agents: AgentModes, family: string, state: string) =>
  isMasterOn(masters, family) && !isAway(agents[family], state)
export const withMaster = (masters: MasterModes, family: string, on: boolean): MasterModes => ({ ...masters, [family]: on })
function toMasters(raw: unknown, showMaster: unknown): MasterModes {
  // 0.11.0 까지는 모든 마스터를 `showMaster` 하나로 켜고 껐고, 0.14.0 까지는 'off' | 'busy' | 'show' 였다.
  if (!raw || typeof raw !== 'object') return showMaster === true ? { [REST]: true } : {}
  return Object.fromEntries(Object.entries(raw).map(([name, on]) => [name, on === true || on === 'show' || on === 'busy']))
}

/** 볼 내용. 'none' 이면 대화 없이 누가 무슨 일을 얼마나 하는지만 본다. */
export type ChatMode = 'talk' | 'detail' | 'none'
export const chatModes = (): { value: ChatMode; label: string }[] => [
  { value: 'talk', label: t('대화만', 'Messages only') },
  { value: 'detail', label: t('상세 진행', 'Every step') },
  { value: 'none', label: t('대화 숨기기', 'Hide chats') }
]
export const toChatMode = (value: unknown): ChatMode => chatModes().find((m) => m.value === value)?.value ?? 'talk'

export type View = {
  /** 바꿀 때마다 1씩 는다. 늦게 온 예전 설정을 가려낸다. */
  rev: number
  /** 고른 작업 공간. 빈 글이면 자동 */
  chosen: string
  /** 작업자를 놓는 순서 */
  order: Order
  mode: ChatMode
  /** 작업자 칸을 놓는 모양 */
  layout: Layout
  perRow: number
  masters: MasterModes
  showDone: boolean
  /** 오르카가 지시에 붙이는 영어 안내문까지 보기 */
  guide: boolean
  /** 작업자마다 쓰는 모델(예: Opus 5.6) 보기 */
  showModel: boolean
  /** 에이전트마다 사용량 보기, 남은 양으로 볼지 쓴 양으로 볼지 */
  showUsage: boolean
  usageAs: UsageAs
  /** 컴퓨터 알림을 띄울 때 */
  alerts: AlertMode
  /** 마스터가 답을 마쳤거나 기다릴 때도 알리기 */
  alertMaster: boolean
  /** 진행 중인 작업자의 일한 시간 보기, 그 모양, 직접 적은 모양 */
  showTime: boolean
  timeFormat: TimeFormat
  timeText: string
  /** 고정한 작업자, 고정한 순서대로 */
  fixed: string[]
  onlyFixed: boolean
  agents: AgentModes
}

const TIME_FORMATS: TimeFormat[] = ['full', 'minutes', 'digital', 'custom']
const texts = (value: unknown) => (Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [])

function toModes(raw: unknown, hidden: unknown): AgentModes {
  // 0.10.0 까지는 숨긴 에이전트 이름만 `hidden` 에 두었다.
  if (!raw || typeof raw !== 'object') return Object.fromEntries(texts(hidden).map((name) => [name, 'off' as const]))
  return Object.entries(raw).reduce((all, [name, mode]) => withMode(all, name, String(mode)), {})
}

/** 저장된 값이 없거나 이상해도 쓸 수 있는 설정으로 만든다. */
export function toView(raw: unknown): View {
  const v = (raw ?? {}) as Partial<Record<keyof View | 'hidden' | 'showMaster', unknown>>
  return {
    rev: typeof v.rev === 'number' && v.rev > 0 ? v.rev : 0,
    chosen: typeof v.chosen === 'string' ? v.chosen : '',
    order: toOrder(v.order),
    mode: toChatMode(v.mode),
    layout: layouts().find((l) => l.value === v.layout)?.value ?? 'side',
    perRow: PER_ROW.find((n) => n === v.perRow) ?? 0,
    masters: toMasters(v.masters, v.showMaster),
    showDone: v.showDone === true,
    guide: v.guide === true,
    showModel: v.showModel !== false,
    showUsage: v.showUsage !== false,
    usageAs: toUsageAs(v.usageAs),
    alerts: toAlertMode(v.alerts),
    alertMaster: v.alertMaster === true,
    showTime: v.showTime !== false,
    timeFormat: TIME_FORMATS.find((f) => f === v.timeFormat) ?? 'full',
    timeText: typeof v.timeText === 'string' ? v.timeText.slice(0, MAX_TIME_TEXT) : '',
    fixed: texts(v.fixed),
    onlyFixed: v.onlyFixed === true,
    agents: toModes(v.agents, v.hidden)
  }
}

/** 바뀐 것만 고른다. 다른 화면에서 막 바꾼 값을 덮지 않으려고 쓴다. */
export function changes(before: View, after: View): Partial<View> {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof View]))
  ) as Partial<View>
}
