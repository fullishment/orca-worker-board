// 에이전트가 안에서 부른 작업자의 대화 파일을 찾아 읽는다. 읽기만 한다. 코덱스와 안티그래비티의 형식은 src/records.ts 에 있다.
// Claude 의 자리: <Claude 설정 폴더>/projects/<작업 폴더>/<대화>/subagents/agent-<번호>.jsonl
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import type { PastInner } from './board.ts'
import { clip, type RawEntry } from './chat.ts'
import { codexOrder, codexStart, fieldsOf, findRecord, kindOf, listOf, parseAntigravity, parseCodex, type Shape, wordsOf } from './records.ts'

/** 파일이 수 MB 라 끝부분만 읽는다. */
const TAIL = 768 * 1024
const HEAD = 64 * 1024
/** 한 줄이 아주 길면 여기까지 늘려 읽는다. */
const MOST = 12 * 1024 * 1024
const MAX_INPUT = 2_000
const MAX_RESULT = 1_500
export const PAST_MS = 24 * 60 * 60 * 1000
const MAX_PAST = 20
const ID = /^[A-Za-z0-9_-]{1,64}$/

export function roots(): string[] {
  const home = process.env.USERPROFILE || process.env.HOME || ''
  return [...new Set([process.env.CLAUDE_CONFIG_DIR, home && join(home, '.claude')])]
    .filter((dir): dir is string => !!dir)
    .map((dir) => join(dir, 'projects'))
}

const list = (dir: string) => readdir(dir).catch(() => [] as string[])
const changedAt = (file: string) => stat(file).then((s) => s.mtimeMs, () => 0)

/** 저장해 둔 폴더가 Claude 기록 폴더 안인지 */
export function isClaudeFolder(dir: string): boolean {
  return roots().some((root) => resolve(dir).startsWith(resolve(root) + sep))
}

/** 찾은 파일 경로. 못 찾으면 빈 글 */
export async function findInner(id: string, knownDirs: Iterable<string>, agent = 'claude'): Promise<string> {
  if (!ID.test(id)) return ''
  if (agent !== 'claude') return findRecord(id, agent)
  const name = `agent-${id}.jsonl`
  for (const dir of knownDirs) if (await changedAt(join(dir, name))) return join(dir, name)
  for (const root of roots()) {
    for (const project of await list(root)) {
      const chats = (await list(join(root, project))).filter((entry) => !entry.includes('.'))
      const files = chats.map((chat) => join(root, project, chat, 'subagents', name))
      const times = await Promise.all(files.map(changedAt))
      const at = times.findIndex(Boolean)
      if (at >= 0) return files[at]!
    }
  }
  return ''
}

/** 같은 마스터가 최근 하루 동안 부른 작업자들. keep 에 든 번호는 오래돼도 남긴다. */
export async function pastInner(dir: string, parent: string, now: number, keep: ReadonlySet<string> = new Set()): Promise<(PastInner & { file: string })[]> {
  const ids = (await list(dir)).flatMap((name) => /^agent-([A-Za-z0-9_-]+)\.meta\.json$/.exec(name)?.[1] ?? [])
  const found = await Promise.all(
    ids.map(async (id) => ({ id, file: join(dir, `agent-${id}.jsonl`), at: await changedAt(join(dir, `agent-${id}.jsonl`)) }))
  )
  const recent = found
    .filter((f) => f.at && (keep.has(f.id) || now - f.at < PAST_MS))
    .sort((a, b) => Number(keep.has(b.id)) - Number(keep.has(a.id)) || b.at - a.at)
    .slice(0, MAX_PAST + keep.size)
  return Promise.all(
    recent.map(async (f) => {
      let meta: Record<string, unknown> = {}
      try {
        meta = fieldsOf(JSON.parse(await readFile(join(dir, `agent-${f.id}.meta.json`), 'utf8')))
      } catch {
        // 이름을 못 읽어도 대화는 보여 준다.
      }
      return { ...f, parent, title: wordsOf(meta.description), agent: wordsOf(meta.agentType) }
    })
  )
}

type Part = { type?: string; text?: string; id?: string; name?: string; input?: Record<string, unknown>; tool_use_id?: string; is_error?: boolean; content?: string | Part[] }
type Line = { type?: string; message?: { content?: string | Part[] } }

/** 도구가 무엇을 했는지 알려 주는 한 줄 */
function detailOf(raw: unknown): string {
  const input = fieldsOf(raw)
  for (const key of ['description', 'file_path', 'path', 'Path', 'AbsolutePath', 'TargetFile', 'pattern', 'query', 'Query', 'url', 'Url', 'command', 'CommandLine', 'prompt', 'Prompt']) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) {
      const line = value.trim().replace(/\s+/g, ' ')
      return line.length > 110 ? `${line.slice(0, 110)}…` : line
    }
  }
  return ''
}

/** 도구에 넣은 내용. 명령은 그대로, 나머지는 '이름: 값' 으로 적는다. */
function inputOf(raw: unknown): string {
  const input = fieldsOf(raw)
  const text =
    typeof input.command === 'string'
      ? input.command
      : Object.entries(input)
          .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
          .join('\n')
  return clip(text, MAX_INPUT)
}

function resultOf(content: Part['content']): string {
  const text = typeof content === 'string' ? content : listOf(content).map((p) => wordsOf(p.text) || `[${p.type}]`).join('\n')
  return clip(text.trim(), MAX_RESULT)
}

const shape: Shape = {
  tool: (id, name, input) => ({ kind: 'tool', id, name, detail: detailOf(input), input: inputOf(input) }),
  result: (text) => clip(text.trim(), MAX_RESULT)
}

export function parseInner(text: string): RawEntry[] {
  const entries: RawEntry[] = []
  const tools = new Map<string, RawEntry>()
  for (const raw of text.split('\n')) {
    // 덜 쓰인 줄이나 잘린 줄은 건너뛴다.
    if (!raw.startsWith('{')) continue
    let line: Line
    try {
      line = JSON.parse(raw) as Line
    } catch {
      continue
    }
    if (line.type !== 'user' && line.type !== 'assistant') continue
    const content = line.message?.content
    const parts: Part[] = typeof content === 'string' ? [{ type: 'text', text: content }] : listOf(content)
    for (const part of parts) {
      if (part.type === 'text') entries.push({ kind: 'message', role: line.type, text: wordsOf(part.text) })
      else if (part.type === 'tool_use') {
        const entry: RawEntry = {
          kind: 'tool', id: part.id, name: part.name, detail: detailOf(part.input), input: inputOf(part.input)
        }
        if (part.id) tools.set(part.id, entry)
        entries.push(entry)
      } else if (part.type === 'tool_result' && part.tool_use_id) {
        const entry = tools.get(part.tool_use_id)
        if (!entry) continue
        entry.result = resultOf(part.content)
        if (part.is_error) entry.state = 'failed'
      }
    }
  }
  return entries
}

export async function readInner(file: string): Promise<RawEntry[]> {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    const read = async (from: number, length: number) => {
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buffer, 0, length, from)
      return buffer.toString('utf8', 0, bytesRead)
    }
    /** 첫 줄이 온전히 들어올 때까지 늘려 읽는다. */
    const readHead = async () => {
      let length = HEAD
      let text = await read(0, length)
      while (!text.includes('\n') && length < Math.min(size, MOST)) text = await read(0, (length *= 4))
      return text
    }
    /** 마지막 줄이 너무 길어 하나도 풀지 못하면 더 앞에서부터 읽는다. */
    const readEnd = async (parse: (text: string) => RawEntry[]) => {
      let length = Math.min(size, TAIL)
      let entries = parse(await read(size - length, length))
      while (!entries.length && length < Math.min(size, MOST)) {
        length = Math.min(size, length * 4)
        entries = parse(await read(size - length, length))
      }
      return entries
    }
    const kind = kindOf(file)
    if (kind === 'codex') {
      const start = codexStart(await readHead())
      return [codexOrder(), ...(await readEnd((text) => parseCodex(text, start, shape)))]
    }
    const parse = kind === 'antigravity' ? (text: string) => parseAntigravity(text, shape) : parseInner
    if (size <= TAIL) {
      const [first, ...rest] = parse(await read(0, size))
      return first ? [{ ...first, pin: true }, ...rest] : []
    }
    // 맨 앞의 지시와 최근 진행을 함께 보여 준다.
    const [order] = parse(await readHead())
    const recent = await readEnd(parse)
    // 처음까지 늘려 읽었으면 지시가 이미 들어 있다.
    const rest = order && recent[0]?.role === 'user' && recent[0].text === order.text ? recent.slice(1) : recent
    return [...(order ? [{ ...order, pin: true }] : []), ...rest]
  } finally {
    await handle.close()
  }
}

export const writtenAt = changedAt
/** 내용이 달라졌는지 견주는 값. 윈도우는 코덱스처럼 열어 둔 채 쓰는 파일의 시각을 늦게 고치므로 크기도 본다. */
export const innerVersion = (file: string) => stat(file).then((s) => `${s.mtimeMs}:${s.size}`, () => '')
const writes = new Map<string, { version: string; at: number }>()
/** 마지막으로 기록이 늘어난 시각. 파일이 그대로면 다시 읽지 않는다. */
export async function lastWrite(file: string): Promise<number> {
  if (kindOf(file) !== 'codex') return changedAt(file)
  const version = await innerVersion(file)
  const known = writes.get(file)
  if (known && known.version === version) return known.at
  const stamps = [...(await readTail(file, 256 * 1024).catch(() => '')).matchAll(/^\{"timestamp":"([^"]+)"/gm)]
  const at = Date.parse(stamps.at(-1)?.[1] ?? '') || (await changedAt(file))
  writes.set(file, { version, at })
  return at
}
export async function readTail(file: string, length = TAIL): Promise<string> {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    const buffer = Buffer.alloc(Math.min(size, length))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, size - buffer.length)
    return buffer.toString('utf8', 0, bytesRead)
  } finally {
    await handle.close()
  }
}
export const folderOf = dirname
