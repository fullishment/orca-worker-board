// 사이드바에서 고르는 설정. 고친 것은 「적용」을 누르기 전까지 초안으로만 둔다.
// 고른 작업 공간, 고정한 작업자, 켜기/끄기는 설정이 아니라 지금 상태라 담지 않는다.
import { toView, type View } from './view.ts'

const NOW_ONLY = ['rev', 'chosen', 'fixed', 'onlyFixed'] as const
export type Prefs = { view: Omit<View, (typeof NOW_ONLY)[number]>; quietMinutes: number; autoTidyHours: number; showWork: boolean }

const within = (value: unknown, least: number, most: number, usual: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most ? value : usual

export function prefsOf(view: View, quietMinutes: number, autoTidyHours: number, showWork: boolean): Prefs {
  const { rev: _rev, chosen: _chosen, fixed: _fixed, onlyFixed: _onlyFixed, ...rest } = view
  return { view: rest, quietMinutes, autoTidyHours, showWork }
}
/** 저장된 값이 이상해도 쓸 수 있게 고친다. 저장한 적이 없으면 null */
export function toPrefs(raw: unknown): Prefs | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Partial<Record<keyof Prefs, unknown>>
  const hours = [0, 1, 3, 12, 24].find((n) => n === p.autoTidyHours) ?? 3
  return prefsOf(toView(p.view), within(p.quietMinutes, 1, 120, 10), hours, p.showWork === true)
}
/** 기본 설정: 대화만, 나란히, 끝나면 접기, 모델과 시간은 보기, 마스터 대화는 숨기기 */
export const basicPrefs = (): Prefs => toPrefs({})!

/** 설정 하나를 한 줄로 편 것. 에이전트마다 고르는 것은 'agents:Codex' 처럼 따로 센다. null 은 고르지 않음 */
export type Draft = Readonly<Record<string, unknown>>
const MAPS = ['agents', 'masters'] as const
function flat({ view, ...rest }: Prefs): Record<string, unknown> {
  const { agents, masters, ...plain } = view
  const all: Record<string, unknown> = { ...plain, ...rest }
  for (const [map, values] of [['agents', agents], ['masters', masters]] as const) {
    for (const [name, value] of Object.entries(values)) all[`${map}:${name}`] = value
  }
  return all
}
/** 지금 설정에 초안을 얹는다. 초안에 없는 것은 그 사이 나눠보기에서 바꾼 값을 따른다. */
export function withDraft(now: Prefs, draft: Draft): Prefs {
  const all = { ...flat(now), ...draft }
  const view: Record<string, unknown> = {}
  const maps: Record<string, Record<string, unknown>> = { agents: {}, masters: {} }
  for (const [key, value] of Object.entries(all)) {
    const map = MAPS.find((name) => key.startsWith(`${name}:`))
    if (!map) view[key] = value
    else if (value !== null) maps[map]![key.slice(map.length + 1)] = value
  }
  return toPrefs({ ...all, view: { ...view, ...maps } })!
}
/** 겉으로 달라지지 않는 것은 뺀다. 격자가 아닐 때의 칸 수, 직접 입력이 아닐 때의 글, 꺼진 채인 마스터, 알림을 껐을 때의 마스터 알림 */
function seen(prefs: Prefs): Record<string, unknown> {
  const all = flat(prefs)
  const { layout, perRow, timeFormat, timeText, masters, alerts, alertMaster } = prefs.view
  all.perRow = layout === 'grid' ? perRow : 0
  all.timeText = timeFormat === 'custom' ? timeText : ''
  all.alertMaster = alerts !== 'none' && alertMaster
  for (const [name, on] of Object.entries(masters)) if (name !== '*' && on === (masters['*'] ?? false)) delete all[`masters:${name}`]
  return all
}
const differ = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => a[key] !== b[key])
/** 겉으로 같은 것은 담지 않는다. 담아 두면 나중에 다른 화면에서 바꾼 값을 몰래 되돌린다. */
export const draftOf = (now: Prefs, next: Prefs): Draft => {
  const after = flat(next)
  const visible = new Set(differ(seen(now), seen(next)))
  // 모든 마스터의 값이 바뀌면 하나씩 고른 마스터의 값도 함께 담아야 한다.
  const isAllMasters = visible.has('masters:*')
  return Object.fromEntries(differ(flat(now), after)
    .filter((key) => visible.has(key) || (isAllMasters && key.startsWith('masters:')))
    .map((key) => [key, after[key] ?? null]))
}
/** 눈에 띄게 다른 설정의 수 */
export const changedKeys = (a: Prefs, b: Prefs) => differ(seen(a), seen(b))
export const countChanges = (a: Prefs, b: Prefs) => changedKeys(a, b).length
export const samePrefs = (a: Prefs, b: Prefs) => countChanges(a, b) === 0
