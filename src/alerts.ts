// 작업자가 막히거나 실패했을 때, 모두 끝났을 때, 마스터가 사용자를 기다릴 때 띄우는 컴퓨터 알림. 무엇을 알릴지만 정하고 띄우는 것은 워커가 한다.
import { t } from './i18n.ts'
import type { Board, Master, WorkerRow } from './protocol.ts'
import { keyOf } from './tidy.ts'
import { familyLabel, familyOf, stateLabel } from './words.ts'

export type AlertMode = 'none' | 'trouble' | 'all'
export const alertModes = (): { value: AlertMode; label: string }[] => [
  { value: 'none', label: t('끄기', 'Off') },
  { value: 'trouble', label: t('확인 필요 · 실패', 'Needs you or failed') },
  { value: 'all', label: t('확인 필요 · 실패 · 모두 끝남', 'Needs you, failed or all done') }
]
export const toAlertMode = (value: unknown): AlertMode => alertModes().find((m) => m.value === value)?.value ?? 'trouble'

/** 지난번에 본 것. 같은 일을 두 번 알리지 않으려고 저장한다. */
export type Known = {
  trouble: string[]
  busy: string[]
  /** 마스터 → '상태:요청의 짧은 표시'. 요청 글은 저장하지 않는다. */
  masters?: Record<string, string>
}
export type Alert = { title: string; body: string }

/** 오르카를 껐다 켰을 때 한참 지난 일을 알리지 않는다. */
const FRESH_MS = 10 * 60_000
const MAX_NAMES = 3

export function toKnown(raw: unknown): Known | null {
  const k = raw as Partial<Known> | null
  if (!Array.isArray(k?.trouble) || !Array.isArray(k.busy)) return null
  // 0.17.0 까지는 마스터를 적지 않았다. 없으면 지금 상태를 외우기만 한다.
  const masters = k.masters && typeof k.masters === 'object' && !Array.isArray(k.masters) ? { masters: k.masters } : {}
  return { trouble: k.trouble, busy: k.busy, ...masters }
}

const troubleOf = (w: WorkerRow): 'needs' | 'failed' | null => (w.state === 'needs' ? 'needs' : w.state === 'failed' || w.failed ? 'failed' : null)
const isBusy = (w: WorkerRow) => w.state === 'needs' || w.state === 'working' || w.state === 'waiting'

const markOf = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36)
/** 자리를 옮겨도 같은 대화면 같고, 같은 자리라도 다른 대화면 다르다. */
const masterKey = (m: Master) => m.session || m.id
/** 잠깐 사라졌다 돌아온 대화를 새것으로 보지 않게 기억하는 수 */
const KEPT_MASTERS = 100
const turnOf = (m: Master) => (m.state === 'needs' || m.state === 'failed' ? m.state : m.over ? 'done' : m.state === 'done' ? 'stopped' : 'busy')

/** 답을 마쳤거나, 확인을 기다리거나, 실패한 마스터 */
function masterAlerts(board: Board, before: Record<string, string>, isFresh: (m: Master) => boolean): Alert[] {
  const rows = board.groups.flatMap((g) => g.masters.map((m) => ({ m, group: g.name, turn: turnOf(m) }))).filter(({ m, turn }) => {
    if (turn === 'busy' || turn === 'stopped') return false
    // 뒤에서 명령이 돌고 있으면 at 은 일을 시작한 때다.
    if (m.state !== 'working' && !isFresh(m)) return false
    const [was, mark] = before[masterKey(m)]?.split(':') ?? []
    // 막 나타난 대화는 예전 것을 다시 연 것일 수 있어, 끝났다고 하지 않는다. 요청이 달라졌으면 일하는 모습을 못 보았어도 새로 마친 것이다.
    if (turn === 'done') return !!was && (was === 'busy' || was === 'needs' || mark !== markOf(m.request))
    return was !== turn || mark !== markOf(m.request)
  })
  const label = (turn: string) => (turn === 'done' ? t('답을 마쳤습니다', 'Finished its turn') : stateLabel(turn as 'needs' | 'failed'))
  const [first] = rows
  if (!first) return []
  if (rows.length === 1) return [{ title: [familyLabel(familyOf(first.m.agent, first.m.session)), label(first.turn)].filter(Boolean).join(' · '), body: `${first.m.title}\n${first.group}` }]
  const names = rows.slice(0, MAX_NAMES).map((r) => `${label(r.turn)}: ${r.m.title}`)
  const more = rows.length - names.length
  return [{
    title: t(`기다리는 대화 ${rows.length}개`, `${rows.length} chats are waiting for you`),
    body: [...names, ...(more ? [t(`그 밖에 ${more}개`, `and ${more} more`)] : [])].join('\n')
  }]
}

/** 새로 생긴 일만 알린다. 처음 볼 때(known 이 null)는 지금 상태를 외우기만 한다. */
export function alertsOf(board: Board, known: Known | null, mode: AlertMode, withMasters = false): { known: Known; alerts: Alert[] } {
  const isFresh = (w: { at: number }) => !w.at || board.at - w.at < FRESH_MS
  const rows = board.groups.flatMap((g) => g.workers.map((w) => ({ w, group: g.name, kind: troubleOf(w), key: `${keyOf(w)}:${troubleOf(w)}` })))
  const now = rows.filter((r) => r.kind)
  const busy = board.groups.filter((g) => g.workers.some(isBusy)).map((g) => g.id)
  // 일부를 못 읽었으면 사라진 것이 아닐 수 있어, 전에 본 것을 잊지 않는다.
  const keep = (before: string[] | undefined, after: string[]) => [...new Set([...(board.warning ? before ?? [] : []), ...after])]
  // 시킨 일 기록을 못 읽으면 작업자가 마스터로 보일 수 있어, 그동안은 마스터를 살피지 않는다.
  const seen = new Map(board.groups.flatMap((g) => g.masters.map((m) => [masterKey(m), `${turnOf(m)}:${markOf(m.request)}`] as const)))
  const gone = Object.entries(known?.masters ?? {}).filter(([key]) => !seen.has(key))
  const masters = board.warning ? known?.masters : Object.fromEntries([...gone, ...seen].slice(-Math.max(KEPT_MASTERS, seen.size)))
  const next: Known = { trouble: keep(known?.trouble, now.map((r) => r.key)), busy: keep(known?.busy, busy), ...(masters ? { masters } : {}) }
  if (!known || mode === 'none') return { known: next, alerts: [] }

  const alerts: Alert[] = withMasters && known.masters && !board.warning ? masterAlerts(board, known.masters, isFresh) : []
  const fresh = now.filter((r) => !known.trouble.includes(r.key) && isFresh(r.w))
  const [first] = fresh
  if (first && fresh.length === 1) {
    alerts.push({ title: [familyLabel(familyOf(first.w.agent, first.w.session)), stateLabel(first.kind!)].filter(Boolean).join(' · '), body: `${first.w.title}\n${first.group}` })
  } else if (first) {
    const names = fresh.slice(0, MAX_NAMES).map((r) => `${stateLabel(r.kind!)}: ${r.w.title}`)
    const more = fresh.length - names.length
    alerts.push({
      title: t(`살펴볼 작업자 ${fresh.length}명`, `${fresh.length} workers to check`),
      body: [...names, ...(more ? [t(`그 밖에 ${more}명`, `and ${more} more`)] : [])].join('\n')
    })
  }
  if (mode === 'all' && !board.warning) {
    // 실패만 있었으면 실패 알림으로 충분하다. 기록이 없는 내부 작업자는 끝나면 목록에서 사라져 시킨 일에서 찾는다.
    const over = board.groups.filter((g) => known.busy.includes(g.id) && !busy.includes(g.id) &&
      (g.workers.some((w) => !troubleOf(w) && isFresh(w)) || g.jobs.some((j) => j.state === 'done' && isFresh(j))))
    const nameOf = (g: Board['groups'][number]) => {
      const failed = g.workers.filter((w) => troubleOf(w) && isFresh(w)).length
      return failed ? t(`${g.name} (실패 ${failed}명)`, `${g.name} (${failed} failed)`) : g.name
    }
    if (over.length) alerts.push({ title: t('작업자가 모두 끝났습니다', 'All workers are done'), body: over.map(nameOf).join(', ') })
  }
  return { known: next, alerts }
}
