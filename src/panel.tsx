// 오른쪽 사이드바 화면. 자료는 src/worker.ts 가 모아 준다.
import {
  atom, Badge, Box, Button, Callout, Card, Collapsible, EmptyState, env, Heading, IconButton, Image, Link, plugin, read,
  RelativeTime, Row, Select, Separator, set, settings, Spinner, Stack, Switch, Text, type PanelContext
} from 'orca'
import { setLang, t } from './i18n'
import type { Board, Group, JobRow, Master, State, WorkerRow } from './protocol'
import { families } from './people'
import { keyOf } from './tidy'
import { agentModes, isAway, isMasterShown, layouts, PER_ROW, perRowLabel, toView, withMaster, withMode, type View } from './view'
import { agentName, familyLabel, familyOf, logoOf, masterFamilyOf, masterStatus, masterSwitch, modelName, quietHint, stateLabel, workerStatus } from './words'

const POLL_MS = 5_000
const FEEDBACK = 'https://github.com/fullishment/orca-worker-board/issues/new/choose'
const board = atom<Board | null>(null)
const failure = atom('')
const loading = atom(false)
/** 나눠보기와 함께 쓰는 보기 설정 */
const shared = atom<View>(toView(null))
const isShown = (w: WorkerRow) => !!w.fixed || !isAway(read(shared).agents[familyOf(w.agent, w.session)], w.state)

const isLeadShown = (m: Master) => isMasterShown(read(shared).masters, read(shared).agents, masterFamilyOf(m.agent, m.session), m.state)

const TONE = {
  needs: 'warning', failed: 'danger', working: 'accent', waiting: 'neutral', done: 'success'
} as const

function accept(next: Board): void {
  // 늦게 온 예전 답이 새 화면을 덮지 않게 한다.
  const now = read(board)
  if (!now || next.at >= now.at) set(board, next)
  set(failure, '')
}

/** 워커에 알린 말. 워커가 만드는 글도 같은 말로 나오게 한다. */
let told = ''
async function tell(): Promise<void> {
  const { locale } = env
  if (told === locale) return
  setLang(locale)
  try {
    await plugin.request('lang.set', { locale })
    told = locale
  } catch {
    // 못 알려도 현황은 보여 준다. 다음에 읽을 때 다시 알린다.
  }
}

async function load(force = false): Promise<void> {
  if (force) set(loading, true)
  try {
    await tell()
    accept(await plugin.request('board.get', { force }, { timeoutMs: 60_000 }))
  } catch (e) {
    set(failure, e instanceof Error ? e.message : String(e))
  } finally {
    if (force) set(loading, false)
  }
}

async function power(on: boolean): Promise<void> {
  try {
    await settings.set('enabled', on)
    await load()
  } catch (e) {
    set(failure, e instanceof Error ? e.message : String(e))
  }
}

async function tidyUp(workers: WorkerRow[], hide = true): Promise<void> {
  try {
    accept(await plugin.request('tidy.set', { ids: workers.map(keyOf), hide }, { timeoutMs: 60_000 }))
  } catch (e) {
    set(failure, t('정리하지 못했습니다: ', 'Could not archive: ') + (e instanceof Error ? e.message : String(e)))
  }
}

/** 오르카 설정에 있는 값. 여기서 바꿔도 같은 값이 바뀐다. */
const showWork = atom(false)
const quietMinutes = atom(5)
const autoTidyHours = atom(3)
async function loadSettings(): Promise<void> {
  const [work, quiet, tidy] = await Promise.all([settings.get('showWork'), settings.get('quietMinutes'), settings.get('autoTidyHours')])
  set(showWork, work === true)
  set(quietMinutes, typeof quiet === 'number' ? quiet : 5)
  set(autoTidyHours, typeof tidy === 'number' ? tidy : 3)
}
async function change(key: 'showWork' | 'quietMinutes' | 'autoTidyHours', value: boolean | number): Promise<void> {
  try {
    await settings.set(key, value)
    await loadSettings()
    if (key !== 'showWork') await load(true)
  } catch (e) {
    set(failure, t('설정을 바꾸지 못했습니다: ', 'Could not change the setting: ') + (e instanceof Error ? e.message : String(e)))
  }
}
async function changeView(patch: Partial<View>): Promise<void> {
  try {
    set(shared, await plugin.request('view.set', { patch, by: 'panel' }))
  } catch (e) {
    set(failure, t('설정을 바꾸지 못했습니다: ', 'Could not change the setting: ') + (e instanceof Error ? e.message : String(e)))
  }
}

async function openColumns(): Promise<void> {
  try {
    await plugin.request('columns.open')
    set(failure, '')
  } catch (e) {
    set(failure, t('나눠보기를 열지 못했습니다: ', 'Could not open the split view: ') + (e instanceof Error ? e.message : String(e)))
  }
}

export function setup(ctx: PanelContext): () => void {
  ctx.subscriptions.push(plugin.on('board.changed', accept))
  // 설정 화면이나 명령으로 켜고 꺼도 바로 따라간다.
  ctx.subscriptions.push(settings.onDidChange(() => {
    void loadSettings().catch(() => undefined)
    void load()
  }))
  ctx.subscriptions.push(plugin.on('view.changed', ({ view }) => set(shared, view)))
  void loadSettings().catch(() => undefined)
  void plugin.request('view.get').then((view) => set(shared, view), () => undefined)
  void load()
  let busy = false
  const timer = setInterval(async () => {
    if (busy || !read(ctx.visible) || (read(board)?.off && told === env.locale)) return
    busy = true
    await load()
    busy = false
  }, POLL_MS)
  return () => clearInterval(timer)
}

function When({ at }: { at: number }) {
  return at ? <Text muted size="xs"><RelativeTime at={at} /></Text> : null
}

function Head({ agent, model = '', session, title, state, status, at }: { agent: string; model?: string; session: string; title: string; state: State | 'quiet' | 'stopped'; status: string; at: number }) {
  const logo = logoOf(agent, session)
  const name = [agentName(agent), read(shared).showModel && modelName(model)].filter(Boolean).join(' · ')
  return (
    <Box direction="row" gap="sm" align="start">
      {logo ? <Box shrink={false} width={26} height={26}><Image src={logo} alt={name} size="full" /></Box> : null}
      <Box direction="column" gap="none" grow minWidth={0}>
        <Text weight="semibold">{title}</Text>
        <Text muted size="xs">
          {[state === 'working' && status, name, state === 'working' && at && t('시작', 'started')].filter(Boolean).join(' · ')}
          {at ? <>{state === 'working' ? ' ' : name ? ' · ' : ''}<RelativeTime at={at} /></> : null}
        </Text>
        {/* 좁은 사이드바에서 제목을 밀어내지 않게 배지는 아래에 둔다. */}
        {state === 'working' ? null : (
          <Row><Badge tone={state === 'quiet' ? 'warning' : state === 'stopped' ? 'neutral' : TONE[state]}>{status}</Badge></Row>
        )}
      </Box>
      {state === 'working' ? <Box shrink={false}><Spinner label={status} labelHidden /></Box> : null}
    </Box>
  )
}

function MasterView({ master }: { master: Master }) {
  return (
    <Box direction="column" gap="xs" padding="sm" radius="md" background="muted">
      <Head agent={master.agent} model={master.model} session={master.session} title={master.title} state={master.state} status={masterStatus(master)} at={master.at} />
      {master.request && master.request !== master.title ? <Text size="sm">{t('요청: ', 'Request: ')}{master.request}</Text> : null}
      {master.report ? <Text muted size="xs">{t('최근 보고: ', 'Latest report: ')}{master.report}</Text> : null}
    </Box>
  )
}

function WorkerView({ worker }: { worker: WorkerRow }) {
  const notes = [worker.via && t(`부른 작업자: ${worker.via}`, `Started by: ${worker.via}`), worker.detail, worker.closed && t('닫힌 대화', 'Closed chat'), worker.quiet && quietHint()].filter(Boolean).join(' · ')
  return (
    <Box direction="column" gap="xs" padding="sm" radius="md" border={worker.state === 'failed' ? 'danger' : worker.state === 'needs' || worker.quiet ? 'warning' : true}>
      <Head
        agent={worker.agent} model={worker.model} session={worker.session} title={worker.title} at={worker.at}
        state={worker.quiet ? 'quiet' : worker.stopped ? 'stopped' : worker.state}
        status={workerStatus(worker)}
      />
      {notes ? <Text muted size="xs">{notes}</Text> : null}
    </Box>
  )
}

function JobView({ job }: { job: JobRow }) {
  return (
    <Box direction="column" gap="none" paddingY="xs">
      <Row justify="between" gap="xs">
        <Badge tone={TONE[job.state]}>{stateLabel(job.state)}</Badge>
        <When at={job.at} />
      </Row>
      <Text size="sm">{job.title}</Text>
      {job.result ? <Text muted size="xs">{t('결과: ', 'Result: ')}{job.result}</Text> : null}
    </Box>
  )
}

/** 에이전트마다 하나씩. 마스터를 맡은 에이전트에는 표시를 달고 마스터 대화도 켜고 끄게 한다. */
function AgentFilter({ workers, leads }: { workers: WorkerRow[]; leads: Master[] }) {
  const { agents, masters } = read(shared)
  const all = families(
    workers.map((w) => ({ family: familyOf(w.agent, w.session), state: w.state, quiet: w.quiet, tidied: !!w.tidied, fixed: !!w.fixed })), agents,
    leads.map((m) => ({ family: masterFamilyOf(m.agent, m.session), role: t('마스터', 'Coordinator') })), masters
  )
  return all.map((f) => (
    <Stack key={f.name} gap="xs">
      <Select
        value={f.mode ?? 'auto'} options={agentModes().map(({ value, label }) => ({ value, label }))}
        label={`${familyLabel(f.name)}${f.master ? ` (${f.master.role})` : ''}${f.count ? t(` · 진행 ${f.busy} · 전체 ${f.count}`, ` · ${f.busy} working · ${f.count} total`) : t(' · 작업자 없음', ' · no workers')}${f.mode === 'off' && f.alerts ? t(` · 살펴볼 일 ${f.alerts}`, ` · ${f.alerts} to check`) : ''}`}
        onChange={(value) => changeView({ agents: withMode(agents, f.name, value) }).then(() => load())}
      />
      {f.master ? (
        <Switch
          label={`${familyLabel(f.name)} · ${masterSwitch(true, f.mode)}`} checked={f.master.on} disabled={f.mode === 'off'}
          onChange={(on) => changeView({ masters: withMaster(masters, f.name, on) })}
        />
      ) : null}
    </Stack>
  ))
}

function GroupView({ group }: { group: Group }) {
  const workers = group.workers.filter(isShown)
  const away = group.workers.filter((w) => !isShown(w) && w.state !== 'done').length
  // 마스터는 켰을 때만 작업자 아래에 보여 준다. 나머지 대화는 접어 둔다.
  const [lead, ...rest] = group.masters
  const others = rest.filter(isLeadShown)
  const active = workers.filter((w) => w.state !== 'done')
  const done = workers.filter((w) => w.state === 'done' && !w.tidied)
  const tidied = workers.filter((w) => w.tidied)
  // 고정한 에이전트의 작업자는 한꺼번에 치우지 않는다.
  const loose = done.filter((w) => !w.fixed && read(shared).agents[familyOf(w.agent, w.session)] !== 'pin')
  return (
    <Card title={group.name} description={group.repo && group.repo !== group.name ? group.repo : undefined}>
      <Stack gap="sm">
        {lead && !isLeadShown(lead) ? (
          <Text muted size="xs">{t('마스터: ', 'Coordinator: ')}{[read(shared).showModel && modelName(lead.model ?? ''), masterStatus(lead)].filter(Boolean).join(' · ')}</Text>
        ) : null}
        {active.length ? <Text weight="semibold" size="sm">{t(`작업자 ${active.length}명`, `Workers: ${active.length}`)}</Text> : away ? null : <Text muted size="sm">{t('지금 일하는 작업자가 없습니다.', 'No workers are busy right now.')}</Text>}
        {away ? <Text muted size="sm">{t(`숨긴 에이전트의 작업자 ${away}명이 일하고 있거나 확인을 기다립니다.`, `Hidden workers that are busy or need you: ${away}`)}</Text> : null}
        {active.map((w) => <WorkerView key={w.id} worker={w} />)}
        {group.jobs.length ? (
          <Collapsible title={t(`시킨 일 ${group.jobTotal}건`, `Tasks: ${group.jobTotal}`)} description={group.jobTotal > group.jobs.length ? t(`최근 ${group.jobs.length}건 표시`, `Showing the latest ${group.jobs.length}`) : undefined}>
            <Stack gap="xs">{group.jobs.map((j) => <JobView key={j.id} job={j} />)}</Stack>
          </Collapsible>
        ) : null}
        {done.length ? (
          <Collapsible title={t(`끝난 작업자 ${done.length}명`, `Finished workers: ${done.length}`)}>
            <Stack gap="xs">
              {loose.length ? <Button size="xs" variant="outline" onPress={() => tidyUp(loose)}>{t('모두 정리', 'Archive all')}</Button> : null}
              {loose.length ? <Text muted size="xs">{t('화면에서만 치웁니다. 고정한 작업자는 남습니다.', 'Only clears them from view. Pinned workers stay.')}</Text> : null}
              {done.map((w) => <WorkerView key={w.id} worker={w} />)}
            </Stack>
          </Collapsible>
        ) : null}
        {tidied.length ? (
          <Collapsible title={t(`정리함 ${tidied.length}명`, `Archived: ${tidied.length}`)}>
            <Stack gap="xs">
              {tidied.map((w) => (
                <Row key={w.id} justify="between" gap="xs">
                  <Text size="sm">{w.title}</Text>
                  <Button size="xs" variant="ghost" onPress={() => tidyUp([w], false)}>{t('되돌리기', 'Restore')}</Button>
                </Row>
              ))}
            </Stack>
          </Collapsible>
        ) : null}
        {lead && isLeadShown(lead) ? (
          <Stack gap="xs">
            <Text weight="semibold" size="sm">{t('마스터', 'Coordinator')}</Text>
            <MasterView master={lead} />
          </Stack>
        ) : null}
        {others.length ? (
          <Collapsible title={t(`다른 대화 ${others.length}개`, `Other chats: ${others.length}`)}>
            <Stack gap="xs">{others.map((m) => <MasterView key={m.id} master={m} />)}</Stack>
          </Collapsible>
        ) : null}
      </Stack>
    </Card>
  )
}

const minutes = (now: number) =>
  [...new Set([3, 5, 10, 20, 30, 60, now])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: t(`${n}분`, `${n} min`) }))
const hours = () => [0, 1, 3, 12, 24].map((n) => ({ value: String(n), label: n ? t(`${n}시간 뒤`, `After ${n} h`) : t('하지 않음', 'Never') }))

function Settings({ masters, workers }: { masters: Master[]; workers: WorkerRow[] }) {
  const view = read(shared)
  const quiet = read(quietMinutes)
  return (
    <Stack gap="md">
      <Separator />
      <Text weight="semibold">{t('나눠보기 설정', 'Split view settings')}</Text>
      <Select
        label={t('대화 내용', 'Chat content')} value={view.mode} onChange={(mode) => changeView({ mode: mode === 'detail' ? 'detail' : 'talk' })}
        options={[{ value: 'talk', label: t('대화만', 'Messages only') }, { value: 'detail', label: t('상세 진행', 'Every step') }]}
      />
      <Select
        label={t('칸 배치', 'Layout')} value={view.layout} options={layouts()}
        onChange={(value) => changeView({ layout: layouts().find((l) => l.value === value)?.value ?? 'side' })}
      />
      {view.layout === 'grid' ? (
        <Select
          label={t('격자 칸 수', 'Grid columns')} value={String(view.perRow)} onChange={(n) => changeView({ perRow: Number(n) })}
          options={PER_ROW.map((n) => ({ value: String(n), label: perRowLabel(n) }))}
        />
      ) : null}
      <Text muted size="xs">{t('아래 숫자는 모든 작업 공간을 더한 수입니다.', 'Counts below cover all workspaces.')}</Text>
      <AgentFilter workers={workers} leads={masters} />
      <Switch label={t('끝난 작업자도 펼치기', 'Open finished workers too')} checked={view.showDone} onChange={(showDone) => changeView({ showDone })} />
      <Switch label={t('영어 안내문 보기', 'Show Orca’s added instructions')} checked={view.guide} onChange={(guide) => changeView({ guide })} />
      <Switch label={t('모델 버전 보기', 'Show model versions')} checked={view.showModel} onChange={(showModel) => changeView({ showModel })} />
      {view.showModel ? <Text muted size="xs">{t('확실히 알 수 있는 대화에만 모델이 나옵니다.', 'A model appears only when it is known for sure.')}</Text> : null}
      <Separator />
      <Text weight="semibold">{t('알림과 정리', 'Alerts and archiving')}</Text>
      <Select label={t('소식 없음으로 볼 시간', 'Flag no activity after')} value={String(quiet)} options={minutes(quiet)} onChange={(n) => change('quietMinutes', Number(n))} />
      <Select label={t('끝난 작업자 자동 정리', 'Archive finished workers')} value={String(read(autoTidyHours))} options={hours()} onChange={(n) => change('autoTidyHours', Number(n))} />
      <Separator />
      <Switch label={t('여기서 작업 내용 보기', 'Show the work here')} checked={read(showWork)} onChange={(on) => change('showWork', on)} />
    </Stack>
  )
}

export default function Panel() {
  setLang(env.locale)
  const data = read(board)
  const error = read(failure)
  const work = read(showWork)
  // 마스터를 숨기면 작업자가 없는 작업 공간도 뺀다.
  const groups = (data?.groups ?? []).filter((g) => g.masters.some(isLeadShown) || g.workers.length || g.jobs.length)
  const everyone = groups.flatMap((g) => g.workers.filter((w) => !w.tidied && isShown(w)))
  const count = (...states: State[]) => everyone.filter((p) => states.includes(p.state)).length
  const needs = count('needs')
  const failed = count('failed')
  const quiet = everyone.filter((w) => w.quiet).length
  const away = groups.flatMap((g) => g.workers).filter((w) => !isShown(w) && (w.state === 'needs' || w.state === 'failed' || w.quiet)).length
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>{t('작업자 현황판', 'Worker Board')}</Heading>
        <IconButton icon="refresh" label={t('새로 고침', 'Refresh')} variant="ghost" disabled={read(loading)} onPress={() => load(true)} />
      </Row>
      {error ? <Callout tone="danger" title={t('문제가 생겼습니다', 'Something went wrong')}>{error}</Callout> : null}
      {data?.warning ? <Callout tone="warning">{data.warning}</Callout> : null}
      {data && !data.off ? (
        <Row gap="xs" wrap>
          {needs ? <Badge tone="warning">{stateLabel('needs')} {needs}</Badge> : null}
          {failed ? <Badge tone="danger">{stateLabel('failed')} {failed}</Badge> : null}
          {quiet ? <Badge tone="warning">{t('소식 없음', 'No activity')} {quiet}</Badge> : null}
          {away ? <Badge tone="warning">{t('숨긴 곳 살펴볼 일', 'Hidden alerts')} {away}</Badge> : null}
          <Badge tone="accent">{stateLabel('working')} {count('working')}</Badge>
          <Badge>{stateLabel('done')} {count('done')}</Badge>
        </Row>
      ) : null}
      {data && !data.off ? <Button icon="open-external" onPress={openColumns}>{t('나눠보기 열기', 'Open split view')}</Button> : null}
      {data ? <Switch label={t('현황판 켜기', 'Board on')} checked={!data.off} onChange={power} /> : error ? null : <Spinner label={t('작업자를 찾는 중', 'Looking for workers')} />}
      {data?.off ? <EmptyState icon="pause" title={t('현황판이 꺼져 있습니다', 'The board is off')} description={t('작업자들은 그대로 일하고 있습니다.', 'Your workers keep working.')} /> : null}
      {data && !data.off ? <Settings masters={(data?.groups ?? []).flatMap((g) => g.masters)} workers={groups.flatMap((g) => g.workers)} /> : null}
      {data && !data.off && work && !groups.length ? (
        <EmptyState icon="agent" title={t('작업자가 없습니다', 'No workers')} description={t('마스터가 작업자를 부르면 여기에 나타납니다.', 'They appear here when the coordinator starts them.')} />
      ) : null}
      {work ? groups.map((g) => <GroupView key={g.id} group={g} />) : null}
      <Text size="xs"><Link href={FEEDBACK}>{t('의견 보내기 · 문제 알리기 (깃허브)', 'Send feedback or report a problem (GitHub)')}</Link></Text>
    </Stack>
  )
}
