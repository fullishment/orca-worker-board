// 코덱스와 안티그래비티가 안에서 부른 작업자의 기록을 찾아 푼다. 읽기만 한다. (Claude 는 src/inner.ts)
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { RawEntry } from './chat.ts'
import { t } from './i18n.ts'

const home = () => process.env.USERPROFILE || process.env.HOME || ''
const exists = (file: string) => stat(file).then(() => true, () => false)
const list = (dir: string) => readdir(dir).catch(() => [] as string[])
const present = (dirs: (string | undefined)[]) => [...new Set(dirs.filter((dir): dir is string => !!dir))]

/** 오르카가 자료를 두는 폴더. 오르카가 띄운 에이전트의 기록이 이 안에 있을 수 있다. */
const orcaFolders = () =>
  present([
    process.env.ORCA_USER_DATA_PATH,
    process.env.APPDATA && join(process.env.APPDATA, 'orca'),
    home() && join(home(), 'Library', 'Application Support', 'orca'),
    home() && join(process.env.XDG_CONFIG_HOME || join(home(), '.config'), 'orca')
  ])

/** 코덱스는 번호(UUIDv7) 앞부분에 만든 시각이 있고, 그날의 폴더에 기록을 둔다. */
export function codexDays(id: string): string[][] {
  const at = parseInt(id.replaceAll('-', '').slice(0, 12), 16)
  if (id[14] !== '7' || !Number.isFinite(at)) return []
  // 폴더 날짜는 그 컴퓨터의 시간대를 따르므로 앞뒤 하루도 본다.
  return [0, -1, 1].map((shift) => {
    const day = new Date(at + shift * 86_400_000)
    return [String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')]
  })
}

async function findCodex(id: string): Promise<string> {
  const roots = present([process.env.CODEX_HOME, home() && join(home(), '.codex'), ...orcaFolders().map((dir) => join(dir, 'codex-runtime-home', 'home'))])
  for (const root of roots) {
    for (const day of codexDays(id)) {
      const dir = join(root, 'sessions', ...day)
      const name = (await list(dir)).find((file) => file.startsWith('rollout-') && file.endsWith(`-${id}.jsonl`))
      if (name) return join(dir, name)
    }
  }
  return ''
}

async function findAntigravity(id: string): Promise<string> {
  const roots = home() ? [join(home(), '.gemini', 'antigravity-cli')] : []
  for (const dir of orcaFolders()) roots.unshift(...(await list(join(dir, 'agy-sessions'))).map((name) => join(dir, 'agy-sessions', name)))
  for (const root of roots) {
    for (const name of ['transcript_full.jsonl', 'transcript.jsonl']) {
      const file = join(root, 'brain', id, '.system_generated', 'logs', name)
      if (await exists(file)) return file
    }
  }
  return ''
}

/** 기록 파일. 그 에이전트가 기록을 남기지 않거나 못 찾으면 빈 글 */
export const findRecord = async (id: string, agent: string): Promise<string> =>
  agent === 'codex' ? findCodex(id) : agent === 'antigravity' ? findAntigravity(id) : ''

export type Kind = 'claude' | 'codex' | 'antigravity'
export const kindOf = (file: string): Kind =>
  /[\\/]rollout-[^\\/]+$/.test(file) ? 'codex' : /[\\/]transcript(_full)?\.jsonl$/.test(file) ? 'antigravity' : 'claude'

/** 덜 쓰인 줄이나 잘린 줄은 건너뛴다. */
function* linesOf<T>(text: string): Generator<T> {
  for (const raw of text.split('\n')) {
    if (!raw.startsWith('{')) continue
    try {
      yield JSON.parse(raw) as T
    } catch {
      // 다음 줄로
    }
  }
}

/** 도구 하나의 기록을 만드는 일은 Claude 와 같은 규칙을 쓰므로 부르는 쪽이 준다. */
export type Shape = {
  tool(id: string | undefined, name: string | undefined, input: Record<string, unknown>): RawEntry
  result(text: string): string
}

type Content = string | { type?: string; text?: string }[] | null | undefined
// 기록의 모양은 프로그램 버전마다 다를 수 있어, 예상과 다른 값은 빈 것으로 본다.
export const wordsOf = (value: unknown): string => (typeof value === 'string' ? value : '')
export const listOf = <T extends object>(value: readonly T[] | string | null | undefined): T[] =>
  Array.isArray(value) ? value.filter((one) => !!one && typeof one === 'object') : []
export const fieldsOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const textOf = (content: Content) => (typeof content === 'string' ? content : listOf(content).map((part) => wordsOf(part.text)).join('\n')).trim()

type CodexLine = {
  ordinal?: number; type?: string
  payload?: { type?: string; role?: string; content?: Content; name?: string; arguments?: string; input?: string; output?: Content; call_id?: string; subagent_history_start_ordinal?: number; model?: string }
}

/** 코덱스는 부모 대화를 앞에 베껴 두므로 자기 일이 시작되는 줄 번호를 찾는다. */
export function codexStart(head: string): number {
  for (const line of linesOf<CodexLine>(head)) {
    if (line.type === 'session_meta') return Number(line.payload?.subagent_history_start_ordinal) || 0
  }
  return 0
}

function codexInput(raw: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw ?? '')
    if (value && typeof value === 'object') return value as Record<string, unknown>
  } catch {
    // 코드로 적힌 입력
  }
  const text = wordsOf(raw)
  const command = /\bcmd:\s*("(?:[^"\\]|\\.)*")/.exec(text)?.[1]
  try {
    if (command) return { command: JSON.parse(command) as string }
  } catch {
    // 적힌 그대로 보여 준다.
  }
  return { command: text }
}

export function parseCodex(text: string, start: number, shape: Shape): RawEntry[] {
  const entries: RawEntry[] = []
  const tools = new Map<string, RawEntry>()
  for (const { ordinal, type, payload: p } of linesOf<CodexLine>(text)) {
    if (type !== 'response_item' || !p || (ordinal ?? start) < start) continue
    if (p.type === 'message' && (p.role === 'assistant' || p.role === 'user')) {
      const said = textOf(p.content)
      // '<environment_context>' 처럼 코덱스가 스스로 넣은 글은 뺀다.
      if (said && !(p.role === 'user' && said.startsWith('<'))) entries.push({ kind: 'message', role: p.role, text: said })
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      const entry = shape.tool(p.call_id, p.name, codexInput(p.arguments ?? p.input))
      if (p.call_id) tools.set(p.call_id, entry)
      entries.push(entry)
    } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
      const entry = tools.get(p.call_id ?? '')
      if (entry) entry.result = shape.result(textOf(p.output))
    }
  }
  return entries
}

/** 코덱스는 안에서 부른 작업자에게 준 지시를 암호화해 저장한다. */
export const codexOrder = (): RawEntry => ({
  kind: 'message', role: 'user', pin: true,
  text: t('(코덱스가 지시 내용을 암호화해 저장하므로 읽을 수 없습니다)', '(Codex stores these instructions encrypted, so they cannot be read)')
})

type AgyLine = {
  step_index?: number; source?: string; type?: string; status?: string; content?: string; model?: string
  tool_calls?: { name?: string; args?: Record<string, unknown> }[]
}
/** '[Message] … sender=누구 … content=내용</SYSTEM_MESSAGE>'. 정규식 하나로 찾으면 꾸며 낸 긴 글에서 멈춘 듯 느려져 차례로 찾는다. */
function letterOf(text: string): { sender: string; said: string } | null {
  const end = text.lastIndexOf('</SYSTEM_MESSAGE>')
  for (let from = 0; from < end; ) {
    const stop = text.indexOf('\n', from)
    const line = text.slice(from, stop < 0 ? end : stop)
    const mark = line.indexOf('[Message]')
    const who = mark < 0 ? -1 : line.indexOf(' sender=', mark)
    const what = who < 0 ? -1 : line.indexOf(' content=', who + 9)
    if (what >= 0) {
      const at = from + what + 9
      return { sender: line.slice(who + 8, what).split(/\s/, 1)[0]!, said: text.slice(at, text.indexOf('</SYSTEM_MESSAGE>', at)).trim() }
    }
    if (stop < 0) break
    from = stop + 1
  }
  return null
}

export function parseAntigravity(text: string, shape: Shape): RawEntry[] {
  const entries: RawEntry[] = []
  let waiting: RawEntry[] = []
  for (const line of linesOf<AgyLine>(text)) {
    if (line.type === 'SYSTEM_MESSAGE' || line.type === 'USER_INPUT') {
      const content = wordsOf(line.content)
      const letter = letterOf(content)
      const said = letter ? letter.said : line.type === 'USER_INPUT' ? content.trim() : ''
      // 스스로 맞춘 알람이나 뒤에서 돌린 명령의 알림은 지시가 아니다.
      if (said && !/\/task-\d+$/.test(letter?.sender ?? '')) entries.push({ kind: 'message', role: 'user', text: said })
    } else if (line.type === 'PLANNER_RESPONSE') {
      const said = wordsOf(line.content).trim()
      if (said) entries.push({ kind: 'message', role: 'assistant', text: said })
      waiting = []
      listOf(line.tool_calls).forEach(({ name, args: raw }, i) => {
        const args = fieldsOf(raw)
        // 부른 쪽에 보내는 보고는 작업자가 한 말이다.
        if (name === 'send_message' && typeof args.Message === 'string') entries.push({ kind: 'message', role: 'assistant', text: args.Message })
        const entry = shape.tool(`${line.step_index ?? entries.length}-${i}`, name, args)
        waiting.push(entry)
        if (name !== 'send_message') entries.push(entry)
      })
    } else if (line.source === 'MODEL') {
      // 결과는 부른 순서대로 한 줄씩 온다.
      const entry = waiting.shift()
      if (!entry) continue
      entry.result = shape.result(wordsOf(line.content).replace(/^(Created At|Completed At): .*\n?/gm, ''))
      if (line.status === 'ERROR') entry.state = 'failed'
    }
  }
  return entries
}

/** 기록 끝에서 찾은, 마지막으로 쓴 모델. 모르면 빈 글 */
export function recordModel(text: string, kind: Kind): string {
  let model = ''
  if (kind === 'codex') for (const line of linesOf<CodexLine>(text)) model = (line.type === 'turn_context' && line.payload?.model) || model
  if (kind === 'antigravity') for (const line of linesOf<AgyLine>(text)) model = line.model || model
  return model
}
