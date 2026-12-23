// 대화가 어떤 모델로 이루어지는지 Claude 기록 파일과 안티그래비티 로그에서 읽는다. 읽기만 한다.
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { RawEntry } from './chat.ts'
import { readTail, roots } from './inner.ts'

/** 짝을 찾을 때 살펴볼 최근 대화 수 */
const MAX_FILES = 30
/** 이보다 짧은 말은 다른 대화에도 있을 수 있어 짝을 맞추는 데 쓰지 않는다. */
const MIN_TEXT = 20

type Line = { type?: string; isSidechain?: boolean; message?: { model?: string; content?: string | { type?: string; text?: string }[] } }

/** 뒤에서부터 읽은 Claude 의 말. 잘린 줄은 건너뛴다. */
function* replies(text: string): Generator<Line> {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]!.startsWith('{') || !lines[i]!.includes('"assistant"')) continue
    try {
      const line = JSON.parse(lines[i]!) as Line
      if (line.type === 'assistant') yield line
    } catch {
      // 덜 쓰인 줄
    }
  }
}

/** 마지막 답을 쓴 모델. 대화 중에 바꿨으면 바꾼 뒤의 모델이다. 모르면 빈 글 */
export function lastModel(text: string, inner: boolean): string {
  for (const line of replies(text)) {
    const model = line.message?.model
    // '<synthetic>' 은 모델이 아니라 Claude Code 가 넣은 안내다.
    if (model && !model.startsWith('<') && (inner || !line.isSidechain)) return model
  }
  return ''
}

const plain = (text: string) => text.replace(/\s+/g, '')
/** 이 기록이 그 대화인지. 그 말이 그대로 들어 있어야 한다. */
export function hasReply(text: string, said: string): boolean {
  const wanted = plain(said)
  if (wanted.length < MIN_TEXT) return false
  for (const line of replies(text)) {
    const content = line.message?.content
    if (line.isSidechain || !Array.isArray(content)) continue
    if (content.some((part) => part.type === 'text' && plain(part.text ?? '') === wanted)) return true
  }
  return false
}

/** 오르카 대화와 짝이 맞는 Claude 기록 파일. 못 찾거나 여럿이면 빈 글 */
export async function findTranscript(entries: readonly RawEntry[]): Promise<string> {
  // 이어진 대화는 예전 말을 함께 담고 있으므로 가장 최근 말로만 맞춘다.
  const said = entries.flatMap((e) => (e.kind === 'message' && e.role === 'assistant' && plain(e.text ?? '').length >= MIN_TEXT ? [e.text!] : [])).at(-1)
  if (!said) return ''
  const files: { file: string; at: number }[] = []
  for (const root of roots()) {
    for (const project of await readdir(root).catch(() => [] as string[])) {
      const names = (await readdir(join(root, project)).catch(() => [] as string[])).filter((n) => n.endsWith('.jsonl'))
      files.push(...(await Promise.all(names.map(async (n) => {
        const file = join(root, project, n)
        return { file, at: await stat(file).then((s) => s.mtimeMs, () => 0) }
      }))))
    }
  }
  const found: string[] = []
  for (const { file } of files.sort((a, b) => b.at - a.at).slice(0, MAX_FILES)) {
    if (hasReply(await readTail(file).catch(() => ''), said)) found.push(file)
    // 여럿이면 어차피 고를 수 없다.
    if (found.length > 1) break
  }
  return found.length === 1 ? found[0]! : ''
}

const LABEL = /selected model override to backend: label="([^"]{1,60})"/g
/** 안티그래비티 로그 파일 이름(cli-20261223_121719.log)에 적힌 시작 시각. 아니면 0 */
export function logStart(name: string): number {
  const m = /^cli-(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)\.log$/.exec(name)
  return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!).getTime() : 0
}
/** 로그마다 마지막으로 고른 모델. 서로 다르면 어느 대화의 것인지 알 수 없으므로 빈 글 */
export function agreedLabel(logs: readonly string[]): string {
  const labels = new Set(logs.flatMap((text) => [...text.matchAll(LABEL)].slice(-1).map((m) => m[1]!)))
  return labels.size === 1 ? [...labels][0]! : ''
}

const DAY = 24 * 60 * 60 * 1000
/** 안티그래비티는 로그에만 모델을 남기고 대화 번호는 적지 않아, 대화가 움직인 때(at)의 로그로 안다. */
export async function antigravityModel(at: number): Promise<string> {
  const home = process.env.USERPROFILE || process.env.HOME || ''
  if (!home) return ''
  const dir = join(home, '.gemini', 'antigravity-cli', 'log')
  const names = (await readdir(dir).catch(() => [] as string[])).filter((name) => {
    const start = logStart(name)
    return start && start <= at + 60_000 && at - start < DAY
  })
  const texts = await Promise.all(names.map(async (name) => {
    const file = join(dir, name)
    const end = await stat(file).then((s) => s.mtimeMs, () => 0)
    return end >= at - 600_000 ? readTail(file).catch(() => '') : ''
  }))
  return agreedLabel(texts)
}
