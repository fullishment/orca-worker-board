// 에이전트마다 남은 사용량. 오르카가 이미 알고 있는 한도 비율만 읽는다. 계정 정보는 담지 않는다.
import { currentLang, t } from './i18n.ts'
import { agentName } from './words.ts'

/** 한도 하나. window 는 한도가 도는 시간(분), 모르면 0. left 는 남은 비율(%) */
export type Limit = { window: number; left: number; resets: number }
export type Usage = { family: string; limits: Limit[] }

/** 사용량을 남은 양으로 볼지 쓴 양으로 볼지 */
export type UsageAs = 'left' | 'used'
export const usageChoices = (): { value: UsageAs; label: string }[] => [
  { value: 'left', label: t('남은 사용량', 'Usage left') },
  { value: 'used', label: t('쓴 사용량', 'Usage so far') }
]
export const toUsageAs = (value: unknown): UsageAs => (value === 'used' ? 'used' : 'left')
export const amountOf = ({ left }: Limit, as: UsageAs) => (as === 'used' ? 100 - left : left)

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

function toLimit(raw: unknown, now: number): Limit | null {
  if (!isRecord(raw) || typeof raw.usedPercent !== 'number' || !Number.isFinite(raw.usedPercent)) return null
  const resets = typeof raw.resetsAt === 'number' ? raw.resetsAt : 0
  // 이미 다시 채워진 한도의 예전 값은 틀린 값이다.
  if (resets && resets <= now) return null
  const minutes = typeof raw.windowMinutes === 'number' ? raw.windowMinutes : 0
  // 코덱스 무료 요금제처럼 적힌 시간보다 늦게 채워지면 그 시간은 맞지 않는다.
  const window = resets && resets - now > (minutes + 5) * 60_000 ? 0 : minutes
  // 거의 다 썼는데 1% 남은 것을 0%로, 조금 쓴 것을 100%로 적지 않는다.
  const left = Math.max(0, Math.min(100, 100 - raw.usedPercent))
  return { window, left: left > 0 && left < 1 ? 1 : Math.floor(left), resets }
}

/** `orca account list` 의 답에서 남은 비율만 꺼낸다. */
export function toUsage(answer: unknown, now: number): Usage[] {
  const all = isRecord(answer) && isRecord(answer.rateLimits) ? answer.rateLimits : {}
  return Object.entries(all).flatMap(([name, raw]) => {
    if (!isRecord(raw)) return []
    const limits = [raw.session, raw.weekly, raw.monthly].flatMap((x) => toLimit(x, now) ?? [])
    return limits.length ? [{ family: agentName(name), limits }] : []
  })
}

/** 읽어 둔 사이에 다시 채워진 한도를 뺀다. 예전 값은 더는 맞지 않는다. */
export const freshUsage = (usage: readonly Usage[], now: number): Usage[] =>
  usage.map((u) => ({ ...u, limits: u.limits.filter((l) => !l.resets || l.resets > now) })).filter((u) => u.limits.length)

export function limitName({ window }: Limit): string {
  if (!window) return t('한도', 'Limit')
  if (window >= 40_000) return t('월간', 'Monthly')
  if (window === 10_080) return t('주간', 'Weekly')
  const hours = Math.round(window / 60)
  return hours >= 48 ? t(`${Math.round(hours / 24)}일`, `${Math.round(hours / 24)}-day`) : t(`${hours}시간`, `${hours}-hour`)
}

/** 다시 채워지는 때. 하루 안이면 시각만, 더 멀면 날짜와 시각 */
export function resetText({ resets }: Limit, now = Date.now()): string {
  if (!resets || resets <= now) return ''
  const isSoon = resets - now < 86_400_000
  const at = new Date(resets).toLocaleString(currentLang() === 'ko' ? 'ko-KR' : 'en-US', {
    ...(isSoon ? {} : { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit'
  })
  return t(`${at}에 다시 채워짐`, `refills ${isSoon ? 'at' : 'on'} ${at}`)
}
export const isLow = ({ left }: Limit) => left <= 20
