import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { toItems, withoutGuide } from './chat'
import { makeTabFile } from './worker'
import { setLang } from './i18n'

setLang('ko')

const line = '─'.repeat(60)
const guide = 'You are working inside Orca, a multi-agent IDE.\n\n=== CLI COMMANDS ===\nx\n\n=== TASK ===\n'

test('영어 안내문을 걷어내고 실제 지시만 남긴다', () => {
  assert.equal(withoutGuide(guide + '# 검토 요청\n=== 제목 ===\n끝'), '# 검토 요청\n=== 제목 ===\n끝')
  const mail = `──── From: A (a) (status) ────\nSubject: 변경 안내\n본문 [1]\n[Reply: orca x]\n${line}\n\n[Agent mail. Status never wakes.]`
  assert.equal(withoutGuide(mail), '**변경 안내**\n본문 [1]')
  for (const same of ['그냥 지시', 'You are working inside Orca 라는 글', `표\n${line}\n[Reply: 남김]`]) assert.equal(withoutGuide(same), same)
})

test('안내문 보기를 켜면 원래 글을 그대로 준다', () => {
  const entries = [{ kind: 'message', role: 'user', text: guide + '할 일' }]
  assert.deepEqual(toItems(entries, false), [{ role: 'user', text: '할 일' }])
  assert.deepEqual(toItems(entries, false, true), [{ role: 'user', text: guide + '할 일' }])
})

test('탭 파일이 없으면 저장소에 잡히지 않는 폴더에 만든다', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agentboard-'))
  try {
    const file = await makeTabFile(root)
    assert.ok(existsSync(join(root, file)))
    assert.equal(readFileSync(join(root, '.agentboard', '.gitignore'), 'utf8'), '*\n')
    assert.equal(await makeTabFile(root), file)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
