// 작업자를 놓는 순서
import { t } from './i18n.ts'
import type { State } from './protocol.ts'

export type Ranked = { state: State; at: number; quiet?: number }
const RANK: Record<State, number> = { needs: 0, failed: 1, working: 2, waiting: 3, done: 4 }
/** 소식이 끊긴 작업자는 실패 다음, 잘 진행 중인 작업자 앞에 둔다. */
const rank = (x: Ranked) => RANK[x.state] - (x.quiet ? 0.5 : 0)

/** 급한 것부터, 같은 상태면 최근 것부터 */
export const byUrgency = (a: Ranked, b: Ranked): number => rank(a) - rank(b) || b.at - a.at

export type Order = 'urgent' | 'longest' | 'newest'
export const orders = (): { value: Order; label: string }[] => [
  { value: 'urgent', label: t('급한 순서', 'Most urgent first') },
  { value: 'longest', label: t('오래 일한 순서', 'Longest working first') },
  { value: 'newest', label: t('최근 시작한 순서', 'Newest first') }
]
export const toOrder = (value: unknown): Order => orders().find((o) => o.value === value)?.value ?? 'urgent'

/** 시간 순서여도 확인 필요와 실패는 맨 앞이고, 그 뒤로 진행 중, 대기, 끝난 것 차례다. 끝난 것은 늘 최근 것부터이고, 시각을 모르면 그 안에서 맨 뒤다. */
export function comparing(order: Order): (a: Ranked, b: Ranked) => number {
  if (order === 'urgent') return byUrgency
  return (a, b) => {
    if (a.state !== b.state) return RANK[a.state] - RANK[b.state]
    if (!a.at || !b.at) return Number(!a.at) - Number(!b.at)
    return order === 'longest' && a.state === 'working' ? a.at - b.at : b.at - a.at
  }
}
