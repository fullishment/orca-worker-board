// 끝난 작업자를 화면에서 치우는 규칙. 실제 대화에는 손대지 않는다.
import type { Board, WorkerRow } from './protocol.ts'
import type { AgentModes } from './view.ts'
import { familyOf } from './words.ts'

export type Tidy = {
  /** 직접 정리한 작업자 */
  hidden: readonly string[]
  /** 되돌린 작업자. 자동 정리에서 뺀다. */
  kept: readonly string[]
  fixed: readonly string[]
  /** 고정한 에이전트의 작업자는 자동으로 치우지 않는다. */
  agents?: AgentModes
  /** 끝난 지 이만큼 지나면 자동으로 정리한다. 0 이면 하지 않는다. */
  hours: number
}

/** 일이 끝나도 바뀌지 않는 이름 */
export const keyOf = (w: Pick<WorkerRow, 'id' | 'session'>) => w.session || w.id

/** 끝난 작업자만 정리한다. 다시 일을 시작하거나 확인이 필요해지면 저절로 돌아온다. */
export function isTidied(w: WorkerRow, tidy: Tidy, now: number): boolean {
  const key = keyOf(w)
  if (w.state !== 'done' || tidy.fixed.includes(key)) return false
  if (tidy.hidden.includes(key)) return true
  if (tidy.agents?.[familyOf(w.agent, w.session)] === 'pin') return false
  return tidy.hours > 0 && !tidy.kept.includes(key) && w.at > 0 && now - w.at >= tidy.hours * 3_600_000
}

export function applyTidy(board: Board, tidy: Tidy, now: number): Board {
  return {
    ...board,
    groups: board.groups.map((g) => ({
      ...g,
      workers: g.workers.map((w) => ({ ...w, tidied: isTidied(w, tidy, now), fixed: tidy.fixed.includes(keyOf(w)) }))
    }))
  }
}

/** 정리했지만 다시 일을 시작한 작업자. 정리를 풀어야 새 결과가 끝나자마자 숨지 않는다. */
export const awake = (board: Board, hidden: readonly string[]): string[] =>
  board.groups.flatMap((g) => g.workers).filter((w) => w.state !== 'done' && hidden.includes(keyOf(w))).map(keyOf)

const MAX = 500
export function moveTidy(tidy: Pick<Tidy, 'hidden' | 'kept'>, ids: readonly string[], hide: boolean) {
  const without = (list: readonly string[]) => list.filter((id) => !ids.includes(id))
  const add = (list: readonly string[]) => [...without(list), ...ids].slice(-MAX)
  return hide
    ? { hidden: add(tidy.hidden), kept: without(tidy.kept) }
    : { hidden: without(tidy.hidden), kept: add(tidy.kept) }
}
