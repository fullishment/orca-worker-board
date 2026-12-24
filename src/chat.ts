// 대화 기록을 추리고, 마크다운을 그리기 쉬운 토막으로 나눈다. 순수 함수만 둔다.
import { t } from './i18n.ts'
import type { ChatItem, Step } from './protocol.ts'
import { toolName } from './words.ts'

export type RawEntry = {
  kind: string
  role?: string
  text?: string
  name?: string
  state?: string
  /** 도구가 무엇을 했는지 알려 주는 한 줄, 넣은 내용, 나온 결과 */
  detail?: string
  input?: string
  result?: string
  id?: string
  /** 길어져도 남길 글(마스터가 내린 지시) */
  pin?: boolean
}
const MAX_TEXT = 12_000
/** 대화 하나에서 보내는 양의 한도. 응답 한도(1 MiB)를 넘지 않게 최근 것부터 남긴다. */
const MAX_CHAT = 24_000
const MAX_DETAIL = 60_000

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n… ${t('(뒤는 줄임)', '(rest left out)')}` : text
}

/** Claude 가 긴 대화를 줄이고 이어 갈 때 스스로 넣는 요약문 */
const SUMMARY = 'This session is being continued from a previous conversation'
const tidy = (role: string, text: string) =>
  role === 'user' && text.startsWith(SUMMARY) ? t('(대화가 길어져 앞부분을 요약하고 이어서 진행)', '(The chat grew long, so its start was summarized and work continued)') : clip(text, MAX_TEXT)

const TASK_MARK = '\n=== TASK ===\n'
/** 오르카가 지시 앞뒤에 자동으로 붙이는 영어 안내문을 걷어낸다. 정해진 틀이 아니면 손대지 않는다. */
export function withoutGuide(text: string): string {
  if (text.startsWith('You are working inside Orca')) {
    const at = text.indexOf(TASK_MARK)
    return at < 0 ? text : text.slice(at + TASK_MARK.length).trim() || text
  }
  // 에이전트끼리 주고받은 편지는 제목과 본문만 남긴다.
  // '─{2,}$' 로 적으면 줄이 아주 길 때 오래 걸린다.
  if (!/^─{2,} From: .*──$/m.test(text)) return text
  const body = text
    .replace(/^─{2,} From: .*──$\n?/gm, '')
    .replace(/^Subject: (.+)$/gm, '**$1**')
    .replace(/^\[(Reply|Payload|To give this worker more work|Agent mail)\b.*\]$/gm, '')
    .replace(/^─{20,}$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return body || text
}

const sizeOf = (item: ChatItem) =>
  item.role === 'tools'
    ? item.steps.reduce((sum, s) => sum + s.label.length + s.input.length + s.result.length + 60, 0)
    : item.role === 'gap'
      ? 0
      : item.text.length

/** detail 이 아니면 주고받은 글만, 맞으면 도구 사용까지 순서대로 담는다. */
export function toItems(entries: readonly RawEntry[], detail: boolean, guide = false): ChatItem[] {
  const pinned: ChatItem[] = []
  const items: ChatItem[] = []
  entries.forEach((e, index) => {
    if (e.kind === 'tool') {
      if (!detail) return
      const step: Step = {
        id: e.id ?? `${index}`,
        label: [toolName(e.name ?? t('도구', 'Tool')), e.detail].filter(Boolean).join(': '),
        failed: e.state === 'failed',
        input: e.input ?? '',
        result: e.result ?? ''
      }
      const last = items[items.length - 1]
      // 한도에 걸려도 묶음째 사라지지 않게 짧게 묶는다.
      if (last?.role === 'tools' && last.steps.length < 8) last.steps.push(step)
      else items.push({ role: 'tools', steps: [step] })
    } else if (e.kind === 'message' && (e.role === 'user' || e.role === 'assistant') && e.text?.trim()) {
      const text = e.role === 'user' && !guide ? withoutGuide(e.text.trim()) : e.text.trim()
      ;(e.pin ? pinned : items).push({ role: e.role, text: tidy(e.role, text) })
    }
  })
  let from = items.length
  for (let size = 0; from > 0; from--) {
    size += sizeOf(items[from - 1]!)
    if (size > (detail ? MAX_DETAIL : MAX_CHAT)) break
  }
  // 중간을 뺐으면 이어진 대화로 보이지 않게 알린다.
  return [...pinned, ...(from > 0 ? [{ role: 'gap' as const }] : []), ...items.slice(from)]
}

export type Block =
  | { type: 'p' | 'h'; text: string }
  | { type: 'li'; text: string; depth: number; mark: string }
  | { type: 'pre'; text: string }
  | { type: 'table'; rows: string[][] }

/** 둘째 줄이 구분선인 표만 표로 그린다. 아니면 적힌 그대로 둔다. */
function asTable(text: string): string[][] | null {
  const lines = text.split('\n')
  if (!lines[1] || !/^\s*\|?(\s*:?-+:?\s*\|)+(\s*:?-+:?\s*)?$/.test(lines[1])) return null
  const cells = (line: string) =>
    line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'))
  return lines.filter((_, i) => i !== 1).map(cells)
}

export function blocks(source: string): Block[] {
  const out: Block[] = []
  let code: string[] | null = null
  let open = false
  const tables = new Set<Block>()
  for (const line of source.replace(/\r/g, '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      if (code) out.push({ type: 'pre', text: code.join('\n') })
      code = code ? null : []
      open = false
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    const last = out[out.length - 1]
    const heading = /^#{1,6}\s+(.*)/.exec(line)
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(line)
    if (!line.trim()) open = false
    else if (heading) {
      out.push({ type: 'h', text: heading[1]! })
      open = false
    } else if (item) {
      const mark = /\d/.test(item[2]!) ? item[2]! : '•'
      out.push({ type: 'li', text: item[3]!, depth: Math.min(3, Math.floor(item[1]!.length / 2)), mark })
      open = true
    } else if (/^\s*\|/.test(line)) {
      if (open && last?.type === 'pre') last.text += `\n${line}`
      else {
        const table: Block = { type: 'pre', text: line }
        out.push(table)
        tables.add(table)
      }
      open = true
    } else if (open && last && last.type !== 'pre' && last.type !== 'table') last.text += `\n${line.trim()}`
    else {
      out.push({ type: 'p', text: line.trim() })
      open = true
    }
  }
  if (code) out.push({ type: 'pre', text: code.join('\n') })
  return out.map((block) => {
    const rows = tables.has(block) && block.type === 'pre' && asTable(block.text)
    return rows ? { type: 'table', rows } : block
  })
}

export type Inline = { type: 'text' | 'b' | 'code'; text: string }

export function inline(text: string): Inline[] {
  const plain = text.replace(/\[([^[\]]+)\]\([^)\s]+\)/g, '$1')
  return plain
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) => {
      if (/^`[^`]+`$/.test(part)) return { type: 'code', text: part.slice(1, -1) }
      if (/^\*\*[^*]+\*\*$/.test(part)) return { type: 'b', text: part.slice(2, -2) }
      return { type: 'text', text: part }
    })
}
