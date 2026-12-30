// 오른쪽 사이드바 화면. 자료는 src/worker.ts 가 모아 준다.
import {
  atom, Badge, Box, Button, Callout, Card, Collapsible, EmptyState, env, Heading, IconButton, Image, Input, Link, plugin, read,
  Progress, RelativeTime, Row, Select, Separator, set, settings, Spinner, Stack, Switch, Text, type PanelContext
} from 'orca'
import { alertModes, toAlertMode } from './alerts'
import { clock, defaultTimeText, hasTime, MAX_TIME_TEXT, timeFormats } from './clock'
import { setLang, t } from './i18n'
import type { Board, Group, JobRow, Master, State, WorkerRow } from './protocol'
import { comparing, orders, toOrder } from './order'
import { families } from './people'
import { basicPrefs, changedKeys, countChanges, draftOf, prefsOf, samePrefs, withDraft, type Draft, type Prefs } from './prefs'
import { keyOf } from './tidy'
import { amountOf, limitName, resetText, toUsageAs, usageChoices, type Usage } from './usage'
import { agentModes, changes, chatModes, isAway, isMasterOn, isMasterShown, layouts, PER_ROW, perRowLabel, toChatMode, toView, withMaster, withMode, type View } from './view'
import { agentName, familyLabel, familyOf, logoOf, masterFamilyOf, masterStatus, masterSwitch, modelName, quietHint, stateLabel, workerStatus } from './words'

const POLL_MS = 5_000
const FEEDBACK = 'https://github.com/fullishment/orca-worker-board/issues/new/choose'
const board = atom<Board | null>(null)
const failure = atom('')
/** 누른 일이 안 됐을 때의 알림. 현황을 다시 읽어도 지우지 않고, 다음에 누를 때 지운다. */
const trouble = atom('')
const loading = atom(false)
/** 나눠보기와 함께 쓰는 보기 설정 */
const shared = atom<View>(toView(null))
/** 늦게 온 예전 설정이 새 설정을 덮지 않게 한다. */
function receive(view: View): void {
  if (view.rev < read(shared).rev) return
  set(shared, view)
  trim()
}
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
  set(trouble, '')
  try {
    await settings.set('enabled', on)
    await load()
  } catch (e) {
    set(trouble, e instanceof Error ? e.message : String(e))
  }
}

async function tidyUp(workers: WorkerRow[], hide = true): Promise<void> {
  set(trouble, '')
  try {
    accept(await plugin.request('tidy.set', { ids: workers.map(keyOf), hide }, { timeoutMs: 60_000 }))
  } catch (e) {
    set(trouble, t('정리하지 못했습니다: ', 'Could not archive: ') + (e instanceof Error ? e.message : String(e)))
  }
}

/** 오르카 설정에 있는 값. 여기서 바꿔도 같은 값이 바뀐다. */
const showWork = atom(false)
const quietMinutes = atom(10)
const autoTidyHours = atom(3)
async function loadSettings(): Promise<void> {
  const [work, quiet, tidy] = await Promise.all([settings.get('showWork'), settings.get('quietMinutes'), settings.get('autoTidyHours')])
  set(showWork, work === true)
  set(quietMinutes, typeof quiet === 'number' ? quiet : 10)
  set(autoTidyHours, typeof tidy === 'number' ? tidy : 3)
  trim()
}
async function openColumns(): Promise<void> {
  set(trouble, '')
  try {
    await plugin.request('columns.open')
  } catch (e) {
    set(trouble, t('나눠보기를 열지 못했습니다: ', 'Could not open the split view: ') + (e instanceof Error ? e.message : String(e)))
  }
}

export function setup(ctx: PanelContext): () => void {
  set(trouble, '')
  ctx.subscriptions.push(plugin.on('board.changed', accept))
  // 설정 화면이나 명령으로 켜고 꺼도 바로 따라간다.
  ctx.subscriptions.push(settings.onDidChange(() => {
    void loadSettings().catch(() => undefined)
    void load()
  }))
  ctx.subscriptions.push(plugin.on('view.changed', ({ view }) => receive(view)))
  void loadSettings().catch(() => undefined)
  void plugin.request('view.get').then(receive, () => undefined)
  void plugin.request('prefs.get').then((prefs) => set(saved, prefs), () => undefined)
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
  const { agents, masters } = nextPrefs().view
  const all = families(
    workers.map((w) => ({ family: familyOf(w.agent, w.session), state: w.state, quiet: w.quiet, tidied: !!w.tidied, fixed: !!w.fixed })), agents,
    leads.map((m) => ({ family: masterFamilyOf(m.agent, m.session), role: t('마스터', 'Coordinator') })), masters
  )
  return all.map((f) => (
    <Stack key={f.name} gap="xs">
      <Select
        value={f.mode ?? 'auto'} options={agentModes().map(({ value, label }) => ({ value, label }))}
        label={`${familyLabel(f.name)}${f.master ? ` (${f.master.role})` : ''}${f.count ? t(` · 진행 ${f.busy} · 전체 ${f.count}`, ` · ${f.busy} working · ${f.count} total`) : t(' · 작업자 없음', ' · no workers')}${f.mode === 'off' && f.alerts ? t(` · 살펴볼 일 ${f.alerts}`, ` · ${f.alerts} to check`) : ''}`}
        onChange={(value) => pickView({ agents: withMode(agents, f.name, value) })}
      />
      {f.master ? (
        <Switch
          label={`${familyLabel(f.name)} · ${masterSwitch(true, f.mode)}`} checked={f.master.on} disabled={f.mode === 'off'}
          onChange={(on) => pickView({ masters: withMaster(masters, f.name, on) })}
        />
      ) : null}
    </Stack>
  ))
}

function GroupView({ group }: { group: Group }) {
  const workers = group.workers.filter(isShown).sort(comparing(read(shared).order))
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

/** 저장해 둔 설정, 아직 적용하지 않은 설정, 적용하는 중인지 */
const saved = atom<Prefs | null>(null)
const draft = atom<Draft>({})
const applying = atom(false)
const nowPrefs = () => prefsOf(read(shared), read(quietMinutes), read(autoTidyHours), read(showWork))
/** 화면에 보이는 설정. 고르는 중인 것까지 얹은 것이다. */
const nextPrefs = () => withDraft(nowPrefs(), read(draft))
const pick = (next: Prefs) => set(draft, draftOf(nowPrefs(), next))
/** 이미 지금 설정과 같아진 것은 초안에서 뺀다. */
function trim(): void {
  if (Object.keys(read(draft)).length) pick(nextPrefs())
}
function pickView(patch: Partial<Prefs['view']>): void {
  const next = nextPrefs()
  pick({ ...next, view: { ...next.view, ...patch } })
}

/** 중간에 실패하면 적용하지 못한 것만 초안에 남아 다시 누를 수 있다. */
async function apply(): Promise<void> {
  const next = nextPrefs()
  const sent = read(draft)
  set(applying, true)
  set(trouble, '')
  try {
    const view = read(shared)
    const patch = changes(view, { ...view, ...next.view })
    if (Object.keys(patch).length) receive(await plugin.request('view.set', { patch, by: 'panel' }))
    const now = nowPrefs()
    for (const key of ['quietMinutes', 'autoTidyHours', 'showWork'] as const) if (now[key] !== next[key]) await settings.set(key, next[key])
    await loadSettings()
    // 적용하는 사이에 새로 고친 것은 남긴다.
    set(draft, Object.fromEntries(Object.entries(read(draft)).filter(([key, value]) => !(key in sent) || sent[key] !== value)))
  } catch (e) {
    await loadSettings().catch(() => undefined)
    set(trouble, t('설정을 다 적용하지 못했습니다. 다시 「적용」을 눌러 주세요: ', 'Not all settings were applied. Press “Apply” again: ') + (e instanceof Error ? e.message : String(e)))
    return
  } finally {
    set(applying, false)
  }
  await load(true)
}

async function savePrefs(): Promise<void> {
  set(trouble, '')
  try {
    set(saved, await plugin.request('prefs.save', { prefs: nowPrefs() }))
  } catch (e) {
    set(trouble, t('설정을 저장하지 못했습니다: ', 'Could not save the settings: ') + (e instanceof Error ? e.message : String(e)))
  }
}

/** 위에는 늘 두고, 설정이 길어 바꾼 것이 있을 때만 맨 아래에도 둔다. */
function ApplyBar({ place }: { place: 'top' | 'bottom' }) {
  const count = countChanges(nowPrefs(), nextPrefs())
  const isBusy = read(applying)
  if (place === 'bottom' && !count) return null
  return (
    <Stack gap="xs">
      <Row gap="xs" wrap>
        <Button key={`apply-${place}`} size="sm" disabled={isBusy || !count} onPress={apply}>{count ? t(`적용 (${count})`, `Apply (${count})`) : t('적용', 'Apply')}</Button>
        <Button key={`cancel-${place}`} size="sm" variant="ghost" disabled={isBusy || !count} onPress={() => { set(draft, {}); set(trouble, '') }}>{t('취소', 'Cancel')}</Button>
      </Row>
      <Text muted size="xs">{count ? t(`바꾼 설정 ${count}개를 아직 적용하지 않았습니다.`, `${count} not applied yet.`) : t('아래 항목을 눌러 바꾼 뒤 「적용」을 누르세요.', 'Open an item below, change it, then press “Apply”.')}</Text>
    </Stack>
  )
}

function SavedSettings() {
  const now = nowPrefs()
  const next = nextPrefs()
  const mine = read(saved)
  const isBusy = read(applying)
  const isPending = !samePrefs(now, next)
  const isSaved = !!mine && samePrefs(mine, now)
  const hint = isPending
    ? t('「적용」을 누르면 쓰이고, 그 뒤에 저장할 수 있습니다.', 'Press “Apply” to use these settings; after that you can save them.')
    : !mine
      ? t('아직 저장한 설정이 없습니다. 「지금 설정 저장」을 누르면 나중에 불러올 수 있습니다.', 'No saved settings yet. Press “Save current” to load them later.')
      : isSaved
        ? t('저장해 둔 설정을 쓰는 중입니다.', 'You are using your saved settings.')
        : t('불러온 뒤 「적용」을 눌러야 바뀝니다. 하나씩 고정한 작업자는 그대로입니다.', 'Loaded settings change nothing until you press “Apply”. Workers you pinned one by one stay pinned.')
  return (
    <Collapsible
      title={t('설정 저장과 불러오기', 'Save and load settings')}
      description={isPending ? t('바꾼 것을 먼저 적용', 'Apply your changes first') : isSaved ? t('저장한 설정을 쓰는 중', 'Using your saved settings') : mine ? t('저장한 설정 있음', 'You have saved settings') : t('저장한 설정 없음', 'Nothing saved')}
    >
     <Stack gap="xs">
      <Row gap="xs" wrap>
        <Button size="sm" variant="outline" disabled={isBusy || samePrefs(basicPrefs(), next)} onPress={() => pick(basicPrefs())}>{t('기본 설정', 'Defaults')}</Button>
        <Button size="sm" variant="outline" disabled={isBusy || !mine || samePrefs(mine, next)} onPress={() => mine && pick(mine)}>{t('저장한 설정', 'Saved settings')}</Button>
        <Button size="sm" variant="ghost" disabled={isBusy || isPending || isSaved} onPress={savePrefs}>{isSaved ? t('저장됨', 'Saved') : t('지금 설정 저장', 'Save current')}</Button>
      </Row>
      <Text muted size="xs">{hint}</Text>
     </Stack>
    </Collapsible>
  )
}

function TimeSettings() {
  const { view } = nextPrefs()
  const text = view.timeText
  return (
    <>
      <Switch label={t('일한 시간 보기', 'Show working time')} checked={view.showTime} onChange={(showTime) => pickView({ showTime })} />
      {view.showTime ? (
        <Select
          label={t('시간 모양', 'Time format')} value={view.timeFormat} options={timeFormats()}
          onChange={(value) => {
            const timeFormat = timeFormats().find((f) => f.value === value)?.value ?? 'full'
            const timeText = view.timeText || defaultTimeText()
            pickView(timeFormat === 'custom' ? { timeFormat, timeText } : { timeFormat })
          }}
        />
      ) : null}
      {view.showTime && view.timeFormat === 'custom' ? (
        <Stack gap="xs">
          <Input
            label={t('직접 입력', 'Your format')} value={text} maxLength={MAX_TIME_TEXT} placeholder={defaultTimeText()} invalid={!hasTime(text)}
            onChange={(timeText) => pickView({ timeText })}
          />
          <Text muted size="xs">
            {hasTime(text)
              ? t(`8분 24초면 「${clock(504, 'custom', text)}」, 1시간 5분 3초면 「${clock(3903, 'custom', text)}」`, `8m 24s shows “${clock(504, 'custom', text)}”, 1h 5m 3s shows “${clock(3903, 'custom', text)}”`)
              : t('시간이 들어갈 자리가 없어 기본 모양으로 나옵니다.', 'No place for the time, so the default format is used.')}
          </Text>
          <Text muted size="xs">{t('쓸 수 있는 자리: {시} {분} {초}. 두 자리로 맞추려면 {hh} {mm} {ss}', 'Use {h} {m} {s}, or {hh} {mm} {ss} for two digits')}</Text>
        </Stack>
      ) : null}
    </>
  )
}

/** 알림 시험의 답 */
const tried = atom('')
async function tryAlert(): Promise<void> {
  set(trouble, '')
  set(tried, '')
  try {
    const { delivered } = await plugin.request('alert.test')
    set(tried, delivered
      ? t('시험 알림을 보냈습니다. 안 보이면 컴퓨터 설정의 알림에서 오르카가 켜져 있는지, 방해 금지가 켜져 있지 않은지 확인해 주세요.', 'Test sent. If you do not see it, check that notifications for Orca are on in your computer’s settings and that Do Not Disturb is off.')
      : t('알림이 뜨지 않았습니다. 오르카와 컴퓨터의 알림 설정을 확인해 주세요.', 'The notification was not shown. Check the notification settings of Orca and your computer.'))
  } catch (e) {
    set(trouble, t('알림을 띄우지 못했습니다: ', 'Could not show a notification: ') + (e instanceof Error ? e.message : String(e)))
  }
}
function AlertSettings() {
  const { alerts, alertMaster } = nextPrefs().view
  return (
    <>
      <Select label={t('알릴 때', 'Notify when')} value={alerts} options={alertModes()} onChange={(mode) => pickView({ alerts: toAlertMode(mode) })} />
      {alerts === 'none' ? null : (
        <>
          <Switch label={t('마스터도 알리기', 'Coordinators too')} checked={alertMaster} onChange={(on) => pickView({ alertMaster: on })} />
          <Text muted size="xs">{t('작업자가 없어도, 직접 대화하는 에이전트가 답을 마쳤거나, 확인을 기다리거나, 실패하면 알립니다.', 'Tells you when an agent you chat with finishes its turn, needs you or fails, even without workers.')}{alertMaster ? t(' 오르카의 알림과 겹치면 오르카 설정의 알림에서 작업 완료와 확인 필요를 끄세요.', ' If Orca tells you the same thing, turn off its task complete and needs input notifications in Orca’s settings.') : ''}</Text>
          <Text muted size="xs">{t('현황판이 닫혀 있어도 뜨고, 숨긴 작업자도 알립니다.', 'Shown even when the board is closed. Includes hidden workers.')}{alerts === 'all' ? t(' 「모두 끝남」은 작업 공간마다 알립니다.', ' “All done” is told per workspace.') : ''}</Text>
          <Row><Button size="xs" variant="outline" onPress={tryAlert}>{t('알림 시험', 'Test notification')}</Button></Row>
          {read(tried) ? <Text muted size="xs">{read(tried)}</Text> : null}
        </>
      )}
    </>
  )
}

/** 에이전트마다 남은 사용량 */
function UsageView({ usage }: { usage: Usage[] }) {
  const as = read(shared).usageAs
  return (
    <Collapsible title={labelOf(usageChoices(), as)} defaultOpen>
     <Stack gap="sm">
      {usage.flatMap(({ family, limits }) => limits.map((limit, i) => (
        <Stack key={`${family}-${i}`} gap="none">
          <Progress label={`${familyLabel(family)} · ${limitName(limit)} ${amountOf(limit, as)}%`} value={amountOf(limit, as)} />
          {limit.resets ? <Text muted size="xs">{resetText(limit)}</Text> : null}
        </Stack>
      )))}
     </Stack>
    </Collapsible>
  )
}

/** 접어 두어도 지금 무엇으로 되어 있는지 한 줄로 보이는 설정 묶음 */
const joined = (...parts: (string | false)[]) => parts.filter(Boolean).join(' · ')
const labelOf = (options: readonly { value: string; label: string }[], value: string) => options.find((o) => o.value === value)?.label ?? ''
function agentSummary({ agents, masters }: Prefs['view'], leads: Master[]): string {
  const modes = Object.entries(agents).map(([name, mode]) => `${familyLabel(name)} ${agentModes().find((m) => m.value === mode)!.short}`)
  const isOn = leads.map((m) => masterFamilyOf(m.agent, m.session)).some((name) => isMasterOn(masters, name) && agents[name] !== 'off')
  return joined(...modes, isOn && t('마스터 대화 켬', 'coordinator chat on')) || t('모두 기본', 'All default')
}
function infoSummary(view: Prefs['view']): string {
  return joined(
    view.showTime && (view.timeFormat === 'custom' && !hasTime(view.timeText) ? t('일한 시간(모양 확인)', 'Working time (check format)') : t('일한 시간', 'Working time')), view.showUsage && labelOf(usageChoices(), view.usageAs), view.showModel && t('모델 버전', 'Model versions'),
    view.guide && view.mode !== 'none' && t('영어 안내문', 'Added instructions')
  ) || t('없음', 'None')
}

/** 묶음마다 든 설정. 접혀 있어도 어디를 바꿨는지 보이게 한다. */
const LOOK = ['mode', 'layout', 'perRow', 'order', 'showWork']
const AGENTS = ['agents', 'masters']
const INFO = ['showTime', 'timeFormat', 'timeText', 'showUsage', 'usageAs', 'showModel', 'guide']
const DONE = ['autoTidyHours', 'showDone', 'quietMinutes']
const plainLabel = (label: string) => label.replace(/^[▥▤▦] /, '')

function Settings({ masters, workers }: { masters: Master[]; workers: WorkerRow[] }) {
  const next = nextPrefs()
  const { view, quietMinutes: quiet, autoTidyHours: tidyAfter } = next
  const changed = changedKeys(nowPrefs(), next).map((key) => key.split(':')[0]!)
  const mark = (keys: string[], text: string) => (changed.some((key) => keys.includes(key)) ? `${t('바꿈', 'Changed')} · ${text}` : text)
  return (
    <Stack gap="md">
      <Separator />
      <Text weight="semibold">{t('설정', 'Settings')}</Text>
      <ApplyBar place="top" />
      <Collapsible title={t('화면 모양', 'Look')} description={mark(LOOK, joined(labelOf(chatModes(), view.mode), plainLabel(labelOf(layouts(), view.layout)), labelOf(orders(), view.order)))}>
        <Stack gap="sm">
          <Select
            label={t('대화 내용', 'Chat content')} value={view.mode} onChange={(mode) => pickView({ mode: toChatMode(mode) })}
            options={chatModes()}
          />
          {view.mode === 'none' ? <Text muted size="xs">{t('누가 무슨 일을 얼마나 하고 있는지만 작은 칸으로 보여 줍니다.', 'Shows only who is working on what, and for how long, in small cards.')}</Text> : null}
          <Select
            label={t('칸 배치', 'Layout')} value={view.layout} options={layouts()}
            onChange={(value) => pickView({ layout: layouts().find((l) => l.value === value)?.value ?? 'side' })}
          />
          {view.layout === 'grid' ? (
            <Select
              label={t('격자 칸 수', 'Grid columns')} value={String(view.perRow)} onChange={(n) => pickView({ perRow: Number(n) })}
              options={PER_ROW.map((n) => ({ value: String(n), label: perRowLabel(n) }))}
            />
          ) : null}
          <Select label={t('작업자 순서', 'Worker order')} value={view.order} options={orders()} onChange={(order) => pickView({ order: toOrder(order) })} />
          <Switch label={t('사이드바에도 작업자 목록 보기', 'List workers in this sidebar too')} checked={next.showWork} onChange={(on) => pick({ ...next, showWork: on })} />
        </Stack>
      </Collapsible>
      <Collapsible title={t('에이전트별 보기', 'Agents')} description={mark(AGENTS, agentSummary(view, masters))}>
        <Stack gap="sm">
          <Text muted size="xs">{t('에이전트마다 작업자를 보일지 고릅니다. 숫자는 모든 작업 공간을 더한 수입니다.', 'Choose how each agent’s workers are shown. Counts cover all workspaces.')}</Text>
          <AgentFilter workers={workers} leads={masters} />
        </Stack>
      </Collapsible>
      <Collapsible title={t('함께 보여 줄 정보', 'Details to show')} description={mark(INFO, infoSummary(view))}>
        <Stack gap="sm">
          <TimeSettings />
          <Switch label={t('사용량 보기', 'Show usage')} checked={view.showUsage} onChange={(showUsage) => pickView({ showUsage })} />
          {view.showUsage ? <Select label={t('사용량 표시', 'Usage display')} value={view.usageAs} options={usageChoices()} onChange={(as) => pickView({ usageAs: toUsageAs(as) })} /> : null}
          <Switch label={t('모델 버전 보기', 'Show model versions')} checked={view.showModel} onChange={(showModel) => pickView({ showModel })} />
          {view.mode === 'none' ? null : <Switch label={t('영어 안내문 보기', 'Show Orca’s added instructions')} checked={view.guide} onChange={(guide) => pickView({ guide })} />}
        </Stack>
      </Collapsible>
      <Collapsible title={t('컴퓨터 알림', 'Desktop notifications')} description={mark(['alerts', 'alertMaster'], joined(labelOf(alertModes(), view.alerts), view.alerts !== 'none' && view.alertMaster ? t('마스터도', 'coordinators too') : ''))}>
        <Stack gap="sm"><AlertSettings /></Stack>
      </Collapsible>
      <Collapsible
        title={t('끝난 작업자 · 소식 없음', 'Finished · no activity')}
        description={mark(DONE, joined(tidyAfter ? t(`끝나고 ${tidyAfter}시간 뒤 정리`, `Archive after ${tidyAfter} h`) : t('자동 정리 안 함', 'No auto archive'), t(`${quiet}분 소식 없으면 표시`, `flag after ${quiet} quiet min`), view.showDone && t('끝나도 펼침', 'keep finished open')))}
      >
        <Stack gap="sm">
          <Select label={t('끝난 작업자 자동 정리', 'Archive finished workers')} value={String(tidyAfter)} options={hours()} onChange={(n) => pick({ ...next, autoTidyHours: Number(n) })} />
          <Switch label={t('끝난 작업자도 펼치기', 'Open finished workers too')} checked={view.showDone} onChange={(showDone) => pickView({ showDone })} />
          <Select label={t('소식 없음으로 볼 시간', 'Flag no activity after')} value={String(quiet)} options={minutes(quiet)} onChange={(n) => pick({ ...next, quietMinutes: Number(n) })} />
        </Stack>
      </Collapsible>
      <SavedSettings />
      <ApplyBar place="bottom" />
    </Stack>
  )
}

export default function Panel() {
  setLang(env.locale)
  const data = read(board)
  const error = read(trouble) || read(failure)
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
      {data && !data.off && read(shared).showUsage && data.usage?.length ? <UsageView usage={data.usage} /> : null}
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
