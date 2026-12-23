// 나눠보기의 칸 목록을 정한다. 마스터가 맨 앞, 그 뒤로 급한 순서.
import { t } from './i18n.ts'
import { comparing, type Order } from './order.ts'
import type { Group, State } from './protocol.ts'
import { keyOf } from './tidy.ts'
import { isAway, isMasterOn, isMasterShown, type MasterModes, type AgentMode, type AgentModes } from './view.ts'
import { agentName, familyOf, logoOf, masterFamilyOf, masterStatus, modelName, quietHint, workerStatus } from './words.ts'

export type Person = {
  /** 일이 끝나도 바뀌지 않는 값. 고정과 펼침을 이 값으로 기억한다. */
  id: string
  session: string
  role: string
  /** 작업자가 아닌 대화(마스터 포함) */
  master: boolean
  /** 그 작업 공간의 첫 대화. 작업자가 있으면 마스터다. */
  lead: boolean
  title: string
  state: State
  status: string
  agent: string
  /** 모델 이름. 모르면 빈 글 */
  model: string
  logo: string
  /** 켜고 끄는 에이전트 묶음 */
  family: string
  note: string
  /** 대화를 숨겼을 때의 메모. 요청과 작업자가 쓴 말을 뺀다. */
  fact: string
  at: number
  quiet: number
  stopped: boolean
  tidied: boolean
  closable: boolean
}

export function people(group: Group): Person[] {
  const masters = group.masters.map((m, i): Person => ({
    id: m.session || m.id,
    session: m.session,
    role: i === 0 && group.workers.length ? t('마스터', 'Coordinator') : t('대화', 'Chat'),
    master: true,
    lead: i === 0,
    title: m.title,
    state: m.state,
    status: masterStatus(m),
    agent: agentName(m.agent),
    model: modelName(m.model ?? ''),
    logo: logoOf(m.agent, m.session),
    family: masterFamilyOf(m.agent, m.session),
    note: m.request ? t(`요청: ${m.request}`, `Request: ${m.request}`) : '',
    fact: '',
    at: m.at,
    quiet: 0,
    stopped: false,
    tidied: false,
    closable: false
  }))
  const noteOf = (w: Group['workers'][number], detail: string) =>
    [w.via && t(`부른 작업자: ${w.via}`, `Started by: ${w.via}`), w.state === 'working' && detail, w.quiet && quietHint(), w.closed && t('닫힌 대화 · 기록만 볼 수 있습니다', 'Closed chat · history only')].filter(Boolean).join(' · ')
  const workers = group.workers.map((w): Person => ({
    id: keyOf(w),
    session: w.session,
    // 누가 어떻게 불렀든 마스터가 아니면 모두 같은 작업자다.
    role: t('작업자', 'Worker'),
    master: false,
    lead: false,
    title: w.title,
    state: w.state,
    status: workerStatus(w),
    agent: agentName(w.agent),
    model: modelName(w.model ?? ''),
    logo: logoOf(w.agent, w.session),
    family: familyOf(w.agent, w.session),
    note: noteOf(w, w.detail),
    fact: noteOf(w, w.said ? '' : w.detail),
    at: w.at,
    quiet: w.quiet,
    stopped: !!w.stopped,
    tidied: !!w.tidied,
    closable: !!w.closable
  }))
  return [...masters.slice(0, 1), ...workers, ...masters.slice(1)]
}

export type View = {
  /** 마스터 대화도 볼 에이전트 */
  masters?: MasterModes
  showDone: boolean
  /** 끝났지만 잠시 펼쳐 둔 칸 */
  expanded: ReadonlySet<string>
  /** 고정한 순서대로 */
  fixed: readonly string[]
  onlyFixed: boolean
  /** 에이전트마다 고른 보기 */
  agents?: AgentModes
  order?: Order
}

export type Family = { name: string; count: number; /** 그중 지금 일하는 작업자 */ busy: number; /** 숨기면 놓칠 수 있는, 아직 안 끝난 작업자 */ active: number; alerts: number; failed: boolean; mode?: AgentMode; /** 지금 이 에이전트가 맡은 마스터 대화. 없으면 undefined */ master?: { role: string; on: boolean } }

/** 에이전트별 보기 버튼. 숨긴 쪽에 급한 일이 생겨도 알 수 있게 건수를 함께 준다. */
export function families(
  workers: readonly { family: string; state: State; quiet: number; tidied: boolean; fixed: boolean }[], modes: AgentModes,
  masters: readonly { family: string; role: string }[] = [], masterModes: MasterModes = {}
): Family[] {
  const found = new Map<string, Family>()
  const blank = (name: string): Family => ({ name, count: 0, busy: 0, active: 0, alerts: 0, failed: false, mode: modes[name] })
  // 마스터와 작업자가 같은 에이전트면 버튼 하나로 묶는다.
  for (const { family, role } of masters) {
    // 여러 대화 가운데 하나라도 마스터를 맡았으면 마스터로 적는다.
    if (!found.has(family) || role === t('마스터', 'Coordinator')) found.set(family, { ...blank(family), master: { role, on: isMasterOn(masterModes, family) } })
  }
  for (const w of workers) {
    // 이름을 알아내는 중인 작업자로 버튼을 만들면 떴다가 사라진다.
    if (!w.family) continue
    const f = found.get(w.family) ?? blank(w.family)
    if (!w.tidied) f.count++
    if (!w.tidied && w.state === 'working') f.busy++
    if (!w.tidied && !w.fixed && w.state !== 'done') f.active++
    // 고정한 작업자는 꺼도 보이므로 알릴 것이 없다.
    if (!w.fixed && (w.state === 'needs' || w.state === 'failed' || w.quiet)) f.alerts++
    if (!w.fixed && w.state === 'failed') f.failed = true
    found.set(w.family, f)
  }
  return [...found.values()].filter((f) => f.count || f.mode || f.master)
    .sort((a, b) => Number(!!b.master) - Number(!!a.master) || a.name.localeCompare(b.name))
}

const RECENT = 3
/** 고정한 작업자는 끝나도, 다른 작업 공간을 골라도 맨 앞에 남긴다. */
export function split(groups: readonly Group[], current: Group | undefined, view: View) {
  const { showDone, expanded, fixed } = view
  const modes = view.agents ?? {}
  // 직접 고정한 작업자는 에이전트를 숨겨도 남긴다. 마스터는 아래 here 에서 이미 걸렀다.
  const isHidden = (p: Person) => !p.master && isAway(modes[p.family], p.state)
  const isKept = (p: Person) => !p.master && !p.tidied && modes[p.family] === 'pin'
  const named = (g: Group) => people(g).map((p) => ({ ...p, note: [g.name, p.note].filter(Boolean).join(' · '), fact: [g.name, p.fact].filter(Boolean).join(' · ') }))
  const everyone = current ? people(current) : []
  const seen = everyone.filter((p) => !p.master || isMasterShown(view.masters ?? {}, modes, p.family, p.state))
  // 마스터의 자리는 그대로 두고 작업자끼리만 순서를 바꾼다.
  const team = seen.filter((p) => !p.master).sort(comparing(view.order ?? 'urgent'))
  const here = seen.map((p) => (p.master ? p : team.shift()!))
  const away = groups
    .filter((g) => g !== current)
    .flatMap((g) =>
      named(g).filter((p) => !p.master && fixed.includes(p.id))
    )
  const all = [...here, ...away]
  const pinned = fixed.flatMap((id) => all.filter((p) => p.id === id))
  // 고정한 작업자가 하나도 안 보이면 빈 화면이 되지 않게 평소처럼 보여 준다.
  const onlyFixed = view.onlyFixed && (pinned.length > 0 || here.some(isKept))
  const staysOpen = (p: Person) =>
    p.lead || isKept(p) || (!p.tidied && !onlyFixed && (showDone || p.state !== 'done'))
  // 일하는 작업자가 없으면 빈 화면 대신 최근에 끝난 작업자를 펼쳐 둔다.
  const loose = here.filter((p) => !p.master && !p.tidied && !fixed.includes(p.id) && !isHidden(p))
  const recent = pinned.length || loose.some(staysOpen) ? [] : [...loose].sort((a, b) => b.at - a.at).slice(0, RECENT)
  const isOpen = (p: Person) => expanded.has(p.id) || staysOpen(p) || recent.includes(p)
  const isTidied = (p: Person) => p.tidied && !expanded.has(p.id)
  const free = here.filter((p) => !fixed.includes(p.id) && !isHidden(p))
  const rest = free.filter((p) => !isTidied(p))
  return {
    open: [...pinned, ...rest.filter(isOpen)],
    folded: rest.filter((p) => !isOpen(p)),
    pinned,
    /** 「고정한 작업자만」을 고를 수 있는지 */
    hasFixed: pinned.length > 0 || here.some(isKept),
    agents: families(
      here.filter((p) => !p.master).map((p) => ({ ...p, fixed: fixed.includes(p.id) })), modes,
      everyone.filter((p) => p.master), view.masters
    ),
    /** 「접기」를 누르면 실제로 접히는 칸 */
    foldable: new Set(rest.filter((p) => expanded.has(p.id) && !staysOpen(p) && !recent.includes(p)).map((p) => p.id)),
    tidied: free.filter(isTidied)
  }
}
