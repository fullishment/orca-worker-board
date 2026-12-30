// 오르카 CLI 로 현황을 모은다. 작업자를 만들거나 멈추지 않으며, 끝난 대화를 닫는 것은 사용자가 누를 때뿐이다.
import { execFile } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { alertsOf, toKnown, type Alert, type Known } from './alerts.ts'
import { buildBoard, closedWorkers, remember, sessionOf, type RawDispatch, type RawTask, type RawWorktree, type PastInner, type Seen } from './board.ts'
import { toItems, type RawEntry } from './chat.ts'
import { currentLang, langOf, setLang, t } from './i18n.ts'
import { findInner, folderOf, innerVersion, isClaudeFolder, lastWrite, PAST_MS, pastInner, readInner, readTail, writtenAt } from './inner.ts'
import { innerAgent } from './words.ts'
import { kindOf, recordModel } from './records.ts'
import { antigravityModel, findTranscript, lastModel } from './models.ts'
import type { Board, Chat } from './protocol.ts'
import { toPrefs } from './prefs.ts'
import { freshUsage, toUsage, type Usage } from './usage.ts'
import { toView, type View } from './view.ts'
import { applyTidy, awake, keyOf, moveTidy, type Tidy } from './tidy.ts'

const FRESH_MS = 3_000
const TASKS_MS = 120_000
const MAX_PAGES = 20
/** 같은 대화를 다시 읽기까지 두는 틈과, 동시에 읽는 대화 수 */
const CHAT_MS = 6_000
const CHAT_READERS = 3
const MAX_CHATS = 12
/** 읽어 둔 대화를 기억하는 수. 오래 켜 두어도 쌓이지 않게 한다. */
const KEPT_CHATS = 40
/** 나눠보기 탭을 여는 파일. 작업 공간 폴더 기준 */
const TAB_FILE = 'agent-board/작업자.agentboard'
/** 위 파일이 없는 컴퓨터에서는 이 폴더에 만들어 연다. 안의 .gitignore 덕분에 저장소 변경으로 잡히지 않는다. */
const TAB_DIR = '.agentboard'
/** 탭 이름으로 보이므로 화면 말을 따른다. */
const tabName = () => t('작업자.agentboard', 'Workers.agentboard')
const madeFile = () => `${TAB_DIR}/${tabName()}`

export async function makeTabFile(root: string): Promise<string> {
  const dir = join(root, TAB_DIR)
  await mkdir(dir, { recursive: true })
  // 받아 온 저장소가 이 이름을 다른 곳으로 이어 두었으면 작업 공간 밖에 쓰게 되므로 멈춘다.
  if ((await lstat(dir)).isSymbolicLink()) throw new Error(t(`${TAB_DIR} 가 다른 폴더로 이어져 있어 열지 않았습니다`, `Not opened: ${TAB_DIR} is a link to another folder`))
  for (const [name, text] of [['.gitignore', '*\n'], [tabName(), t('작업자 나눠보기 탭을 여는 파일입니다. 지워도 다시 만들어집니다.\n', 'This file opens the split view of your workers. It is made again if you delete it.\n')]] as const) {
    const path = join(dir, name)
    // 이미 있거나 다른 곳으로 이어진 이름에는 쓰지 않는다. 'wx' 는 그 사이에 생긴 파일도 덮지 않는다.
    if (await lstat(path).then(() => true, () => false)) continue
    await writeFile(path, text, { encoding: 'utf8', flag: 'wx' }).catch((e: Error & { code?: string }) => {
      if (e.code !== 'EEXIST') throw e
    })
  }
  return madeFile()
}

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false

/** 오르카 실행 파일. 맥은 도우미 앱 안에서 돌 수 있어 위 폴더로 올라가며 찾는다. */
export function cliPath(env: Record<string, string | undefined> = process.env, execPath = process.execPath, platform: string = process.platform, has = isFile): string {
  const exe = platform === 'win32' ? 'orca.exe' : 'orca'
  const named = env.ORCA_CLI_COMMAND
  const bare = !!named && !/[\\/]/.test(named)
  // '.\\orca.exe' 처럼 지금 폴더에 기대는 경로는 쓰지 않는다.
  if (named && /^([a-z]:[\\/]|\/)/i.test(named) && has(named)) return named
  // 윈도우는 이름만 주면 지금 폴더의 파일부터 실행하므로, PATH 에 적힌 이 컴퓨터의 온전한 경로에서만 직접 찾는다.
  if (named && bare) {
    if (platform !== 'win32') return named
    const file = /\.exe$/i.test(named) ? named : `${named}.exe`
    const dirs = (env.PATH ?? env.Path ?? '').split(';').filter((dir) => /^[a-z]:[\\/]/i.test(dir))
    const found = dirs.map((dir) => join(dir, file)).find(has)
    if (found) return found
  }
  const places: string[] = []
  for (let dir = dirname(execPath), i = 0; i < 8; dir = dirname(dir), i++) {
    places.push(join(dir, 'resources', 'bin', exe), join(dir, 'Resources', 'bin', exe))
    if (dirname(dir) === dir) break
  }
  if (platform === 'win32' && env.LOCALAPPDATA) places.push(join(env.LOCALAPPDATA, 'Programs', 'orca', 'resources', 'bin', exe))
  if (platform === 'darwin') places.push('/Applications/Orca.app/Contents/Resources/bin/orca')
  // 리눅스의 'orca' 는 화면 읽기 프로그램일 수 있어 쓰지 않는다.
  // 윈도우에서 못 찾으면 이름만 돌려주지 않고, 없는 온전한 경로를 돌려주어 오류가 나게 한다.
  return places.find(has) ?? (platform === 'linux' ? 'orca-ide' : platform === 'win32' ? places[0]! : exe)
}

function cli<T>(...args: string[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, ORCA_ENVIRONMENT: undefined, ORCA_PAIRING_CODE: undefined }
    execFile(
      cliPath(),
      [...args, '--json'],
      { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 20_000, env },
      (error, stdout) => {
        try {
          const answer = JSON.parse(stdout) as { ok: boolean; result: T; error?: { message?: string } }
          if (answer.ok) resolve(answer.result)
          else reject(new Error(answer.error?.message ?? t('오르카가 오류를 돌려줬습니다', 'Orca returned an error')))
        } catch {
          reject(error ?? new Error(t('오르카 답을 읽지 못했습니다', 'Could not read the answer from Orca')))
        }
      }
    )
  })
}

type DispatchPage = { workers: RawDispatch[]; page?: { hasMore?: boolean; nextCursor?: string | null } }

export default function activate(orca: OrcaWorkerApi): void {
  let board: Board | null = null
  let running: Promise<Board> | null = null
  let seen: Seen[] | null = null
  let savedSeen = ''
  const dispatches = new Map<string, RawDispatch>()
  let scannedAll = false
  let tasks: RawTask[] = []
  let tasksKey = ''
  let tasksAt = 0
  /** 대화 id 별 마지막 변경 시각. 여기 있는 대화만 읽는다. */
  const updated = new Map<string, number>()
  /** 내부 작업자 번호 → 대화 파일, 마스터 → 그 파일들이 있는 폴더 */
  const innerFiles = new Map<string, string>()
  const innerMissedAt = new Map<string, { at: number; times: number }>()
  /** 못 찾은 기록은 15초부터 5분까지 점점 뜸하게 다시 찾는다. */
  const mayLook = (id: string) => {
    const missed = innerMissedAt.get(id)
    return !missed || Date.now() - missed.at >= Math.min(15_000 * 2 ** (missed.times - 1), 300_000)
  }
  const missed = (id: string) => void innerMissedAt.set(id, { at: Date.now(), times: (innerMissedAt.get(id)?.times ?? 0) + 1 })
  let innerDirs: Record<string, string> | null = null
  /** 닫힌 대화가 어떤 에이전트였는지. 바뀌지 않으므로 한 번만 묻고 저장한다. */
  let agentNames: Record<string, string> | null = null
  const askedNames = new Map<string, number>()
  const chats = new Map<string, { entries: RawEntry[]; error: string; version: string | number; readAt: number }>()

  const page = (cursor?: string | null) =>
    cli<DispatchPage>('orchestration', 'worker-list', '--full', '--limit', '100', ...(cursor ? ['--cursor', cursor] : []))

  /** 처음 한 번만 끝까지 읽고, 그 뒤로는 최신 100건만 갱신한다. */
  async function readDispatches(): Promise<RawDispatch[]> {
    let answer = await page()
    const newest = answer.workers
    const all = [...newest]
    for (let i = 1; !scannedAll && i < MAX_PAGES && answer.page?.hasMore && answer.page.nextCursor; i++) {
      answer = await page(answer.page.nextCursor)
      all.push(...answer.workers)
    }
    scannedAll = true
    const old = [...dispatches.values()]
    dispatches.clear()
    for (const d of [...all, ...old]) if (!dispatches.has(d.dispatchId)) dispatches.set(d.dispatchId, d)
    return newest
  }

  /** 일 목록은 크므로(수 MB) 배정이 달라졌거나 2분이 지났을 때만 다시 읽는다. */
  async function readTasks(newest: RawDispatch[]): Promise<void> {
    const key = newest.map((d) => `${d.dispatchId}:${d.workerState}:${d.dispatchStatus}`).join()
    if (key === tasksKey && Date.now() - tasksAt < TASKS_MS) return
    const runs = [...new Set(newest.map((d) => d.runId).filter((id): id is string => !!id))].slice(0, 5)
    const lists = await Promise.all(
      runs.map((run) => cli<{ tasks: RawTask[] }>('orchestration', 'task-list', '--run', run, '--full', '--brief'))
    )
    tasks = lists.flatMap((l) => l.tasks)
    tasksKey = key
    tasksAt = Date.now()
  }

  async function readSeen(): Promise<Seen[]> {
    if (!seen) {
      const stored = await orca.storage.get('seen')
      seen = Array.isArray(stored) ? (stored as unknown as Seen[]).filter((s) => s.agent) : []
    }
    return seen
  }

  /** 내부 작업자의 대화 파일을 찾는다. 끝난 작업자는 같은 폴더에서 찾는다. */
  async function readInnerList(worktrees: RawWorktree[]) {
    if (!innerDirs) innerDirs = ((await orca.storage.get('innerDirs')) as Record<string, string> | null) ?? {}
    const before = JSON.stringify(innerDirs)
    const agents = worktrees.flatMap((w) => w.agents ?? [])
    const present = new Set(agents.map((a) => a.paneKey))
    for (const key of Object.keys(innerDirs)) if (!present.has(key) || !isClaudeFolder(innerDirs[key]!)) delete innerDirs[key]
    for (const a of agents) {
      for (const { providerId: id, kind, agentType } of a.children ?? []) {
        if (!id || (kind && kind !== 'agent') || innerFiles.has(id) || !mayLook(id)) continue
        const agent = innerAgent(agentType, a.agentType) || 'claude'
        const file = await findInner(id, Object.values(innerDirs), agent)
        if (file) {
          innerFiles.set(id, file)
          if (kindOf(file) === 'claude') innerDirs[a.paneKey] = folderOf(file)
        } else missed(id)
      }
    }
    if (JSON.stringify(innerDirs) !== before) await orca.storage.set('innerDirs', innerDirs)
    const view = (await orca.storage.get('columns')) as { fixed?: string[] } | null
    const keep = new Set((view?.fixed ?? []).map((id) => id.replace(/^inner:/, '')))
    const past = (
      await Promise.all(Object.entries(innerDirs).map(([parent, dir]) => pastInner(dir, parent, Date.now(), keep)))
    ).flat()
    for (const p of past) innerFiles.set(p.id, p.file)
    return [...past.map(({ file: _file, ...rest }) => rest), ...(await pastRecords(present, keep))]
  }

  /** Claude 말고는 한 폴더에 모여 있지 않아, 전에 본 작업자의 번호로 찾는다. */
  async function pastRecords(present: ReadonlySet<string>, keep: ReadonlySet<string>): Promise<PastInner[]> {
    const found: PastInner[] = []
    for (const s of await readSeen()) {
      const id = s.record
      if (!id || s.agent === 'claude' || !present.has(s.parent) || (!keep.has(id) && Date.now() - s.at > PAST_MS)) continue
      if (!innerFiles.has(id)) {
        if (!mayLook(id)) continue
        const file = await findInner(id, [], s.agent)
        if (!file) {
          missed(id)
          continue
        }
        innerFiles.set(id, file)
      }
      found.push({ id, parent: s.parent, title: s.title, agent: s.agent, at: s.at })
    }
    return found
  }

  /** 화면이 늦어지지 않게 한 번에 6명까지만 묻는다. 나머지는 다음 갱신 때 채운다. */
  async function readNames(sessions: string[]): Promise<void> {
    agentNames ??= ((await orca.storage.get('agentNames')) as Record<string, string> | null) ?? {}
    const names = agentNames
    const ask = sessions.filter((id) => !names[id] && (askedNames.get(id) ?? 0) < 3).slice(0, 6)
    if (!ask.length) return
    await Promise.all(ask.map(async (id) => {
      askedNames.set(id, (askedNames.get(id) ?? 0) + 1)
      try {
        const { agent } = await cli<{ agent?: string }>('agent', 'read', id, '--limit', '1')
        if (agent) names[id] = agent
      } catch {
        // 이름을 몰라도 작업자는 보여 준다.
      }
    }))
    agentNames = Object.fromEntries(Object.entries(names).filter(([id]) => sessions.includes(id)))
    await orca.storage.set('agentNames', agentNames)
  }

  /** 대화 id → 모델. at 은 마지막으로 읽은 기록의 시각이나 배정 번호로, 같으면 다시 읽지 않는다. */
  let models: Record<string, { model: string; at: string; file?: string }> | null = null
  const askedModels = new Map<string, { times: number; at: number }>()
  let learning = false
  /** 자주 실패하는 것을 되풀이해 묻지 않게 점점 뜸하게 묻는다. */
  function mayAsk(key: string): boolean {
    const asked = askedModels.get(key) ?? { times: 0, at: 0 }
    if (asked.times && Date.now() - asked.at < Math.min(asked.times, 10) * 30_000) return false
    askedModels.set(key, { times: asked.times + 1, at: Date.now() })
    return true
  }

  /** Claude 는 기록 파일에서, 안티그래비티는 로그에서, 나머지는 오르카가 작업자를 부를 때 적어 둔 값에서 읽는다. */
  async function readModel(session: string, agent: string, now: Record<string, { model: string; at: string; file?: string }>): Promise<void> {
    const known = now[session]
    const inner = session.startsWith('inner:')
    let file = inner ? innerFiles.get(session.slice(6)) : known?.file && isClaudeFolder(known.file) ? known.file : undefined
    if (!inner && agent === 'claude') {
      const written = file ? await writtenAt(file) : 0
      // 대화가 다른 파일로 이어졌으면 다시 찾는다.
      if ((updated.get(session) ?? 0) - written > 600_000 && mayAsk(`file:${session}`)) {
        const { entries } = await cli<{ entries: RawEntry[] }>('agent', 'read', session, '--limit', '20')
        file = (await findTranscript(entries)) || file
      }
    }
    if (file) {
      const at = await innerVersion(file)
      if (known?.model && known.at === at && known.file === file) return
      const kind = kindOf(file)
      const tail = await readTail(file)
      const model = kind === 'claude' ? lastModel(tail, inner) : recordModel(tail, kind)
      if (model) now[session] = { model, at, file }
      if (model || known?.model) return
    }
    if (inner) return
    if (agent === 'antigravity') {
      const moved = updated.get(session) ?? 0
      const at = `log:${Math.floor(moved / 60_000)}`
      if (!moved || known?.at === at) return
      const model = await antigravityModel(moved)
      if (model) now[session] = { model, at }
      if (model || known) return
    }
    const dispatch = [...dispatches.values()].find((d) => sessionOf(d) === session)?.dispatchId
    if (!dispatch || (known && known.at === dispatch) || !mayAsk(dispatch)) return
    type Settings = { configured?: { model?: string | null } | null; runtime?: { model?: string | null } | null }
    const { settings } = await cli<{ settings?: Settings | null }>('orchestration', 'worker-show', '--dispatch', dispatch)
    const model = settings?.runtime?.model || settings?.configured?.model
    if (model) now[session] = { model, at: dispatch }
  }

  /** 목록이 늦어지지 않게 뒤에서 알아내고, 새로 안 것이 있으면 화면을 고친다. */
  async function learnModels({ groups }: Board): Promise<void> {
    if (learning) return
    learning = true
    try {
      if (!(await isOn()) || !(await readView()).showModel) return
      const rows = groups.flatMap((g) => [...g.masters, ...g.workers]).filter((r) => r.session)
      models ??= ((await orca.storage.get('models')) as typeof models) ?? {}
      const before = JSON.stringify(models)
      const now = Object.fromEntries(Object.entries(models).filter(([id]) => rows.some((r) => r.session === id)))
      for (const { session, agent } of rows) {
        if (!(await isOn())) return
        await readModel(session, agent, now).catch(() => undefined)
      }
      models = now
      if (JSON.stringify(now) === before) return
      await orca.storage.set('models', now)
      if (board && (await isOn())) orca.panels.post('board.changed', { ...(await tidied(board)), at: Date.now() })
    } catch {
      // 모델을 몰라도 작업자는 보여 준다. 다음 갱신 때 다시 한다.
    } finally {
      learning = false
    }
  }
  /** 남은 사용량. 오르카가 이미 읽어 둔 값을 1분에 한 번만 묻는다. */
  let usage: Usage[] = []
  let usageAt = 0
  async function learnUsage(): Promise<void> {
    if (Date.now() - usageAt < 60_000 || !(await isOn()) || !(await readView()).showUsage) return
    if (Date.now() - usageAt < 60_000) return
    usageAt = Date.now()
    const before = JSON.stringify(usage)
    try {
      usage = toUsage(await cli<unknown>('account', 'list'), Date.now())
    } catch {
      // 예전 오르카에는 이 명령이 없다. 오래된 값을 보여 주느니 비우고, 15초 뒤에 다시 묻는다.
      usage = []
      usageAt = Date.now() - 45_000
    }
    if (JSON.stringify(usage) === before || !board || !(await isOn())) return
    orca.panels.post('board.changed', { ...(await tidied(board)), at: Date.now() })
  }
  const withModels = (raw: Board): Board => {
    const add = <T extends { session: string }>(row: T) => (models?.[row.session] ? { ...row, model: models[row.session]!.model } : row)
    return { ...raw, groups: raw.groups.map((g) => ({ ...g, masters: g.masters.map(add), workers: g.workers.map(add) })) }
  }

  /** 알림은 한 번에 하나씩 살펴, 같은 일을 두 번 띄우지 않는다. */
  let known: Known | null | undefined
  let alertTurn: Promise<unknown> = Promise.resolve()
  const show = ({ title, body }: Alert) => orca.host.call('notifications.show', { title, body })
  async function tellNews(news: Board): Promise<void> {
    if (!(await isOn())) return
    if (known === undefined) known = toKnown(await orca.storage.get('alerted'))
    const before = JSON.stringify(known)
    const { alerts, alertMaster } = await readView()
    const next = alertsOf(news, known, alerts, alertMaster)
    known = next.known
    const failed = (e: Error) => orca.log(`${t('알림을 처리하지 못했습니다', 'Could not handle a notification')}: ${e.message}`)
    // 띄우다 실패해도 5초마다 되풀이하지 않게 먼저 적어 둔다. 적지 못해도 알림은 띄운다.
    if (JSON.stringify(known) !== before) await orca.storage.set('alerted', known).catch(failed)
    for (const alert of next.alerts) {
      await show(alert).catch(failed)
    }
  }

  async function collect(): Promise<Board> {
    const problems: string[] = []
    const orchestration = readDispatches()
      .then(readTasks)
      .catch((e: Error) => {
        problems.push(t(`시킨 일 기록을 읽지 못했습니다: ${e.message}`, `Could not read the task history: ${e.message}`))
      })
    const { worktrees } = await cli<{ worktrees: RawWorktree[] }>('worktree', 'ps', '--limit', '200')
    await orchestration
    updated.clear()
    for (const a of worktrees.flatMap((w) => w.agents ?? [])) {
      if (a.orcaSessionId) updated.set(a.orcaSessionId, a.updatedAt ?? 0)
    }
    const list = [...dispatches.values()]
    const view = (await orca.storage.get('columns')) as { fixed?: string[] } | null
    const closed = closedWorkers(list, tasks, worktrees, Date.now(), new Set(view?.fixed ?? []))
    for (const c of closed) updated.set(c.session, c.at)
    await readNames(closed.map((c) => c.session))
    for (const id of chats.keys()) if (!id.startsWith('inner:') && !updated.has(id)) chats.delete(id)
    const past = await readInnerList(worktrees).catch((e: Error) => {
      problems.push(t(`일부 작업자의 기록을 읽지 못했습니다: ${e.message}`, `Could not read some workers' history: ${e.message}`))
      return []
    })

    seen = remember(await readSeen(), worktrees, Date.now())
    // 관찰 시각만 바뀐 것은 저장하지 않는다.
    const digest = seen.map((s) => `${s.id}:${s.state}`).sort().join()
    if (digest !== savedSeen) {
      await orca.storage.set('seen', seen)
      savedSeen = digest
    }
    const liveInner = worktrees
      .flatMap((w) => w.agents ?? [])
      .flatMap((a) => a.children ?? [])
      .flatMap((c) => (c.providerId && innerFiles.has(c.providerId) ? [c.providerId] : []))
    const activity = new Map(
      await Promise.all(liveInner.map(async (id) => [id, await lastWrite(innerFiles.get(id)!)] as const))
    )
    const quietMinutes = Number(await orca.settings.get('quietMinutes')) || 10
    board = buildBoard({
      worktrees,
      dispatches: list,
      tasks,
      seen,
      workerSessions: new Set(list.map(sessionOf).filter(Boolean)),
      readable: new Set(innerFiles.keys()),
      past,
      closed,
      agentNames: agentNames ?? {},
      activity,
      quietMinutes,
      warning: problems.join(' '),
      now: Date.now()
    })
    const news = board
    alertTurn = alertTurn.then(() => tellNews(news)).catch(() => undefined)
    void learnModels(board)
    void learnUsage().catch(() => undefined)
    return board
  }

  const refresh = () => (running ??= collect().finally(() => (running = null)))

  /** 화면이 마지막으로 알려 준 말. 화면을 열기 전에 명령을 써도 그 말로 답한다. */
  const ready = orca.storage.get('locale').then((saved) => void (typeof saved === 'string' && setLang(saved)), () => undefined)
  orca.panels.handle('lang.set', async ({ locale }) => {
    await ready
    // 말이 그대로면 기다리지 않아야 화면이 늦게 뜨지 않는다.
    if (langOf(locale) !== currentLang()) {
      // 읽는 중이던 현황과 대화에는 예전 말이 섞이므로 끝난 뒤에 바꾸고 새로 읽는다.
      await reading
      while (running) await (running as Promise<Board>).catch(() => undefined)
      await alertTurn
      setLang(locale)
      board = null
      chats.clear()
    }
    if ((await orca.storage.get('locale')) !== locale) await orca.storage.set('locale', locale)
    return { lang: currentLang() }
  })

  const isOn = async () => {
    await ready
    return (await orca.settings.get('enabled')) !== false
  }
  const offBoard = (): Board => ({
    off: true, groups: [], counts: { needs: 0, working: 0, done: 0 }, warning: '', at: Date.now()
  })

  const readView = async () => toView(await orca.storage.get('columns'))
  async function readTidy(): Promise<Tidy> {
    const [saved, view, hours] = await Promise.all([
      orca.storage.get('tidy') as Promise<Partial<Tidy> | null>,
      readView(),
      orca.settings.get('autoTidyHours')
    ])
    return {
      hidden: saved?.hidden ?? [],
      kept: saved?.kept ?? [],
      fixed: view.fixed,
      agents: view.agents,
      hours: typeof hours === 'number' ? hours : 3
    }
  }
  const tidied = async (raw: Board) => {
    const tidy = await readTidy()
    const back = awake(raw, tidy.hidden)
    if (back.length) {
      tidy.hidden = tidy.hidden.filter((id) => !back.includes(id))
      await orca.storage.set('tidy', { hidden: [...tidy.hidden], kept: [...tidy.kept] })
    }
    return { ...applyTidy(withModels(raw), tidy, Date.now()), usage: (await readView()).showUsage ? freshUsage(usage, Date.now()) : [] }
  }

  orca.panels.handle('alert.test', async () => {
    await ready
    return show({ title: t('작업자 현황판', 'Worker Board'), body: t('알림이 이렇게 나옵니다.', 'Notifications look like this.') })
  })
  orca.panels.handle('view.get', readView)
  orca.panels.handle('prefs.get', async () => toPrefs(await orca.storage.get('prefs')))
  orca.panels.handle('prefs.save', async ({ prefs }) => {
    const saved = toPrefs(prefs)
    await orca.storage.set('prefs', saved)
    return saved
  })
  let viewTurn: Promise<unknown> = Promise.resolve()
  orca.panels.handle('view.set', ({ patch, by }) => {
    // 두 화면이 거의 동시에 바꿔도 하나씩 합친다.
    const turn = viewTurn.then(async (): Promise<View> => {
      const now = await readView()
      const view = toView({ ...now, ...patch, rev: now.rev + 1 })
      await orca.storage.set('columns', view)
      orca.panels.post('view.changed', { view, by })
      // 켜자마자 모델이 나오게 한다.
      if (patch.showModel && board) void learnModels(board)
      if (patch.showUsage !== undefined) {
        // 비워 두어야 다시 켰을 때 예전 값이 비치지 않고 새 값이 바로 나온다.
        usage = []
        usageAt = 0
        void learnUsage().catch(() => undefined)
      }
      return view
    })
    viewTurn = turn.catch(() => undefined)
    return turn
  })

  orca.panels.handle('tidy.set', async ({ ids, hide }) => {
    const { hidden, kept } = await readTidy()
    await orca.storage.set('tidy', moveTidy({ hidden, kept }, ids, hide))
    if (!(await isOn())) return offBoard()
    const next = { ...(await tidied(board ?? (await refresh()))), at: Date.now() }
    // 사이드바와 나눠보기가 함께 바뀌게 한다.
    orca.panels.post('board.changed', next)
    return next
  })

  orca.panels.handle('worker.close', async ({ id }) => {
    await ready
    // 누르는 사이 다시 일을 시작했을 수 있어 새로 읽고 판단한다.
    const now = await refresh()
    const row = now.groups.flatMap((g) => g.workers).find((w) => keyOf(w) === id)
    if (!row || row.closed) return { closed: true, message: t('이미 닫힌 대화입니다', 'This chat is already closed') }
    if (row.state !== 'done' || !row.closable) {
      return { closed: false, message: t('아직 일하는 중이거나 닫을 수 없는 대화라 그대로 두었습니다', 'Left open: it is still working or cannot be closed') }
    }
    const answer = await cli<{ state?: string; terminalState?: string }>(
      'orchestration', 'worker-release', '--dispatch', row.closable
    )
    await refresh()
    const open = board?.groups.some((g) => g.workers.some((w) => keyOf(w) === id && !w.closed))
    if (!open) {
      // 닫은 칸이 「끝난 작업자」로 되돌아와 안 닫힌 것처럼 보이지 않게 치운다.
      const { hidden, kept } = await readTidy()
      await orca.storage.set('tidy', moveTidy({ hidden, kept }, [id], true))
    }
    return open
      ? { closed: false, message: t('오르카가 닫기를 미뤘습니다', 'Orca put off closing it') + ` (${answer.state ?? answer.terminalState ?? t('이유 없음', 'no reason given')})` }
      : { closed: true, message: t('대화를 닫고 정리함으로 옮겼습니다. 기록은 정리함에서 다시 볼 수 있습니다', 'Closed the chat and moved it to Archived, where you can still read it') }
  })

  orca.panels.handle('board.get', async ({ force }) => {
    if (!(await isOn())) return offBoard()
    const next = board && !force && Date.now() - board.at < FRESH_MS ? board : await refresh()
    // 읽는 사이에 껐을 수 있다.
    return (await isOn()) ? tidied(next) : offBoard()
  })

  async function openColumns(): Promise<void> {
    await ready
    const { worktrees } = await cli<{ worktrees: RawWorktree[] }>('worktree', 'ps', '--limit', '200')
    const local = worktrees.filter((w) => w.path && existsSync(w.path))
    // 만든 사람의 컴퓨터에만 있는 한국어 이름의 파일
    const found = currentLang() === 'ko' ? local.find((w) => existsSync(join(w.path!, TAB_FILE))) : undefined
    const home = found ?? local.find((w) => w.isActive) ?? local.find((w) => existsSync(join(w.path!, madeFile()))) ?? local[0]
    if (!home) throw new Error(t('이 컴퓨터에 있는 작업 공간을 찾지 못했습니다. 오르카에서 폴더를 하나 연 뒤 다시 눌러 주세요', 'No workspace found on this computer. Open a folder in Orca, then try again'))
    const file = found ? TAB_FILE : await makeTabFile(home.path!)
    await orca.host.call('workspace.open', { workspaceId: home.worktreeId })
    await orca.host.call('editor.open', { workspaceId: home.worktreeId, path: file })
  }
  orca.panels.handle('columns.open', async () => {
    await openColumns()
    return { opened: true }
  })
  orca.commands.register('agent-board.open', async () => {
    await openColumns()
    return t('나눠보기를 열었습니다', 'Opened the split view')
  })
  orca.commands.register('agent-board.toggle', async () => {
    const next = !(await isOn())
    await orca.settings.set('enabled', next)
    return next ? t('작업자 현황판을 켰습니다', 'Worker Board is on') : t('작업자 현황판을 껐습니다', 'Worker Board is off')
  })

  async function readChat(session: string): Promise<void> {
    const file = session.startsWith('inner:') ? innerFiles.get(session.slice(6)) : undefined
    const version = file ? await innerVersion(file) : (updated.get(session) ?? 0)
    const known = chats.get(session)
    if (known && (known.version === version || Date.now() - known.readAt < CHAT_MS)) return
    let entries = known?.entries ?? []
    let error = ''
    try {
      entries = file
        ? await readInner(file)
        : (await cli<{ entries: RawEntry[] }>('agent', 'read', session, '--limit', '100')).entries
    } catch (e) {
      // 한 번 못 읽었다고 보던 내용을 지우지 않는다.
      error = (e as Error).message
    }
    chats.delete(session)
    chats.set(session, { entries, error, version: error ? -1 : version, readAt: Date.now() })
    // 방금 읽은 것이 맨 뒤로 가므로 앞쪽이 가장 오래 안 본 대화다.
    for (const old of [...chats.keys()].slice(0, -KEPT_CHATS)) chats.delete(old)
  }

  let reading: Promise<unknown> = Promise.resolve()
  orca.panels.handle('chat.get', async ({ sessions, detail, guide }) => {
    if (!(await isOn())) return {}
    if (!board) await refresh()
    const wanted = [...new Set(sessions)].filter((id) => updated.has(id) || (id.startsWith('inner:') && innerFiles.has(id.slice(6)))).slice(0, MAX_CHATS)
    // 요청이 겹쳐도 동시에 읽는 수가 늘지 않게 차례로 처리한다.
    const turn = reading.then(async () => {
      const queue = [...wanted]
      const reader = async () => {
        for (let id = queue.shift(); id; id = queue.shift()) await readChat(id)
      }
      await Promise.all(Array.from({ length: CHAT_READERS }, reader))
    })
    reading = turn.catch(() => undefined)
    await turn
    const answer: Record<string, Chat> = {}
    for (const id of wanted) {
      const chat = chats.get(id)
      if (chat) answer[id] = { items: toItems(chat.entries, !!detail, !!guide), error: chat.error }
    }
    return answer
  })

  // 화면이 닫혀 있어도 상태가 바뀔 때 기록을 남긴다.
  let timer: ReturnType<typeof setTimeout> | undefined
  orca.events.on('agent.status.changed', () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      try {
        if (!(await isOn())) return
        // 읽는 중이던 것에는 방금 바뀐 상태가 없을 수 있어 끝난 뒤 새로 읽는다.
        if (running) await (running as Promise<Board>).catch(() => undefined)
        const next = await refresh()
        // 할 일이 없으면 워커가 멈추므로, 알림까지 띄운 뒤에 마친다.
        await alertTurn
        if (await isOn()) orca.panels.post('board.changed', await tidied(next))
      } catch (e) {
        orca.log(`${t('갱신 실패', 'Refresh failed')}: ${(e as Error).message}`)
      }
    }, 800)
  })
}
