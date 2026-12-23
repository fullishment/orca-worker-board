import { assert, test } from 'orca/testing'
import { setLang } from './i18n'
import { freshUsage, limitName, resetText, toUsage } from './usage'

const NOW = Date.UTC(2026, 11, 23, 9)
const HOUR = 3_600_000

test('남은 비율만 꺼내고 계정 정보는 담지 않는다', () => {
  setLang('ko')
  const usage = toUsage({
    claude: { accounts: [{ email: 'a@b.c' }] },
    rateLimits: {
      claude: { session: { usedPercent: 25, windowMinutes: 300, resetsAt: NOW + HOUR }, weekly: { usedPercent: 99.6, windowMinutes: 10080, resetsAt: NOW + 48 * HOUR }, usageMetadata: { account: { email: 'a@b.c' } } },
      // 적힌 시간은 5시간이지만 3주 뒤에 채워진다.
      codex: { session: { usedPercent: 36, windowMinutes: 300, resetsAt: NOW + 500 * HOUR }, weekly: null },
      // 이미 다시 채워진 값, 이상한 값
      antigravity: { session: { usedPercent: 42, windowMinutes: 300, resetsAt: NOW - 1 }, weekly: { usedPercent: '39' } },
      gemini: null, grokAuthConfigured: false
    }
  }, NOW)
  assert.deepEqual(usage.map((u) => [u.family, u.limits.map((l) => `${limitName(l)} ${l.left}`)]), [['Claude', ['5시간 75', '주간 1']], ['Codex', ['한도 64']]])
  assert.ok(!JSON.stringify(usage).includes('@'))
  assert.ok(resetText(usage[1]!.limits[0]!, NOW).includes('월'))
  assert.equal(resetText({ window: 0, left: 1, resets: 0 }, NOW), '')
  assert.deepEqual(freshUsage(usage, NOW + 2 * HOUR).map((u) => [u.family, u.limits.length]), [['Claude', 1], ['Codex', 1]])
  assert.deepEqual(freshUsage(usage, NOW + 900 * HOUR), [])
  for (const bad of [null, 'x', [], {}, { rateLimits: 3 }]) assert.deepEqual(toUsage(bad, NOW), [])
})
