// 가운데 탭의 나눠보기 화면. 보기 전용이며 글은 모두 textContent 로만 넣는다.
import { blocks, inline } from './chat'
import { currentLang, setLang, t } from './i18n'
import { orders, toOrder } from './order'
import { people, split, type Family, type Person } from './people'
import type { Board, Chat, Step } from './protocol'
import { agentModes as agentChoices, changes, chatModes, gridColumns, isAway, layouts, PER_ROW, perRowLabel, toChatMode, toView, withMaster, withMode, type AgentModes, type MasterModes, type Layout, type View } from './view'
import { familyLabel, logoOf, masterSwitch, stateLabel } from './words'
import { clock, type TimeFormat } from './clock'
import { amountOf, isLow, limitName, resetText, toUsageAs, usageChoices } from './usage'

const POLL_MS = 5_000

const style = document.createElement('style')
style.textContent = `
*{box-sizing:border-box;scrollbar-width:thin}
html.dark{color-scheme:dark}
html.light{color-scheme:light}
html,body{height:100%;margin:0}
body{--soft:color-mix(in srgb,var(--orca-foreground) 6%,transparent);--line:color-mix(in srgb,var(--orca-foreground) 12%,transparent);--busy:#3b82f6;--warn:#d97706;--bad:#dc2626;--good:#16a34a;
display:flex;flex-direction:column;background:var(--orca-background);color:var(--orca-foreground);font:13px/1.65 var(--orca-font-sans);word-break:keep-all;overflow-wrap:anywhere}
button,select{font:inherit;color:inherit;background:var(--orca-card);border:1px solid var(--line);border-radius:7px;padding:2px 9px;cursor:pointer}
button:hover{background:var(--orca-accent);color:var(--orca-accent-foreground)}
:focus-visible{outline:2px solid var(--orca-ring);outline-offset:1px}
header{display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap;padding:9px 14px;border-bottom:1px solid var(--line)}
header select{max-width:220px}
header label{display:flex;gap:5px;align-items:center;cursor:pointer;color:var(--orca-muted-foreground)}
header label:has(:checked){color:var(--orca-foreground)}
.agents{display:flex;gap:5px;flex-wrap:wrap}
.chip{position:relative;display:flex;gap:6px;align-items:center;padding:2px 9px 2px 4px;border:1px solid var(--line);border-radius:14px;background:var(--orca-card)}
.chip:not(:has(img)){padding-left:9px}
.chip:hover{border-color:var(--orca-muted-foreground)}
button.chip:hover{background:var(--orca-card);color:var(--orca-foreground)}
button.chip.off:hover{background:none;color:var(--orca-muted-foreground)}
.agents .tag{font-size:11px;font-weight:600;line-height:17px;padding:0 6px;border-radius:9px;border:1px solid var(--line);color:var(--orca-muted-foreground)}
.agents .tag.on{border-color:transparent;background:var(--orca-foreground);color:var(--orca-background)}
.chip.off .tag{opacity:.55}
.menu{position:fixed;margin:0;inset:auto;width:max-content;max-width:min(340px,96vw);padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--orca-card);color:var(--orca-foreground);box-shadow:0 8px 24px #0005}
.menu fieldset{border:0;margin:0;padding:0;min-width:0}
.menu legend{padding:2px 8px 4px;font-size:12px;font-weight:600;color:var(--orca-muted-foreground)}
.menu label{display:flex;gap:8px;align-items:center;padding:5px 8px;border-radius:6px;cursor:pointer}
.menu label:hover{background:var(--soft)}
.menu label:has(:disabled){opacity:.5;cursor:default}
.menu .lead{border-top:1px solid var(--line);margin-top:6px;padding-top:6px}
.chip .arrow{font-size:10px;color:var(--orca-muted-foreground)}
.chip em{font-style:normal;color:var(--orca-muted-foreground)}
.agents b{font-weight:600;color:var(--orca-muted-foreground)}
.agents b.on{color:var(--busy)}
.chip.off b{color:inherit}
.agents img{width:18px;height:18px}
.chip.pin{border-color:var(--busy)}
.chip.done{border-style:dashed}
.chip.off{background:none;border-style:dashed;color:var(--orca-muted-foreground)}
.chip.off img{filter:grayscale(1);opacity:.45}
.chip.alert-on::after{content:'';width:7px;height:7px;border-radius:50%;background:var(--warn)}
.chip.failed-on::after{background:var(--bad)}
.bar{display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap;width:100%}
.bar:has(.power){position:relative;min-height:28px;padding-right:88px}
.power{position:absolute;top:0;right:0}
/* 자리가 되면 사용량은 보기 방식과 같은 줄의 오른쪽 끝에, 좁으면 아랫줄 왼쪽에 온다. */
.options{flex:1 1 auto;width:auto;font-size:12px}
.usage{flex:0 1 auto;width:auto;font-size:12px;color:var(--orca-muted-foreground)}
.usages{display:flex;gap:4px 14px;flex-wrap:wrap}
.usages>span{display:flex;gap:6px;align-items:center;white-space:nowrap}
.usage img{width:15px;height:15px}
.usage b{font-weight:600;color:var(--orca-foreground)}
.usage .low b{color:var(--warn)}
.usage .out b{color:var(--bad)}
.sum{display:flex;gap:12px;flex-wrap:wrap}
.count{display:flex;gap:6px;align-items:center;white-space:nowrap}
.count::before{content:'';width:7px;height:7px;border-radius:50%;background:var(--tone,var(--orca-muted-foreground))}
.muted{color:var(--orca-muted-foreground)}
.alert{padding:6px 14px;border-bottom:1px solid var(--line);color:var(--orca-destructive)}
.alert.good{color:var(--orca-foreground)}
main,.dock{min-height:0;display:flex;gap:10px;padding:10px;overflow-x:auto}
main{flex:1}
.dock{flex:0 0 36%;border-top:1px solid var(--line)}
main.idle{flex:0 0 auto}
main.idle+.dock{flex:1}
section{flex:1 0 280px;min-width:0;display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--line);border-radius:12px;background:var(--orca-card)}
section.inner:not(:only-of-type){flex:0 0 240px}
body.down :is(main,.dock){flex-direction:column;overflow:hidden auto}
body.down section,body.down section.inner:not(:only-of-type){flex:1 0 300px}
body.grid :is(main,.dock){display:grid;grid-template-columns:repeat(var(--cols,1),minmax(240px,1fr));grid-auto-rows:minmax(300px,1fr);overflow:auto}
body.down .dock section{flex-basis:200px}
body.grid .dock{grid-auto-rows:minmax(200px,1fr)}
body.grid .empty{grid-column:1/-1}
/* 대화를 숨기면 칸이 글 높이만큼만 차지한다. */
body.brief .chat{display:none}
body.brief .top{border-bottom:0}
body.brief :is(main,.dock){align-content:flex-start;align-items:stretch;overflow:hidden auto}
body.brief .dock{flex:0 1 auto}
body.brief main:not(.idle)+.dock{max-height:36%}
body.brief section.working{border-color:color-mix(in srgb,var(--busy) 55%,transparent)}
body.brief .state .time{font-size:14px;font-weight:650}
body.brief.side :is(main,.dock){flex-wrap:wrap}
body.brief.side section,body.brief.side section.inner:not(:only-of-type){flex:0 1 320px}
body.brief.down section,body.brief.down section.inner:not(:only-of-type){flex:none}
body.brief.grid :is(main,.dock){grid-auto-rows:max-content;overflow:auto}
.layouts{display:flex}
.layouts button{border-radius:0;margin-left:-1px;color:var(--orca-muted-foreground)}
.layouts button:first-child{border-radius:7px 0 0 7px;margin-left:0}
.layouts button:last-child{border-radius:0 7px 7px 0}
.layouts button[aria-pressed=true]{background:var(--orca-accent);color:var(--orca-accent-foreground);font-weight:600}
section.needs{border-color:var(--warn)}
section.failed{border-color:var(--bad)}
.top{padding:12px 14px 9px;border-bottom:1px solid var(--line)}
.head{display:grid;grid-template-columns:30px minmax(0,1fr) auto;column-gap:10px;align-items:start}
.logo{grid-row:1/3;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:var(--soft);font-weight:700;color:var(--orca-muted-foreground)}
.logo img{width:100%;height:100%;display:block}
.name{display:contents}
.title{font-size:14px;font-weight:650;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.role{grid-column:2/4;grid-row:2;font-size:12px;color:var(--orca-muted-foreground)}
.role b{font-weight:600;color:var(--orca-foreground)}
.state{flex:none;display:flex;gap:6px;align-items:center;font-size:12px;font-weight:600;line-height:20px;white-space:nowrap;color:var(--tone,var(--orca-muted-foreground))}
.state .time{font-weight:400;font-variant-numeric:tabular-nums}
.state .time:empty{display:none}
.mark{width:8px;height:8px;border-radius:50%;background:currentColor}
.working{--tone:var(--busy)}
.needs{--tone:var(--warn)}
.failed{--tone:var(--bad)}
.done{--tone:var(--good)}
.state.working .mark{width:14px;height:14px;background:none;border:2px solid color-mix(in srgb,currentColor 25%,transparent);border-top-color:currentColor;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(1turn)}}
@media (prefers-reduced-motion:reduce){.state.working .mark{animation-duration:4s}}
.note{font-size:12px;margin-top:7px;padding:3px 9px;border-radius:6px;background:var(--soft);color:var(--orca-muted-foreground);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.actions{display:flex;gap:2px;flex-wrap:wrap;margin:6px 0 0 -7px}
.actions button{flex:none;white-space:nowrap;padding:0 7px;font-size:12px;border-color:transparent;background:none;color:var(--orca-muted-foreground)}
.actions button:hover{background:var(--soft);color:var(--orca-foreground)}
.actions button[aria-pressed=true]{background:var(--soft);color:var(--orca-foreground);font-weight:600}
.actions button.sure{background:var(--bad);color:#fff}
.chat{flex:1;min-height:0;overflow-y:auto;padding:12px 14px;background:var(--orca-background)}
.chat>*{max-width:860px}
.who{font-size:12px;font-weight:600;color:var(--orca-muted-foreground);margin-bottom:3px}
.user{background:var(--soft);border-left:3px solid var(--busy);border-radius:4px 9px 9px 4px;padding:8px 12px;margin:14px 0;max-height:160px;overflow-y:auto}
.user:first-child,.assistant:first-child{margin-top:0}
.assistant{margin:12px 0}
.gap{color:var(--orca-muted-foreground);text-align:center;font-size:12px;margin:12px 0}
.tools{font-size:12px;line-height:1.7;color:var(--orca-muted-foreground);margin:8px 0;padding-left:10px;border-left:2px solid var(--line)}
summary{cursor:pointer}
summary:hover{color:var(--orca-foreground)}
.failed-step{color:var(--orca-destructive)}
.tools pre{font-size:12px;white-space:pre-wrap;max-height:260px;overflow-y:auto;color:var(--orca-foreground);margin:3px 0 6px 12px}
.cap{margin-left:12px}
p,h4{margin:0 0 8px;white-space:pre-line}
p:last-child{margin-bottom:0}
h4{font-size:13.5px;margin-top:10px}
.li{display:flex;gap:7px;margin:0 0 5px}
.li>span:first-child{flex:none;white-space:nowrap;color:var(--orca-muted-foreground)}
.li>span:last-child{min-width:0;white-space:pre-line}
code,pre{font:12px var(--orca-font-mono);background:var(--soft);border-radius:5px}
code{padding:1px 5px}
table{border-collapse:collapse;font-size:12.5px}
.table{overflow-x:auto;margin:0 0 8px}
th,td{border:1px solid var(--line);padding:4px 9px;text-align:left;vertical-align:top;min-width:60px}
th{background:var(--soft);font-weight:600}
pre{padding:8px 10px;overflow-x:auto;margin:0 0 8px}
footer{display:flex;gap:6px;align-items:center;padding:8px 14px;border-top:1px solid var(--line);overflow-x:auto}
footer>span{flex:none;white-space:nowrap}
footer button{max-width:230px;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
footer img{width:15px;height:15px;margin-right:6px;vertical-align:-3px}
.empty{margin:auto;color:var(--orca-muted-foreground);text-align:center;padding:20px}
[hidden]{display:none!important}
`
document.head.append(style)

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

/** 에이전트 로고. 모르는 에이전트는 첫 글자를 보여 준다. */
function drawLogo(box: HTMLElement, person: Person): void {
  if (box.dataset.logo === person.logo && box.title === person.agent) return
  box.dataset.logo = person.logo
  box.title = person.agent
  const letter = (person.agent || '?').slice(0, 1).toUpperCase()
  if (!person.logo) return box.replaceChildren(letter)
  const image = el('img')
  image.alt = ''
  image.onerror = () => box.replaceChildren(letter)
  image.src = `../${person.logo}`
  box.replaceChildren(image)
}

const place = el('select')
const doneBox = el('input')
doneBox.type = 'checkbox'
const doneLabel = el('label')
const doneText = el('span')
doneLabel.append(doneBox, doneText)
const mode = el('select')
for (const { value } of chatModes()) {
  const option = el('option')
  option.value = value
  mode.append(option)
}
const order = el('select')
for (const { value } of orders()) {
  const option = el('option')
  option.value = value
  order.append(option)
}
let layout: Layout = 'side'
const layoutBar = el('div', 'layouts')
layoutBar.setAttribute('role', 'group')
const layoutButtons = layouts().map(({ value }) => {
  const button = el('button')
  button.onclick = () => {
    layout = value
    changed()
  }
  layoutBar.append(button)
  return [value, button] as const
})
const perRow = el('select')
for (const n of PER_ROW) {
  const option = el('option')
  option.value = String(n)
  perRow.append(option)
}
// 처음 읽기 전에는 고를 것이 없다.
place.hidden = true
perRow.hidden = true
const guideBox = el('input')
guideBox.type = 'checkbox'
const guideLabel = el('label')
const guideText = el('span')
guideLabel.append(guideBox, guideText)
const modelBox = el('input')
modelBox.type = 'checkbox'
const modelLabel = el('label')
const modelText = el('span')
modelLabel.append(modelBox, modelText)
const timeBox = el('input')
timeBox.type = 'checkbox'
const timeLabel = el('label')
const timeText = el('span')
timeLabel.append(timeBox, timeText)
const usageBox = el('input')
usageBox.type = 'checkbox'
const usageLabel = el('label')
const usageText = el('span')
usageLabel.append(usageBox, usageText)
const usageBar = el('div', 'bar usage')
const usageAs = el('select')
for (const { value } of usageChoices()) {
  const option = el('option')
  option.value = value
  usageAs.append(option)
}
const usageList = el('div', 'usages')
usageBar.append(usageAs, usageList)
usageBar.hidden = true
/** 모양은 사이드바에서 고른다. */
let timeShape: { timeFormat: TimeFormat; timeText: string } = { timeFormat: 'full', timeText: '' }
const powerButton = el('button')
powerButton.className = 'power'
powerButton.hidden = true
const onlyBox = el('input')
onlyBox.type = 'checkbox'
const onlyLabel = el('label')
const onlyText = el('span')
onlyLabel.append(onlyBox, onlyText)
onlyLabel.hidden = true
const agentBar = el('div', 'agents')
agentBar.setAttribute('role', 'group')
const summary = el('span', 'sum')
const header = el('header')
// 윗줄은 지금 상황, 아랫줄은 보기 방식
const topBar = el('div', 'bar')
topBar.append(place, agentBar, summary, powerButton)
const options = el('div', 'bar options')
options.append(mode, order, layoutBar, perRow, onlyLabel, doneLabel, guideLabel, modelLabel, usageLabel, timeLabel)
header.append(topBar, options, usageBar)
const alertBar = el('div', 'alert')
alertBar.setAttribute('role', 'status')
alertBar.hidden = true
const main = el('main')
const empty = el('div', 'empty')
main.append(empty)
/** 마스터 대화는 작업자들 아래에 둔다. */
const dock = el('div', 'dock')
dock.hidden = true
const footer = el('footer')
footer.hidden = true
document.body.append(header, alertBar, main, dock, footer)

/** 한 번만 만드는 단추와 이름표의 글. 말이 바뀌면 다시 부른다. */
function label(): void {
  document.documentElement.lang = currentLang()
  place.setAttribute('aria-label', t('작업 공간', 'Workspace'))
  doneLabel.title = t('「끝나면 숨기기」나 「항상 숨기기」를 고른 에이전트는 펼치지 않습니다', 'Agents set to “Hide when done” or “Always hide” stay hidden')
  doneText.textContent = t('끝난 작업자도 펼치기', 'Open finished workers too')
  mode.setAttribute('aria-label', t('볼 내용', 'Chat content'))
  chatModes().forEach((m, i) => (mode.options[i]!.text = m.label))
  order.setAttribute('aria-label', t('작업자 순서', 'Worker order'))
  orders().forEach((o, i) => (order.options[i]!.text = o.label))
  layoutBar.setAttribute('aria-label', t('칸 배치', 'Layout'))
  layouts().forEach((l, i) => (layoutButtons[i]![1].textContent = l.label))
  perRow.setAttribute('aria-label', t('격자 한 줄에 놓을 칸 수', 'Columns in each grid row'))
  PER_ROW.forEach((n, i) => (perRow.options[i]!.text = perRowLabel(n)))
  guideLabel.title = t('오르카가 지시에 자동으로 붙이는 영어 안내문까지 봅니다', 'Also shows the instructions Orca adds to each task by itself')
  guideText.textContent = t('영어 안내문 보기', 'Show Orca’s added instructions')
  modelLabel.title = t('Opus 5.6처럼 대화에 쓰는 모델을 이름 아래에 보여 줍니다. 알 수 없으면 나오지 않습니다', 'Shows the model of each chat, such as Opus 5.6, below its name. Nothing appears when it is not known')
  modelText.textContent = t('모델 버전 보기', 'Show model versions')
  usageLabel.title = t('에이전트마다 요금제 한도가 얼마나 남았는지, 또는 얼마나 썼는지 보여 줍니다. 오르카가 아는 에이전트만 나옵니다', 'Shows how much of each agent’s plan limit is left or used. Only agents Orca knows about appear')
  usageAs.setAttribute('aria-label', t('사용량을 어떻게 볼지', 'How to show usage'))
  usageChoices().forEach((c, i) => (usageAs.options[i]!.text = c.label))
  usageText.textContent = t('사용량 보기', 'Show usage')
  timeLabel.title = t('진행 중인 작업자가 얼마나 일했는지 보여 줍니다. 시간 모양은 오른쪽 사이드바에서 고릅니다', 'Shows how long each busy worker has been working. Choose the time format in the right sidebar')
  timeText.textContent = t('일한 시간 보기', 'Show working time')
  powerButton.title = t('이 화면만 끄고 켭니다. 작업자들은 그대로 일합니다', 'Turns only this board on or off. Your workers keep working')
  onlyText.textContent = t('고정한 작업자만', 'Pinned workers only')
  agentBar.setAttribute('aria-label', t('에이전트별 보기', 'View by agent'))
  if (!board) empty.textContent = t('작업자를 찾는 중입니다…', 'Looking for workers…')
}

let board: Board | null = null
let chats: Record<string, Chat> = {}
/** 빈 글이면 가장 바쁜 작업 공간을 자동으로 고른다. */
let chosen = ''
/** 끝났지만 잠시 펼쳐 둔 칸 */
const expanded = new Set<string>()
let fixed: string[] = []
let agentModes: AgentModes = {}
let masterModes: MasterModes = {}

type Column = {
  /** 시간을 셀 때의 시작 시각. 세지 않으면 0 */
  since: number
  root: HTMLElement; logo: HTMLElement; state: HTMLElement; status: HTMLElement; time: HTMLElement; role: HTMLElement; fold: HTMLButtonElement; pin: HTMLButtonElement; tidy: HTMLButtonElement; close: HTMLButtonElement
  title: HTMLElement; note: HTMLElement; chat: HTMLElement; drawn: string
  /** 펼쳐 둔 도구 기록. 새 글이 와서 다시 그려도 유지한다. */
  steps: Set<string>
}
const columns = new Map<string, Column>()

function rich(target: HTMLElement, text: string): void {
  for (const part of inline(text)) {
    target.append(part.type === 'text' ? part.text : el(part.type, '', part.text))
  }
}

function drawText(target: HTMLElement, source: string): void {
  for (const block of blocks(source)) {
    if (block.type === 'pre') target.append(el('pre', '', block.text))
    else if (block.type === 'table') {
      const box = el('div', 'table')
      const table = el('table')
      block.rows.forEach((cells, i) => {
        const row = table.insertRow()
        for (const cell of cells) {
          const node = el(i ? 'td' : 'th')
          rich(node, cell)
          row.append(node)
        }
      })
      box.append(table)
      target.append(box)
    }
    else if (block.type === 'li') {
      const row = el('div', 'li')
      row.style.paddingLeft = `${block.depth * 14}px`
      const body = el('span')
      rich(body, block.text)
      row.append(el('span', '', block.mark), body)
      target.append(row)
    } else {
      const node = el(block.type === 'h' ? 'h4' : 'p')
      rich(node, block.text)
      target.append(node)
    }
  }
}

/** 일하는 중이면 일한 시간, 아니면 바뀐 지 얼마나 됐는지 */
function ago(at: number, isWorking: boolean): string {
  const minutes = Math.floor((Date.now() - at) / 60_000)
  if (!at) return ''
  if (minutes < 1) return isWorking ? t('방금', 'just started') : t('방금', 'just now')
  const [n, ko, en] =
    minutes < 60 ? [minutes, '분', 'm'] : minutes < 1440 ? [Math.floor(minutes / 60), '시간', 'h'] : [Math.floor(minutes / 1440), '일', 'd']
  return isWorking ? t(`${n}${ko}째`, `for ${n}${en}`) : t(`${n}${ko} 전`, `${n}${en} ago`)
}

/** 1초마다 이미 아는 시작 시각으로 숫자만 바꾼다. 일하는 작업자가 없거나 꺼져 있으면 멈춘다. */
let ticking: ReturnType<typeof setInterval> | undefined
function tick(): void {
  const isRunning = !document.hidden && !board?.off && [...columns.values()].some((c) => c.since)
  if (isRunning) ticking ??= setInterval(tick, 1_000)
  else {
    clearInterval(ticking)
    ticking = undefined
  }
  for (const { since, time } of columns.values()) {
    const text = since ? clock((Date.now() - since) / 1000, timeShape.timeFormat, timeShape.timeText) : ''
    if (time.textContent !== text) time.textContent = text
  }
}

function makeColumn(id: string, parent: HTMLElement): Column {
  const root = el('section')
  const top = el('div', 'top')
  const head = el('div', 'head')
  const logo = el('div', 'logo')
  const name = el('div', 'name')
  const title = el('div', 'title')
  const role = el('div', 'role')
  name.append(title, role)
  const state = el('div', 'state')
  const status = el('span')
  const time = el('span', 'time')
  state.append(status, time, el('span', 'mark'))
  head.append(logo, name, state)
  const fold = el('button', '', t('접기', 'Collapse'))
  fold.onclick = () => {
    expanded.delete(id)
    draw()
  }
  const pin = el('button')
  pin.title = t('끝나도 계속 맨 앞에 보이게 고정합니다', 'Keeps this worker first, even when it is done')
  pin.onclick = () => {
    if (fixed.includes(id)) {
      fixed = fixed.filter((other) => other !== id)
      // 풀자마자 사라지면 놀라므로 보던 칸은 펼친 채로 둔다.
      expanded.add(id)
      // 고정이 하나도 없으면 안 보이는 체크가 남아 나중에 갑자기 켜지지 않게 한다.
      if (!visible().hasFixed) onlyBox.checked = false
    } else fixed = [...fixed, id]
    changed()
  }
  const tidy = el('button', '', t('정리함으로', 'Archive'))
  tidy.title = t('화면에서 치웁니다. 정리함에서 되돌릴 수 있습니다', 'Clears it from view. You can restore it from Archived')
  tidy.onclick = () => void setTidy([id], true)
  const close = el('button', '', t('대화 닫기', 'Close chat'))
  close.title = t('오르카에 열린 이 작업자의 대화를 닫습니다. 기록은 남습니다', 'Closes this worker’s chat in Orca. Its history is kept')
  let armed: ReturnType<typeof setTimeout> | undefined
  const disarm = () => {
    clearTimeout(armed)
    armed = undefined
    close.className = ''
    close.textContent = t('대화 닫기', 'Close chat')
  }
  close.onclick = () => {
    if (armed) {
      disarm()
      void closeWorker(id, close)
      return
    }
    close.className = 'sure'
    close.textContent = t('정말 닫을까요?', 'Close it?')
    armed = setTimeout(disarm, 5_000)
  }
  const actions = el('div', 'actions')
  actions.append(pin, fold, tidy, close)
  const note = el('div', 'note')
  top.append(head, note, actions)
  const chat = el('div', 'chat')
  chat.tabIndex = 0
  root.append(top, chat)
  parent.append(root)
  return { since: 0, root, logo, state, status, time, role, fold, pin, tidy, close, title, note, chat, drawn: '', steps: new Set() }
}

function drawStep(step: Step, opened: Set<string>): HTMLElement {
  const label = step.failed ? `${stateLabel('failed')} · ${step.label}` : step.label
  if (!step.input && !step.result) return el('div', step.failed ? 'failed-step' : '', label)
  const node = el('details')
  node.append(el('summary', step.failed ? 'failed-step' : '', label))
  const fill = () => {
    if (node.childElementCount > 1) return
    if (step.input) node.append(el('div', 'cap', t('실행한 내용', 'Input')), el('pre', '', step.input))
    node.append(el('div', 'cap', step.result ? t('결과', 'Result') : t('결과: 아직 없거나 비어 있음', 'Result: none yet, or empty')))
    if (step.result) node.append(el('pre', '', step.result))
  }
  if (opened.has(step.id)) {
    fill()
    node.open = true
  }
  node.ontoggle = () => {
    if (node.open) {
      fill()
      opened.add(step.id)
    } else opened.delete(step.id)
  }
  return node
}

function drawChat(column: Column, person: Person): void {
  const chat = person.session ? chats[person.session] : undefined
  const key = person.session ? JSON.stringify(chat ?? skipped.has(person.session)) : 'inner'
  if (key === column.drawn) return
  const box = column.chat
  // 맨 아래를 보고 있을 때만 새 글을 따라간다.
  const follow = !column.drawn || box.scrollHeight - box.scrollTop - box.clientHeight < 40
  const keep = box.scrollTop
  column.drawn = key
  box.replaceChildren()
  if (!person.session) {
    box.append(el('div', 'muted', t('대화 기록을 찾지 못했습니다. 방금 시작했다면 곧 나타납니다. 계속 나오지 않으면 그 에이전트가 기록을 남기지 않는 것이라 상태만 볼 수 있습니다.', 'No chat history found. If the worker just started, it will appear soon. If nothing appears, that agent keeps no history here and only the status is available.')))
  } else if (!chat) {
    box.append(el('div', 'muted', skipped.has(person.session)
      ? t(`칸이 많아 앞의 ${CHAT_LIMIT}개만 대화를 읽습니다. 이 대화를 보려면 고정하세요.`, `Only the first ${CHAT_LIMIT} chats are read at once. To read this one, pin it.`)
      : t('대화를 읽는 중…', 'Reading the chat…')))
  } else {
    if (chat.error) box.append(el('div', 'muted', t('대화를 읽지 못했습니다: ', 'Could not read the chat: ') + chat.error))
    else if (!chat.items.length) box.append(el('div', 'muted', t('아직 보여 줄 대화가 없습니다.', 'Nothing to show yet.')))
    let speaker = ''
    for (const item of chat.items) {
      const node = el('div', item.role)
      if (item.role === 'user') node.tabIndex = 0
      // 같은 쪽이 이어 말하면 이름을 되풀이하지 않는다.
      if ((item.role === 'user' || item.role === 'assistant') && item.role !== speaker) {
        speaker = item.role
        node.append(el('div', 'who', item.role === 'user' ? (person.master ? t('요청', 'Request') : t('지시', 'Instructions')) : person.master ? person.role : person.agent || t('작업자', 'Worker')))
      }
      if (item.role === 'gap') node.textContent = t('⋯ 중간 대화는 길어서 줄였습니다 ⋯', '⋯ Middle of a long chat left out ⋯')
      else if (item.role === 'tools') node.append(...item.steps.map((step) => drawStep(step, column.steps)))
      else drawText(node, item.text)
      box.append(node)
    }
  }
  box.scrollTop = follow ? box.scrollHeight : keep
}

/** 대화 없이 상태만 보는지 */
const isBrief = () => mode.value === 'none'

/** 자동일 때 지금 보여 주는 곳. 일하는 작업자가 있는 동안은 다른 곳으로 옮기지 않는다. */
let autoId = ''
function current() {
  const groups = board?.groups ?? []
  const picked = groups.find((g) => g.id === chosen)
  if (picked) return picked
  const now = groups.find((g) => g.id === autoId)
  const next = now?.workers.some((w) => w.state === 'working' || w.state === 'needs') ? now : groups[0]
  autoId = next?.id ?? ''
  return next
}

function visible() {
  return split(board?.groups ?? [], current(), {
    masters: masterModes,
    showDone: doneBox.checked,
    expanded,
    fixed,
    onlyFixed: onlyBox.checked,
    agents: agentModes,
    order: toOrder(order.value)
  })
}

let placeKey = ''
function drawPlaces(): void {
  const options = (board?.groups ?? []).map((g) => [g.id, g.name] as const)
  const autoName = chosen ? options[0]?.[1] : current()?.name
  const key = JSON.stringify([options, chosen, autoName])
  if (key === placeKey) return
  placeKey = key
  const auto = el('option', '', `${t('자동', 'Auto')} (${autoName ?? t('없음', 'none')})`)
  auto.value = ''
  place.replaceChildren(auto, ...options.map(([id, name]) => {
    const option = el('option', '', name)
    option.value = id
    return option
  }))
  place.value = options.some(([id]) => id === chosen) ? chosen : ''
}

type Chip = {
  root: HTMLButtonElement; text: HTMLElement; menu: HTMLElement; choices: HTMLInputElement[]
  lead: HTMLElement; leadBox: HTMLInputElement; leadText: HTMLElement
}
const chips = new Map<string, Chip>()
/** 에이전트 하나의 버튼. 누르면 보기와, 마스터를 맡은 에이전트면 마스터 대화도 고르는 상자가 열린다. */
function makeChip(name: string): Chip {
  const root = el('button', 'chip')
  const logo = logoOf(name.toLowerCase(), '')
  if (logo) {
    const image = el('img')
    image.alt = ''
    image.src = `../${logo}`
    root.append(image)
  }
  const text = el('span')
  root.append(text, el('span', 'arrow', '▾'))

  const menu = el('div', 'menu')
  menu.popover = 'auto'
  root.popoverTargetElement = menu
  root.setAttribute('aria-haspopup', 'dialog')
  menu.setAttribute('role', 'dialog')
  menu.setAttribute('aria-label', t(`${familyLabel(name)} 보기`, `${familyLabel(name)} view`))
  menu.addEventListener('toggle', () => {
    if (!menu.matches(':popover-open')) return
    const at = root.getBoundingClientRect()
    menu.style.left = `${Math.max(4, Math.min(at.left, document.body.clientWidth - menu.offsetWidth - 4))}px`
    menu.style.top = `${at.bottom + 4}px`
    ;(menu.querySelector<HTMLInputElement>('input:checked') ?? menu.querySelector('input'))?.focus()
  })
  // Tab 으로 상자를 벗어나면 열린 채 남지 않게 닫는다.
  menu.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && !menu.contains(e.relatedTarget)) menu.hidePopover()
  })
  const group = el('fieldset')
  group.append(el('legend', '', t(`${familyLabel(name)} 보기`, `${familyLabel(name)} view`)))
  const choices = agentChoices().map(({ value, label }) => {
    const input = el('input')
    input.type = 'radio'
    input.name = `view-${name}`
    input.value = value
    input.onchange = () => pickAgent(name, value)
    const row = el('label')
    row.append(input, label)
    group.append(row)
    return input
  })
  const lead = el('label', 'lead')
  const leadBox = el('input')
  leadBox.type = 'checkbox'
  leadBox.onchange = () => {
    masterModes = withMaster(masterModes, name, leadBox.checked)
    changed()
  }
  const leadText = el('span')
  lead.append(leadBox, leadText)
  menu.append(group, lead)
  document.body.append(menu)
  return { root, text, menu, choices, lead, leadBox, leadText }
}

function pickAgent(name: string, value: string): void {
  agentModes = withMode(agentModes, name, value)
  // 고정이 하나도 없으면 안 보이는 체크가 남아 나중에 갑자기 켜지지 않게 한다.
  if (!visible().hasFixed) onlyBox.checked = false
  changed()
  // 자동으로 정리됐던 작업자는 워커가 다시 판단해야 돌아온다.
  void load()
}
function drawAgents(agents: readonly Family[]): void {
  for (const [key, chip] of chips) {
    if (agents.some((a) => a.name === key)) continue
    chip.root.remove()
    chip.menu.remove()
    chips.delete(key)
  }
  for (const agent of agents) {
    const { master } = agent
    const name = familyLabel(agent.name)
    let chip = chips.get(agent.name)
    if (!chip) chips.set(agent.name, (chip = makeChip(agent.name)))
    const mode = agent.mode ?? 'auto'
    const short = agentChoices().find((m) => m.value === mode)!.short
    const isOff = mode === 'off'
    const alert = isOff && agent.alerts ? t(`, 살펴볼 작업자 ${agent.alerts}명`, `, ${agent.alerts} to check`) : ''
    chip.text.replaceChildren(
      `${name} `,
      ...(master ? [el('span', master.on && !isOff ? 'tag on' : 'tag', master.role), ' '] : []),
      ...(agent.count
        ? [el('b', agent.busy ? 'on' : '', t(`진행 ${agent.busy}`, `${agent.busy} working`)), t(` · 전체 ${agent.count}`, ` · ${agent.count} total`)]
        : [el('b', '', t('작업자 없음', 'no workers'))]),
      ...(short ? [el('em', '', ` · ${short}`)] : [])
    )
    chip.root.className = ['chip', mode, alert && 'alert-on', alert && agent.failed && 'failed-on'].filter(Boolean).join(' ')
    chip.root.title = t(`${name}의 대화를 어떻게 보여 줄지 고릅니다${alert}. 하던 일에는 영향이 없습니다`, `Choose how to show ${name} chats${alert}. Their work is not affected`)
    chip.root.setAttribute('aria-label', chip.text.textContent + alert)
    for (const input of chip.choices) input.checked = input.value === mode
    chip.lead.hidden = !master
    chip.leadBox.checked = !!master?.on
    // 항상 숨기는 에이전트는 마스터 대화도 숨는다.
    chip.leadBox.disabled = isOff
    chip.leadText.textContent = masterSwitch(!!current()?.workers.length, mode)
  }
  const order = agents.map((a) => chips.get(a.name)!.root)
  if (order.some((node, i) => agentBar.children[i] !== node)) agentBar.append(...order)
}

let foldedKey = ''
let showTidied = false

function footerButton(text: string, title: string, onclick: () => void): HTMLButtonElement {
  const button = el('button', '', text)
  button.title = title
  button.setAttribute('aria-label', title)
  button.onclick = onclick
  return button
}

async function setTidy(ids: string[], hide: boolean): Promise<void> {
  try {
    board = await orca.plugin.request('tidy.set', { ids, hide }, { timeoutMs: 60_000 })
    for (const id of ids) {
      if (hide) expanded.delete(id)
      else expanded.add(id)
    }
    draw()
    await loadChats()
    problem('')
  } catch (e) {
    problem(t('정리하지 못했습니다: ', 'Could not archive: ') + (e as Error).message)
  }
}

async function closeWorker(id: string, button: HTMLButtonElement): Promise<void> {
  button.disabled = true
  try {
    const { closed, message } = await orca.plugin.request('worker.close', { id }, { timeoutMs: 60_000 })
    // 펼쳐 둔 칸이어도 닫으면 정리함으로 간다.
    if (closed) expanded.delete(id)
    await load()
    problem(message, closed)
    noticeUntil = Date.now() + 8_000
  } catch (e) {
    problem(t('대화를 닫지 못했습니다: ', 'Could not close the chat: ') + (e as Error).message)
  } finally {
    button.disabled = false
  }
}

/** 칸을 급한 순서로 놓는다. 옮길 때만 읽던 위치와 초점을 되돌린다. */
function arrange(parent: HTMLElement, order: HTMLElement[]): void {
  const now = Array.from(parent.querySelectorAll<HTMLElement>(':scope > section'))
  if (now.length === order.length && now.every((node, i) => node === order[i])) return
  const focused = document.activeElement
  const places = Array.from(parent.querySelectorAll<HTMLElement>('.chat')).map((box) => [box, box.scrollTop] as const)
  parent.append(...order)
  for (const [box, top] of places) box.scrollTop = top
  if (focused instanceof HTMLElement && parent.contains(focused)) focused.focus({ preventScroll: true })
}

/** 칸 크기가 바뀌어도 맨 아래를 보던 대화는 맨 아래에 둔다. */
let layoutKey = ''
function setLayout(open: readonly Person[]): void {
  const cols = (isMaster: boolean) => gridColumns(Number(perRow.value), open.filter((p) => p.master === isMaster).length, document.body.clientWidth)
  const [mainCols, dockCols] = [cols(false), cols(true)]
  const key = [layout, mainCols, dockCols, isBrief()].join()
  if (key === layoutKey) return
  layoutKey = key
  const atEnd = [...columns.values()].map((c) => c.chat).filter((c) => c.scrollHeight - c.scrollTop - c.clientHeight < 40)
  document.body.classList.remove('side', 'down', 'grid')
  document.body.classList.add(layout)
  document.body.classList.toggle('brief', isBrief())
  main.style.setProperty('--cols', String(mainCols))
  dock.style.setProperty('--cols', String(dockCols))
  for (const [value, button] of layoutButtons) button.setAttribute('aria-pressed', String(value === layout))
  perRow.hidden = layout !== 'grid'
  for (const chat of atEnd) chat.scrollTop = chat.scrollHeight
}

let usageKey = ''
function drawUsage(): void {
  const usage = board?.off || !usageBox.checked ? [] : board?.usage ?? []
  usageBar.hidden = !usage.length
  const as = toUsageAs(usageAs.value)
  const key = currentLang() + as + JSON.stringify(usage)
  if (key === usageKey) return
  usageKey = key
  usageList.replaceChildren(...usage.map(({ family, limits }) => {
    const box = el('span')
    const logo = logoOf(family.toLowerCase(), '')
    if (logo) {
      const image = el('img')
      image.alt = ''
      image.src = `../${logo}`
      box.append(image)
    }
    box.append(familyLabel(family))
    for (const limit of limits) {
      const part = el('span', limit.left <= 5 ? 'out' : isLow(limit) ? 'low' : '')
      part.append(`${limitName(limit)} `, el('b', '', `${amountOf(limit, as)}%`))
      // 얼마 안 남았으면 언제 다시 쓸 수 있는지 바로 보여 준다.
      if (isLow(limit) && limit.resets) part.append(` (${resetText(limit)})`)
      box.append(part)
    }
    box.title = limits.map((l) => [`${limitName(l)} ${amountOf(l, as)}%`, resetText(l)].filter(Boolean).join(' · ')).join('\n')
    return box
  }))
}

function draw(): void {
  if (!board) return
  powerButton.hidden = false
  powerButton.textContent = board.off ? t('켜기', 'Turn on') : t('끄기', 'Turn off')
  for (const control of [place, options, mode, doneLabel, summary]) control.hidden = !!board.off
  guideLabel.hidden = isBrief()
  drawUsage()
  drawPlaces()
  const { open, folded, hasFixed, tidied, foldable, agents } = visible()
  drawAgents(agents)
  setLayout(open)
  agentBar.hidden = !!board.off || !agents.length
  onlyLabel.hidden = !!board.off || !hasFixed
  const team = [...open, ...folded].filter((p) => !p.master)
  const busy = team.filter((p) => p.state === 'working').length
  // 마스터 칸을 숨겨도 상태는 한마디로 알려 준다.
  const group = current()
  const lead = (group ? people(group) : []).find((p) => p.lead)
  const counts = ([
    ['needs', stateLabel('needs'), team.filter((p) => p.state === 'needs').length],
    ['failed', stateLabel('failed'), team.filter((p) => p.state === 'failed').length],
    ['needs', t('소식 없음', 'No activity'), team.filter((p) => p.quiet).length],
    ['working', stateLabel('working'), busy]
  ] as const).filter(([tone, , n]) => n || tone === 'working')
  summary.replaceChildren(...counts.map(([tone, name, n]) => el('span', `count ${tone}`, `${name} ${n}`)))
  if (lead && !open.some((p) => p.id === lead.id)) summary.append(el('span', 'muted', `${lead.role}: ` + [modelBox.checked && lead.model, lead.status].filter(Boolean).join(' · ')))
  empty.hidden = open.some((p) => !p.master)
  dock.hidden = !open.some((p) => p.master)
  main.className = !empty.hidden && !dock.hidden ? 'idle' : ''
  const away = agents.reduce((n, a) => n + (a.mode === 'off' ? a.active : 0), 0)
  empty.textContent = board.off
    ? t('현황판이 꺼져 있습니다. 작업자들은 그대로 일하고 있습니다. 오른쪽 위 「켜기」를 누르면 다시 보입니다.', 'The board is off. Your workers keep working. Press “Turn on” at the top right to see them again.')
    : away
    ? t(`숨긴 에이전트의 작업자 ${away}명이 일하고 있거나 확인을 기다립니다. 위쪽 에이전트 버튼에서 「기본」을 고르면 보입니다.`, `Hidden workers that are busy or need you: ${away}. Choose “Default” on the agent button above to see them.`)
    : folded.some((p) => !p.master)
    ? isBrief()
      ? t('지금 일하는 작업자가 없습니다. 아래 이름을 누르면 끝난 작업자를 펼칩니다.', 'No workers are busy right now. Press a name below to open a finished worker.')
      : t('지금 일하는 작업자가 없습니다. 아래 이름을 누르면 끝난 작업자의 대화를 볼 수 있습니다.', 'No workers are busy right now. Press a name below to read a finished worker’s chat.')
    : agents.some((a) => a.count && isAway(a.mode, 'done'))
    ? t('지금 보여 줄 작업자가 없습니다. 숨긴 작업자는 위쪽 에이전트 버튼에서 「기본」을 고르면 다시 보입니다.', 'No workers to show. To see hidden ones, choose “Default” on the agent button above.')
    : tidied.length
    ? t(`지금 일하는 작업자가 없습니다. 끝난 작업자 ${tidied.length}명은 아래 정리함에 있습니다.`, `No workers are busy right now. Finished workers archived below: ${tidied.length}.`)
    : t('작업자가 없습니다. 마스터가 작업자를 부르면 여기에 나타납니다.', 'No workers. They appear here when the coordinator starts them.')

  const ids = new Set(open.map((p) => p.id))
  for (const [id, column] of columns) {
    if (ids.has(id)) continue
    column.root.remove()
    columns.delete(id)
  }
  open.forEach((person) => {
    let column = columns.get(person.id)
    if (!column) columns.set(person.id, (column = makeColumn(person.id, person.master ? dock : main)))
    const tone = person.quiet ? 'needs' : person.stopped ? 'waiting' : person.state
    column.root.className = [tone, !person.session && 'inner'].filter(Boolean).join(' ')
    drawLogo(column.logo, person)
    column.root.setAttribute('aria-label', person.title)
    column.state.className = `state ${tone}`
    column.status.textContent = person.status
    // 「소식 없음」에는 이미 다른 시간이 적혀 있어, 일한 시간은 이름 아래에 둔다.
    const isWorking = person.state === 'working'
    column.since = timeBox.checked && isWorking && !person.quiet ? person.at : 0
    const time = column.since || (isWorking && !timeBox.checked) ? '' : ago(person.at, isWorking)
    const model = modelBox.checked ? person.model : ''
    const rest = [person.role, time].filter(Boolean).join(' · ')
    if (column.role.dataset.text !== `${person.agent}|${model}|${rest}`) {
      column.role.dataset.text = `${person.agent}|${model}|${rest}`
      column.role.replaceChildren(person.agent, ...(model ? [person.agent ? ' · ' : '', el('b', '', model)] : []), person.agent || model ? ' · ' : '', rest)
    }
    column.time.title = t('지금까지 일한 시간입니다', 'How long it has been working')
    column.role.title = !time ? '' : isWorking ? t('시간은 일한 시간입니다', 'Time is how long it has worked') : t('시간은 마지막으로 바뀐 때입니다', 'Time is when it last changed')
    const isFixed = fixed.includes(person.id)
    column.pin.hidden = person.master
    column.pin.textContent = isFixed ? t('고정됨', 'Pinned') : t('고정', 'Pin')
    column.pin.setAttribute('aria-pressed', String(isFixed))
    column.tidy.hidden = isFixed || person.master || person.state !== 'done'
    column.close.hidden = isFixed || !person.closable
    column.fold.hidden = !foldable.has(person.id)
    for (const button of [column.pin, column.fold, column.tidy]) {
      button.setAttribute('aria-label', t(`${person.title} ${button.textContent}`, `${button.textContent}: ${person.title}`))
    }
    column.title.textContent = person.title
    column.title.title = person.title
    const note = isBrief() ? person.fact : person.note
    column.note.textContent = note
    column.note.hidden = !note
    if (!isBrief()) drawChat(column, person)
  })
  for (const [parent, isMaster] of [[main, false], [dock, true]] as const) {
    arrange(parent, open.filter((p) => p.master === isMaster).map((p) => columns.get(p.id)!.root))
  }
  tick()

  footer.hidden = !folded.length && !tidied.length
  const key = JSON.stringify([folded.map((p) => [p.id, p.title, p.state]), tidied.map((p) => [p.id, p.title]), showTidied])
  if (key === foldedKey) return
  foldedKey = key
  const withLogo = (button: HTMLButtonElement, p: Person) => {
    if (!p.logo) return button
    const image = el('img')
    image.alt = ''
    image.src = `../${p.logo}`
    button.prepend(image)
    return button
  }
  const open1 = (p: Person) =>
    withLogo(footerButton(p.title, t(`${p.title} 펼치기`, `Open ${p.title}`), () => {
      expanded.add(p.id)
      draw()
      const column = columns.get(p.id)
      column?.root.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      // 대화를 숨겼으면 누를 수 있는 단추로 초점을 옮긴다.
      ;(isBrief() ? (column?.fold.hidden ? column.pin : column?.fold) : column?.chat)?.focus({ preventScroll: true })
      refreshChats()
    }), p)
  const done = folded.filter((p) => p.state === 'done' && !p.master).map((p) => p.id)
  const parts: Node[] = []
  if (folded.length) parts.push(el('span', 'muted', t(`접어 둔 ${folded.length}명`, `Collapsed: ${folded.length}`)))
  if (done.length) {
    parts.push(footerButton(t('모두 정리', 'Archive all'), t('끝난 작업자를 화면에서 치웁니다. 고정한 작업자는 남습니다', 'Clears finished workers from view. Pinned workers stay'), () => void setTidy(done, true)))
  }
  parts.push(...folded.map(open1))
  if (tidied.length) {
    const toggle = footerButton(t(`정리함 ${tidied.length}명 ${showTidied ? '닫기' : '열기'}`, `${showTidied ? 'Hide' : 'Show'} archived: ${tidied.length}`), t('정리한 작업자를 보고 되돌립니다', 'See and restore archived workers'), () => {
      showTidied = !showTidied
      draw()
    })
    toggle.setAttribute('aria-expanded', String(showTidied))
    parts.push(toggle)
    if (showTidied) {
      parts.push(...tidied.map((p) => footerButton(`↩ ${p.title}`, t(`${p.title} 되돌리기`, `Restore ${p.title}`), () => void setTidy([p.id], false))))
    }
  }
  footer.replaceChildren(...parts)
}

/** 방금 띄운 안내를 자동 새로 고침이 바로 지우지 않게 한다. */
let noticeUntil = 0
function problem(text: string, good = false): void {
  alertBar.className = good ? 'alert good' : 'alert'
  alertBar.textContent = text
  alertBar.hidden = !text
}

/** 한 번에 읽는 대화 수. 워커가 기억하는 수보다 작아야 같은 대화를 자꾸 다시 읽지 않는다. */
const CHAT_LIMIT = 24
let skipped: ReadonlySet<string> = new Set()
/** 새로 읽기 시작하면 앞서 읽던 것은 그만둔다. */
let chatTurn = 0
async function loadChats(): Promise<void> {
  const turn = ++chatTurn
  // 숨긴 대화는 읽지도 않아 컴퓨터가 할 일이 준다.
  if (isBrief()) return
  const all = visible().open.map((p) => p.session).filter(Boolean)
  const sessions = all.slice(0, CHAT_LIMIT)
  const left = all.slice(CHAT_LIMIT)
  if (left.join() !== [...skipped].join()) {
    skipped = new Set(left)
    draw()
  }
  if (!sessions.length) return
  const asked = mode.value
  const detail = asked === 'detail'
  const guide = guideBox.checked
  // 응답 한도(1 MiB)를 넘지 않게 4명씩 나눠 묻는다.
  for (let i = 0; i < sessions.length; i += 4) {
    const next = await orca.plugin.request('chat.get', { sessions: sessions.slice(i, i + 4), detail, guide }, { timeoutMs: 60_000 })
      .catch((e: Error) => e)
    // 읽는 사이에 볼 내용을 바꿨으면 답도 오류도 버린다.
    if (turn !== chatTurn || asked !== mode.value || guide !== guideBox.checked) return
    if (next instanceof Error) throw next
    chats = { ...chats, ...next }
    draw()
  }
}

const refreshChats = () =>
  void loadChats().catch((e: Error) => problem(t('대화를 읽지 못했습니다: ', 'Could not read the chat: ') + e.message))

/** 워커에 알린 말. 워커가 만드는 글도 같은 말로 나오게 한다. */
let told = ''
/** 오르카의 말이 바뀌었으면 화면 글을 새로 쓰고 워커에도 알린다. */
async function follow(): Promise<void> {
  const { locale } = orca
  if (told === locale) return
  if (setLang(locale)) {
    label()
    chats = {}
    noticeUntil = 0
    // 만들 때 글이 정해지는 것들은 비우고 다시 그린다.
    for (const { root } of columns.values()) root.remove()
    for (const { root, menu } of chips.values()) {
      root.remove()
      menu.remove()
    }
    columns.clear()
    chips.clear()
    placeKey = ''
    foldedKey = ''
    draw()
  }
  try {
    await orca.plugin.request('lang.set', { locale })
    told = locale
    chats = {}
  } catch {
    // 못 알려도 현황은 보여 준다. 다음에 읽을 때 다시 알린다.
  }
}

let loading = false
/** 읽는 중에 설정이 바뀌면 끝나고 한 번 더 읽는다. */
let again = false
async function load(): Promise<void> {
  if (loading) {
    again = true
    return
  }
  // 가려진 동안은 쉬되, 처음 한 번은 읽어 빈 화면으로 남지 않게 한다.
  if (document.hidden && board) return
  loading = true
  try {
    await follow()
    board = await orca.plugin.request('board.get', {}, { timeoutMs: 60_000 })
    draw()
    await loadChats()
    if (board.warning || Date.now() > noticeUntil) problem(board.warning)
  } catch (e) {
    if (!board) empty.textContent = t('잠시 뒤 저절로 다시 읽습니다.', 'It will try again by itself shortly.')
    problem(t('현황을 읽지 못했습니다: ', 'Could not read the board: ') + (e instanceof Error ? e.message : String(e)))
  } finally {
    loading = false
    if (again) {
      again = false
      void load()
    }
  }
}

const me = `columns-${Math.random()}`
let savedView: View = toView(null)
const viewNow = (): View => ({
  rev: savedView.rev, chosen, order: toOrder(order.value), mode: toChatMode(mode.value), layout, perRow: Number(perRow.value), masters: masterModes, showDone: doneBox.checked,
  guide: guideBox.checked, showModel: modelBox.checked, showUsage: usageBox.checked, usageAs: toUsageAs(usageAs.value), showTime: timeBox.checked, alerts: savedView.alerts, alertMaster: savedView.alertMaster, ...timeShape, fixed, onlyFixed: onlyBox.checked, agents: agentModes
})
function applyView(view: View): void {
  savedView = view
  chosen = view.chosen
  order.value = view.order
  mode.value = view.mode
  layout = view.layout
  perRow.value = String(view.perRow)
  masterModes = view.masters
  doneBox.checked = view.showDone
  guideBox.checked = view.guide
  modelBox.checked = view.showModel
  usageBox.checked = view.showUsage
  usageAs.value = view.usageAs
  timeBox.checked = view.showTime
  timeShape = { timeFormat: view.timeFormat, timeText: view.timeText }
  fixed = view.fixed
  onlyBox.checked = view.onlyFixed
  agentModes = view.agents
}
/** 이 화면이 보낸 것의 답을 기다리는 수와, 그동안 온 가장 새로운 설정 */
let sending = 0
let latest: View | null = null
/** 답을 기다리는 동안에는 막 누른 것이 되돌아가 보이지 않게 미뤘다가, 마지막 답까지 온 뒤 가장 새로운 것을 쓴다. */
function receive(view: View): void {
  if (view.rev > (latest?.rev ?? savedView.rev)) latest = view
  if (sending || !latest) return
  const isNew = Object.keys(changes({ ...viewNow(), rev: latest.rev }, latest)).length > 0
  applyView(latest)
  latest = null
  if (!isNew) return
  // 고른 작업 공간 표시도 새로 그린다.
  placeKey = ''
  draw()
  refreshChats()
  // 에이전트를 고정하면 자동 정리가 풀리므로 다시 읽는다.
  void load()
}
function save(): void {
  const view = viewNow()
  const patch = changes(savedView, view)
  savedView = view
  if (!Object.keys(patch).length) return
  sending++
  orca.plugin.request('view.set', { patch, by: me }).then((answer) => {
    sending--
    receive(answer)
  }, (e: Error) => {
    sending--
    if (latest) receive(latest)
    throw e
  }).catch((e: Error) => problem(t('설정을 저장하지 못했습니다: ', 'Could not save the setting: ') + e.message))
}
const changed = () => {
  save()
  draw()
  refreshChats()
}
powerButton.onclick = () => {
  orca.settings.set('enabled', !!board?.off).then(load, (e: Error) => problem(t('바꾸지 못했습니다: ', 'Could not change it: ') + e.message))
}
place.onchange = () => {
  chosen = place.value
  changed()
}
doneBox.onchange = changed
guideBox.onchange = changed
modelBox.onchange = changed
timeBox.onchange = changed
usageBox.onchange = changed
usageAs.onchange = changed
onlyBox.onchange = changed
// 새 내용이 올 때까지 보던 대화를 남겨 둔다.
mode.onchange = changed
perRow.onchange = changed
order.onchange = changed

async function begin(): Promise<void> {
  // 파일 내용은 쓰지 않지만, 받아야 오르카가 편집기가 준비된 것으로 본다.
  // 그때 오르카의 언어도 함께 들어온다. 늦어도 화면은 띄운다.
  await Promise.race([orca.document?.get().catch(() => undefined), new Promise((done) => setTimeout(done, 1_000))])
  setLang(orca.locale)
  label()
  // 격자 자동 칸 수는 화면 폭을 따른다.
  window.addEventListener('resize', () => {
    if (board && !board.off) setLayout(visible().open)
  })
  applyView(await orca.plugin.request('view.get').catch(() => toView(null)))
  // 사이드바에서 바꾼 설정을 바로 따라간다.
  orca.plugin.on('view.changed', ({ view, by }) => {
    if (by !== me) receive(view)
  })
  orca.plugin.on('board.changed', (next) => {
    if (board && next.at < board.at) return
    board = next
    draw()
    if (visible().open.some((p) => p.session && !chats[p.session])) refreshChats()
  })
  orca.settings.onDidChange(() => void load())
  document.addEventListener('visibilitychange', () => {
    tick()
    void load()
  })
  await load()
  setInterval(() => {
    if (!loading && (!board?.off || told !== orca.locale)) void load()
  }, POLL_MS)
}
void begin()
