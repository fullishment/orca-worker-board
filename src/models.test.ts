import { assert, test } from 'orca/testing'
import { agreedLabel, hasReply, lastModel, logStart } from './models'
import { modelName } from './words'

const line = (model: string, text: string, more = {}) =>
  JSON.stringify({ type: 'assistant', message: { model, content: [{ type: 'text', text }] }, ...more })

test('모델 번호를 읽기 쉬운 이름으로 바꾼다', () => {
  const names = {
    'claude-opus-5-6': 'Opus 5.6', 'claude-haiku-4-5-20251001': 'Haiku 4.5', 'claude-3-5-sonnet-20241022': 'Sonnet 3.5',
    'claude-sonnet-5[1m]': 'Sonnet 5', 'us.anthropic.claude-opus-5-6-v1:0': 'Opus 5.6', opus: 'Opus',
    'gpt-6-luna': 'GPT-6 Luna', 'gpt-5.1-codex': 'GPT-5.1 Codex', 'gemini-3-pro': 'Gemini 3 Pro', 'openai/gpt-6-luna': 'GPT-6 Luna', 'GPT-OSS 120B (Medium)': 'GPT-OSS 120B (Medium)', '': ''
  }
  for (const [id, name] of Object.entries(names)) assert.equal(modelName(id), name, id)
})

test('마지막 답의 모델을 읽고 안내문과 안에서 부른 작업자는 뺀다', () => {
  const text = [
    line('claude-opus-5-5', '하나'), line('claude-opus-5-6', '둘'), line('claude-haiku-5-5', '작업자', { isSidechain: true }),
    line('<synthetic>', '안내'), JSON.stringify({ type: 'user', message: { content: '"assistant"' } }), '{"type":"assistant","mess'
  ].join('\n')
  assert.equal(lastModel(text, false), 'claude-opus-5-6')
  assert.equal(lastModel(text, true), 'claude-haiku-5-5')
  assert.equal(lastModel('', false), '')
})

test('같은 말이 그대로 있는 기록만 짝으로 본다', () => {
  const said = '장바구니 화면에서 수량이 0이 되면 상품을 지우도록 고쳤습니다.'
  const text = line('claude-opus-5-6', `${said}\n`)
  assert.ok(hasReply(text, said))
  assert.ok(!hasReply(text, `${said} 끝`))
  // 짧은 말은 다른 대화에도 있을 수 있다.
  assert.ok(!hasReply(line('claude-opus-5-6', '네'), '네'))
  assert.ok(!hasReply(line('claude-opus-5-6', said, { isSidechain: true }), said))
})

test('안티그래비티 로그가 서로 다른 모델이면 비워 둔다', () => {
  const log = (label: string) => `x] Propagating selected model override to backend: label="${label}"\n`
  assert.equal(agreedLabel([log('Gemini 4 Carbon (Low)') + log('Gemini 4 Neon (High)'), '', log('Gemini 4 Neon (High)')]), 'Gemini 4 Neon (High)')
  assert.equal(agreedLabel([log('Gemini 4 Carbon (Low)'), log('Gemini 4 Neon (High)')]), '')
  assert.equal(agreedLabel([]), '')
  assert.equal(modelName('Gemini 4 Neon (High)'), 'Gemini 4 Neon (High)')
  assert.equal(logStart('cli-20261223_121719.log'), new Date(2026, 11, 23, 12, 17, 19).getTime())
  assert.equal(logStart('cli.log'), 0)
})
