// 진행 중인 작업자의 일한 시간을 고른 모양으로 적는다.
import { t } from './i18n.ts'

export type TimeFormat = 'full' | 'minutes' | 'digital' | 'custom'
export const timeFormats = (): { value: TimeFormat; label: string }[] => [
  { value: 'full', label: t('8분 24초째', '8m 24s') },
  { value: 'minutes', label: t('8분째 · 초 없이', '8m · no seconds') },
  { value: 'digital', label: t('8:24 · 시계처럼', '8:24 · like a clock') },
  { value: 'custom', label: t('직접 입력', 'Write your own') }
]
export const MAX_TIME_TEXT = 40
export const defaultTimeText = () => t('{분}분 {초}초', '{m}m {s}s')

const UNITS: Record<string, 'h' | 'm' | 's'> = { h: 'h', hh: 'h', 시: 'h', m: 'm', mm: 'm', 분: 'm', s: 's', ss: 's', 초: 's' }
const HOLE = /\{(hh?|mm?|ss?|시|분|초)\}/g
/** 직접 적은 모양에 시간이 들어갈 자리가 있는지 */
export const hasTime = (text: string) => text.search(HOLE) >= 0

const two = (n: number) => String(n).padStart(2, '0')
/** 적지 않은 큰 단위는 다음 단위에 더한다. '{분}' 만 적으면 1시간 5분은 65가 된다. */
function fill(text: string, seconds: number): string {
  const used = new Set([...text.matchAll(HOLE)].map((m) => UNITS[m[1]!]))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((used.has('h') ? seconds % 3600 : seconds) / 60)
  const s = used.has('m') ? seconds % 60 : used.has('h') ? seconds % 3600 : seconds
  return text.replace(HOLE, (_, name: string) => {
    const n = { h, m, s }[UNITS[name]!]
    return name.length === 2 ? two(n) : String(n)
  })
}

export function clock(seconds: number, format: TimeFormat = 'full', text = ''): string {
  const s = Math.max(0, Math.floor(seconds))
  if (format === 'custom' && hasTime(text)) return fill(text, s)
  if (format === 'digital') return fill(s < 3600 ? '{m}:{ss}' : '{h}:{mm}:{ss}', s)
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60]
  if (d) return t(`${d}일 ${h}시간째`, `${d}d ${h}h`)
  if (h) return t(`${h}시간 ${m}분째`, `${h}h ${m}m`)
  if (format === 'minutes') return m ? t(`${m}분째`, `${m}m`) : t('방금 시작', 'just started')
  return m ? t(`${m}분 ${s % 60}초째`, `${m}m ${s % 60}s`) : t(`${s}초째`, `${s}s`)
}
