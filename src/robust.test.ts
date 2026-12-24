// 다른 컴퓨터와 뜻밖의 기록에서도 멈추지 않는지 본다.
import { mkdtempSync, rmSync } from 'node:fs'
import { mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { clock, hasTime } from './clock'
import { setLang } from './i18n'
import { blocks, inline, withoutGuide } from './chat'
import { parseInner, pastInner, readInner } from './inner'
import { parseAntigravity, parseCodex, type Shape } from './records'
import { toView } from './view'
import { brief } from './board'
import { cliPath, makeTabFile } from './worker'

setLang('ko')
const shape: Shape = { tool: (id, name) => ({ kind: 'tool', id, name }), result: (text) => text }
const only = (...paths: string[]) => (path: string) => paths.includes(path.replaceAll('\\', '/'))
const slash = (path: string) => path.replaceAll('\\', '/')
async function inFolder(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'agentboard-'))
  try {
    await run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('맥, 리눅스, 윈도우에서 오르카 실행 파일을 찾는다', () => {
  const app = '/Applications/Orca.app/Contents'
  const helper = `${app}/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper`
  assert.equal(slash(cliPath({}, helper, 'darwin', only(`${app}/Resources/bin/orca`))), `${app}/Resources/bin/orca`)
  assert.equal(slash(cliPath({}, '/usr/local/bin/node', 'darwin', only(`${app}/Resources/bin/orca`))), `${app}/Resources/bin/orca`)
  assert.equal(slash(cliPath({}, '/opt/Orca/orca-app', 'linux', only('/opt/Orca/resources/bin/orca'))), '/opt/Orca/resources/bin/orca')
  // 리눅스의 orca 는 화면 읽기 프로그램일 수 있다.
  assert.equal(cliPath({}, '/usr/bin/node', 'linux', only()), 'orca-ide')
  assert.equal(cliPath({ ORCA_CLI_COMMAND: 'orca-dev' }, '/usr/bin/node', 'linux', only()), 'orca-dev')
  assert.equal(cliPath({ ORCA_CLI_COMMAND: '/gone/orca' }, '/usr/bin/node', 'linux', only()), 'orca-ide')
})

test('윈도우에서 지금 폴더에 놓인 가짜 orca.exe 를 실행하지 않는다', () => {
  const at = (env: Record<string, string | undefined>, ...files: string[]) => slash(cliPath(env, 'C:\\Orca\\Orca.exe', 'win32', only(...files)))
  const PATH = '.;;tools;\\\\far\\bin;D:\\bin'
  assert.equal(at({ ORCA_CLI_COMMAND: 'orca', PATH }, 'D:/bin/orca.exe', '//far/bin/orca.exe', 'tools/orca.exe', 'orca.exe'), 'D:/bin/orca.exe')
  assert.equal(at({ ORCA_CLI_COMMAND: 'orca-dev.exe', Path: PATH }, 'D:/bin/orca-dev.exe'), 'D:/bin/orca-dev.exe')
  // 어디에도 없으면 이름만 돌려주지 않는다.
  for (const env of [{}, { ORCA_CLI_COMMAND: 'orca', PATH }, { ORCA_CLI_COMMAND: '.\\orca.exe' }]) assert.ok(/^(C:|\/)/.test(at(env, 'orca.exe', './orca.exe', 'tools/orca.exe', '//far/bin/orca.exe')))
})

test('탭 파일을 만들 때 작업 공간 밖에 쓰거나 있던 파일을 덮지 않는다', () => inFolder(async (dir) => {
  const [mine, evil, out] = ['mine', 'evil', 'out'].map((name) => join(dir, name)) as [string, string, string]
  for (const one of [mine, evil, out]) await mkdir(one)
  await mkdir(join(mine, '.agentboard'))
  await writeFile(join(mine, '.agentboard', '.gitignore'), '내 것')
  assert.equal(await makeTabFile(mine), '.agentboard/작업자.agentboard')
  await makeTabFile(mine)
  assert.equal(await readFile(join(mine, '.agentboard', '.gitignore'), 'utf8'), '내 것')
  assert.equal((await readdir(join(mine, '.agentboard'))).length, 2)
  await symlink(out, join(evil, '.agentboard'), 'junction')
  await assert.rejects(makeTabFile(evil))
  assert.deepEqual(await readdir(out), [])
}))

test('꾸며 낸 긴 글에도 멈추지 않는다', () => {
  const from = Date.now()
  withoutGuide('── From: ' + '─'.repeat(300_000) + 'x')
  const read = (content: string) => parseAntigravity(JSON.stringify({ type: 'SYSTEM_MESSAGE', content }), shape)
  for (const end of ['', '\n</SYSTEM_MESSAGE>']) read('[Message]' + ' sender=a content='.repeat(40_000) + end)
  read('[Message] sender=a\n'.repeat(40_000) + '</SYSTEM_MESSAGE>')
  for (const part of ['[', '[a](', '**a', '`a', '|-']) {
    brief(part.repeat(200_000))
    for (const block of blocks(part.repeat(3_000))) if (block.type === 'p') inline(block.text)
  }
  assert.ok(Date.now() - from < 2_000)
  assert.equal(brief('[[가](나) 다'), '[가 다')
  assert.equal(read('앞\n[Message] id=1 sender=a/b x=2 content=할 일\n둘째 줄\n</SYSTEM_MESSAGE>')[0]!.text, '할 일\n둘째 줄')
  assert.deepEqual(read('[Message] sender=a/task-3 content=알람</SYSTEM_MESSAGE>'), [])
})

test('모양이 다른 기록에도 멈추지 않는다', () => {
  const lines = (...list: unknown[]) => list.map((x) => JSON.stringify(x)).join('\n')
  const claude = parseInner(lines(
    { type: 'assistant', message: { content: [null, { type: 'tool_use', id: 'a', name: 'X', input: null }, { type: 'text', text: 7 }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: { odd: 1 } }] } },
    { type: 'user', message: { content: { odd: 1 } } }, { type: 'user', message: null }, { type: 'assistant', message: { content: '끝' } }
  ))
  assert.equal(claude.at(-1)!.text, '끝')
  const agy = parseAntigravity(lines(
    { type: 'USER_INPUT', content: { odd: 1 } }, { type: 'PLANNER_RESPONSE', content: 5, tool_calls: [null, { name: 'send_message', args: null }] },
    { type: 'PLANNER_RESPONSE', tool_calls: { odd: 1 } }, { source: 'MODEL', content: [1] }, { type: 'PLANNER_RESPONSE', content: '끝' }
  ), shape)
  assert.equal(agy.at(-1)!.text, '끝')
  const codex = parseCodex(lines(
    { type: 'response_item', payload: { type: 'message', role: 'user', content: { odd: 1 } } }, { type: 'response_item', payload: { type: 'function_call', call_id: 'a', name: 'x', arguments: { odd: 1 } } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'a', output: { odd: 1 } } }, { type: 'response_item', payload: { type: 'message', role: 'assistant', content: '끝' } }
  ), 0, shape)
  assert.equal(codex.at(-1)!.text, '끝')
})

test('이름 파일이 비어 있어도 작업자를 보여 준다', () => inFolder(async (dir) => {
  await writeFile(join(dir, 'agent-a.meta.json'), 'null')
  await writeFile(join(dir, 'agent-a.jsonl'), '{}')
  assert.deepEqual((await pastInner(dir, 'm', Date.now())).map((p) => [p.id, p.title, p.agent]), [['a', '', '']])
}))

test('첫 줄이나 마지막 줄이 아주 길어도 제대로 읽는다', () => inFolder(async (dir) => {
  const say = (ordinal: number, text: string) => JSON.stringify({ ordinal, type: 'response_item', payload: { type: 'message', role: 'assistant', content: text } })
  const codex = join(dir, 'rollout-x.jsonl')
  const meta = JSON.stringify({ type: 'session_meta', payload: { base: 'x'.repeat(300_000), subagent_history_start_ordinal: 5 } })
  await writeFile(codex, [meta, say(2, '부모의 말'), say(6, '내 말')].join('\n') + '\n')
  const mine = (await readInner(codex)).map((e) => e.text)
  assert.ok(mine.includes('내 말') && !mine.includes('부모의 말'))

  await mkdir(join(dir, 'c'))
  const claude = join(dir, 'c', 'agent-a.jsonl')
  const line = (type: string, content: unknown) => JSON.stringify({ type, message: { content } })
  await writeFile(claude, [line('user', '지시'.repeat(40_000)), line('assistant', '앞의 말'), line('user', [{ type: 'tool_result', tool_use_id: 'z', content: 'y'.repeat(2_000_000) }])].join('\n') + '\n')
  const read = await readInner(claude)
  assert.ok(read[0]!.pin && read[0]!.text!.startsWith('지시'))
  assert.ok(read.some((e) => e.text === '앞의 말'))
  assert.equal(read.filter((e) => e.text?.startsWith('지시')).length, 1)
}))

test('일한 시간을 초까지, 한 시간이 넘으면 분까지 적는다', () => {
  const after = (s: number) => clock(s)
  assert.deepEqual([-3, 24, 504, 4_325, 97_200].map(after), ['0초째', '24초째', '8분 24초째', '1시간 12분째', '1일 3시간째'])
  setLang('en-US')
  assert.deepEqual([24, 504, 4_325, 97_200].map(after), ['24s', '8m 24s', '1h 12m', '1d 3h'])
  setLang('ko')
})

test('시간 모양을 고르거나 직접 적는다', () => {
  assert.deepEqual([24, 504, 4_325].map((s) => clock(s, 'minutes')), ['방금 시작', '8분째', '1시간 12분째'])
  assert.deepEqual([24, 504, 4_325].map((s) => clock(s, 'digital')), ['0:24', '8:24', '1:12:05'])
  const mine = (text: string, s: number) => clock(s, 'custom', text)
  assert.equal(mine('{시}시간 {분}분 {초}초', 4_325), '1시간 12분 5초')
  assert.equal(mine('{hh}:{mm}:{ss}', 4_325), '01:12:05')
  // 적지 않은 큰 단위는 다음 단위에 더한다.
  assert.deepEqual([mine('{분}분', 4_325), mine('{s}s', 4_325)], ['72분', '4325s'])
  // 자리가 없으면 기본 모양
  assert.equal(mine('작업 중', 504), '8분 24초째')
  assert.ok(!hasTime('{x}') && hasTime('⏱ {분}'))
  assert.deepEqual([toView(null).showTime, toView({ showTime: false }).showTime, toView({ timeFormat: 'odd' }).timeFormat, toView({ timeText: 'x'.repeat(99) }).timeText.length], [true, false, 'full', 40])
})
