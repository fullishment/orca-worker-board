import { mkdtempSync, rmSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { buildBoard, remember } from './board'
import { toItems } from './chat'
import { setLang } from './i18n'
import { findInner, innerVersion, lastWrite, readInner } from './inner'
import { codexDays, recordModel } from './records'
import { NOW } from './sample'

setLang('ko')
const lines = (list: unknown[]) => list.map((x) => JSON.stringify(x)).join('\n')
/** 시험이 이 컴퓨터의 진짜 기록을 보지 않게 빈 집을 쓴다. */
async function atHome(run: (home: string) => Promise<void>): Promise<void> {
  const names = ['USERPROFILE', 'HOME', 'APPDATA', 'CODEX_HOME', 'ORCA_USER_DATA_PATH', 'XDG_CONFIG_HOME']
  const before = names.map((name) => [name, process.env[name]] as const)
  const home = mkdtempSync(join(tmpdir(), 'agentboard-'))
  for (const name of names) delete process.env[name]
  process.env.USERPROFILE = home
  try {
    await run(home)
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    rmSync(home, { recursive: true, force: true })
  }
}

test('코덱스가 안에서 부른 작업자는 베껴 둔 부모 대화를 빼고 읽는다', () => atHome(async (home) => {
  const id = '01a2a10c-b426-7d80-9fbc-9d5829855084'
  const dir = join(home, '.codex', 'sessions', ...codexDays(id)[0]!)
  await mkdir(dir, { recursive: true })
  const item = (ordinal: number, payload: unknown, type = 'response_item') => ({ ordinal, type, payload })
  const say = (text: string) => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
  const file = join(dir, `rollout-2026-12-23T12-58-14-${id}.jsonl`)
  const text = lines([
    item(0, { id, subagent_history_start_ordinal: 3 }, 'session_meta'), item(1, { id: 'parent' }, 'session_meta'), item(2, say('부모가 한 말')),
    item(3, { model: 'gpt-6-luna' }, 'turn_context'),
    item(4, { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>x' }] }),
    item(5, { type: 'custom_tool_call', call_id: 'a', name: 'exec', input: 'const r=await tools.exec_command({cmd:"cat \\"a.md\\"","n":1})' }),
    item(6, { type: 'custom_tool_call_output', call_id: 'a', output: [{ type: 'input_text', text: '내용' }] }), item(7, say('끝'))
  ])
  await writeFile(file, text, 'utf8')
  assert.equal(await findInner(id, [], 'codex'), file)
  assert.equal(await findInner(id, []), '')
  const items = toItems(await readInner(file), true)
  assert.deepEqual(items.map((i) => i.role), ['user', 'tools', 'assistant'])
  assert.deepEqual(items[1], { role: 'tools', steps: [{ id: 'a', label: '명령 실행: cat "a.md"', failed: false, input: 'cat "a.md"', result: '내용' }] })
  assert.equal(recordModel(text, 'codex'), 'gpt-6-luna')
  // 파일 시각이 그대로여도 크기와 기록 속 시각으로 새 소식을 안다.
  assert.equal(await innerVersion(file), `${(await stat(file)).mtimeMs}:${(await stat(file)).size}`)
  await writeFile(file, `${text}\n{"timestamp":"2026-12-23T04:04:38.000Z","type":"x"}`, 'utf8')
  assert.equal(await lastWrite(file), Date.UTC(2026, 11, 23, 4, 4, 38))
}))

test('안티그래비티가 안에서 부른 작업자의 지시, 도구, 보고를 읽는다', () => atHome(async (home) => {
  const dir = join(home, 'AppData', 'agy-sessions', 'x', 'brain', 'child', '.system_generated', 'logs')
  process.env.ORCA_USER_DATA_PATH = join(home, 'AppData')
  await mkdir(dir, { recursive: true })
  const letter = (sender: string, text: string) => `안내\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=1 sender=${sender} priority=HIGH content=${text}\n</SYSTEM_MESSAGE>`
  const text = lines([
    { step_index: 0, source: 'SYSTEM', type: 'SYSTEM_MESSAGE', content: letter('parent', '읽어 줘\n둘째 줄') },
    { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', model: 'gemini-4-neon-high', thinking: '속생각', tool_calls: [{ name: 'read_file', args: { Path: 'a.md' } }] },
    { step_index: 2, source: 'MODEL', type: 'GENERIC', status: 'ERROR', content: 'Created At: 1\nCompleted At: 2\n없음' },
    { step_index: 3, source: 'SYSTEM', type: 'SYSTEM_MESSAGE', content: letter('child/task-4', '알람') },
    { step_index: 4, source: 'MODEL', type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'send_message', args: { Message: '보고' } }] },
    { step_index: 5, source: 'MODEL', type: 'PLANNER_RESPONSE', content: '끝' }
  ])
  const file = join(dir, 'transcript_full.jsonl')
  await writeFile(file, text, 'utf8')
  assert.equal(await findInner('child', [], 'antigravity'), file)
  assert.deepEqual(toItems(await readInner(file), true), [
    { role: 'user', text: '읽어 줘\n둘째 줄' },
    { role: 'tools', steps: [{ id: '1-0', label: '파일 읽기: a.md', failed: true, input: 'Path: a.md', result: '없음' }] },
    { role: 'assistant', text: '보고' }, { role: 'assistant', text: '끝' }
  ])
  assert.equal(recordModel(text, 'antigravity'), 'gemini-4-neon-high')
}))

test('목록에서 사라진 뒤에도 찾을 수 있게 번호와 부른 에이전트를 적어 둔다', () => {
  const child = { id: 'c', providerId: 'p', description: '검토', model: 'gpt-6-luna', state: 'working' }
  const spaces = [{ worktreeId: 'w', agents: [{ paneKey: 'x', agentType: 'codex', state: 'working', children: [child] }] }]
  const [seen] = remember([], spaces, NOW)
  assert.deepEqual([seen!.agent, seen!.record], ['codex', 'p'])
  const board = (children: (typeof child)[]) => buildBoard({
    worktrees: [{ worktreeId: 'w', agents: [{ paneKey: 'x', agentType: 'codex', state: 'working', children }] }], dispatches: [], tasks: [], seen: [],
    workerSessions: new Set(), readable: new Set(['p']), past: [{ id: 'p', parent: 'x', title: '검토', agent: 'codex', at: NOW }], now: NOW
  }).groups[0]!.workers.map((w) => [w.session, w.state, w.agent, w.model])
  assert.deepEqual(board([child]), [['inner:p', 'working', 'codex', 'gpt-6-luna']])
  assert.deepEqual(board([]), [['inner:p', 'done', 'codex', undefined]])
})
