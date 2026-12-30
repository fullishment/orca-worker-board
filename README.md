# Worker Board · 작업자 현황판

[한국어 설명](#작업자-현황판)

![Three workers side by side](media/cover.png)

An [Orca](https://orca.dev) plugin that shows your agents' workers side by side: what each one was told, what it is doing, how long it has been working, and how much of your plan is left. It covers workers started through Orca (Claude, Codex, Antigravity and others) and the subagents that Claude, Codex and Antigravity start by themselves.

- **Split view** in an Orca tab: columns, rows or a grid, with the most urgent, longest working or newest worker first.
- **Choose what you see** for each agent: default, hide when done, always hide, or pin. Press an agent's button at the top of the split view. The coordinator's own chat can be switched on there too; it appears below the workers.
- **Messages only, every step, or no chat at all** (small cards with who is working on what, and for how long), model versions, working time in a format you choose, and a mark on workers with no recent activity.
- **Usage left or used** for each agent Orca knows the plan limits of, and when it refills.
- **Desktop notifications** when a worker needs you or fails, and if you like, when all are done. Turn on “Coordinators too” to also hear when an agent you chat with finishes its turn, needs you or fails. They work while the board is closed.
- **Simple settings in the sidebar**: six folded sections that show the current choice in one line. Changes take effect when you press Apply. Load the defaults, or save your own settings and load them later.
- **Archive** finished workers by hand or after some hours. This only clears the view.
- **English or Korean**, following Orca's language.

With chats hidden, you see only who is working on what, and for how long:

![Small cards with each worker, its status and working time](media/hidden.png)

## Install

1. In an Orca terminal, run `orca plugin install fullishment/orca-worker-board`. It lists the permissions and prints the approval command.
2. Read the permissions, then run the printed command.
3. Open **Worker Board** in the right sidebar.

To update later, run `orca plugin update --all`. A version that needs a new permission asks for your approval again. Needs Orca 1.4.259 or later. Tested on Windows only so far. There is also an [illustrated guide in Korean (PDF)](https://github.com/fullishment/orca-worker-board/releases/latest/download/worker-board-guide-ko.pdf).

## What it reads

It reads chats and tasks through the local `orca` command, and the records Claude, Codex and Antigravity keep on this computer (chats of their subagents, and model names). Codex stores the instructions it gives a subagent encrypted, so those cannot be shown. To show usage left, it asks Orca for its account list and keeps only the limit percentages and refill times, in memory. It makes no network requests of its own. The only action that affects a worker is **Close chat**, which you press twice.

Permissions it asks for:

- **Run code as you**: to run the `orca` command (including closing a chat when you confirm it), read the records above, and write the small `.agentboard/` folder described below.
- `agent:read`: to refresh when an agent's status changes.
- `notifications:show`: to show those desktop notifications, with the title of the worker or chat and its workspace name. A chat without a title shows the start of its request instead.
- `storage:own`: to remember your view settings, pinned and archived workers, and recent workers' names, states, models and record locations. Whole chats are not stored.
- `settings:own`: to switch the board on or off and keep its settings.
- `workspace:write`: only to open the split view tab. That tab needs a file, so a small `.agentboard/` folder (ignored by Git) is added to your workspace.

When the board is off, it reads nothing about your workers. Opening the split view still asks Orca for the list of workspaces, to choose where to open it.

Logo images come from [lobe-icons](https://github.com/lobehub/lobe-icons). Agent logos are trademarks of their owners. This plugin is not affiliated with them.

## Feedback

[Report a problem or share an idea](https://github.com/fullishment/orca-worker-board/issues/new/choose), in English or Korean. That page is public, so please leave out private chats. See [what changed](CHANGELOG.md) in each version.

## License

[MIT](LICENSE). Logo image license: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

# 작업자 현황판

작업자들의 대화와 일한 시간, 요금제 사용량을 오르카 가운데 탭에 나란히 보여 주는 플러그인(「나눠보기」). 처음에는 급한 순서로 놓이며, 오른쪽 사이드바에서 설정한다. 사이드바에서도 작업자 목록을 보려면 「화면 모양」에서 「사이드바에도 작업자 목록 보기」를 켠다. 실제 작업자에게 영향을 주는 동작은 「대화 닫기」 하나뿐이다.

- 진행 중인 작업자가 얼마나 일했는지 초 단위로 보여 준다. 끄거나 모양을 바꿀 수 있다.
- 에이전트마다 요금제 한도가 몇 % 남았는지(또는 썼는지), 언제 다시 채워지는지 보여 준다.
- 작업자가 확인을 기다리거나 실패하면 컴퓨터 알림으로 알려 준다. 모두 끝났을 때와, 직접 대화하는 마스터가 답을 마쳤을 때도 알리게 할 수 있다.
- 작업자 순서를 급한 순서, 오래 일한 순서, 최근 시작한 순서 가운데 고른다.
- 「대화만」, 「상세 진행」, 「대화 숨기기」 가운데 고른다. 숨기면 누가 무슨 일을 얼마나 하는지만 작은 칸으로 나온다.
- 사이드바의 설정은 여섯 묶음으로 접혀 있고, 접힌 채로도 지금 값이 보인다. 바꾼 뒤 「적용」을 눌러야 쓰인다.

## 설정 한눈에 보기

| 묶음 | 고를 수 있는 것 |
| --- | --- |
| 화면 모양 | 대화 내용, 칸 배치, 작업자 순서, 사이드바에도 작업자 목록 보기 |
| 에이전트별 보기 | 에이전트마다 기본·끝나면 숨기기·항상 숨기기·고정, 마스터 대화 |
| 함께 보여 줄 정보 | 일한 시간과 그 모양, 사용량, 모델 버전, 영어 안내문 |
| 컴퓨터 알림 | 끄기, 확인 필요·실패, 모두 끝났을 때까지. 마스터도 알리기. 「알림 시험」으로 확인 |
| 끝난 작업자 · 소식 없음 | 자동 정리, 끝난 작업자도 펼치기, 소식 없음으로 볼 시간 |
| 설정 저장과 불러오기 | 기본 설정 불러오기, 지금 설정 저장하고 다시 불러오기 |

그림이 있는 자세한 설명은 [설명서(PDF)](https://github.com/fullishment/orca-worker-board/releases/latest/download/worker-board-guide-ko.pdf)에 있다. 늘 최신 버전의 설명서가 받아진다.

## 설치

1. 오르카 터미널에서 `orca plugin install fullishment/orca-worker-board` 를 실행한다. 권한 목록과 승인 명령이 나온다.
2. 권한을 읽어 보고 괜찮으면 화면에 나온 `--approve …` 명령을 그대로 실행한다.
3. 오른쪽 사이드바의 「작업자 현황판」을 연다.

나중에 새 버전을 받으려면 `orca plugin update --all` 을 실행한다. 새 권한이 필요한 버전이면 다시 승인을 묻는다. 알림이 보이지 않으면 윈도우 설정의 알림에서 오르카가 켜져 있는지, 방해 금지가 켜져 있지 않은지 확인한다.

오르카 1.4.259 이상이 필요하다. 이 플러그인은 내 컴퓨터의 작업자 대화를 읽어 화면에만 보여 주며 밖으로 보내지 않는다. 지금까지 윈도우에서만 확인했다.

## 의견 보내기

문제나 바라는 점은 [여기](https://github.com/fullishment/orca-worker-board/issues/new/choose)에 한국어로 편하게 적으면 된다. 모두에게 보이는 곳이니 비공개 대화는 넣지 않는다. 버전마다 바뀐 점은 [CHANGELOG.md](CHANGELOG.md)에 있다.

## 언어

화면의 말은 오르카의 언어를 따른다. 한국어면 한국어, 나머지는 영어다. 문구는 `t('한국어', 'English')` 로 나란히 적는다(`src/i18n.ts`). 워커는 오르카의 언어를 알 수 없어 화면이 `lang.set` 으로 알려 주고, 저장소의 `locale` 에 남긴다. 플러그인 이름, 명령, 설정 화면의 글(`orca-plugin.json`)은 언어별로 나눌 수 없어 영어와 한국어를 함께 적었다.

## 구조

- `src/worker.ts`: 오르카 CLI 읽기 명령(`worktree ps`, `orchestration worker-list`, `task-list`)으로 자료를 모은다.
- `src/board.ts`: 자료를 화면용으로 바꾸고 정렬한다.
- `src/models.ts`: Claude 기록 파일과 안티그래비티 로그에서 모델 이름 읽기.
- `src/inner.ts`, `src/records.ts`: Claude, 코덱스, 안티그래비티가 안에서 부른 작업자의 기록 찾기와 읽기.
- `src/panel.tsx`: 화면. 보이는 동안 5초마다, 에이전트 상태가 바뀔 때는 바로 갱신한다.

내부 서브 작업자의 이름과 상태는 최근 200건까지 플러그인 저장소에 남긴다.

```sh
orca plugin test .
orca plugin check .
orca plugin dev load .
```

## 나눠보기

`작업자.agentboard` 파일을 열면 가운데 탭에 작업자별 칸이 나온다(`src/columns.ts`). 파일은 탭을 여는 용도일 뿐 내용은 쓰지 않는다. 대화는 `orca agent read` 로 읽으며, 펼친 칸 가운데 바뀐 대화만 다시 읽는다. Claude 내부 작업자는 Claude 설정 폴더의 대화 파일(`projects/*/*/subagents/agent-*.jsonl`)을 읽으며(`src/inner.ts`), 끝난 작업자는 최근 하루 20명까지 보여준다. 코덱스는 `~/.codex/sessions/<날짜>/rollout-*-<번호>.jsonl`, 안티그래비티는 `brain/<번호>/.system_generated/logs/transcript_full.jsonl`(오르카의 `agy-sessions` 또는 `~/.gemini/antigravity-cli`)을 읽는다(`src/records.ts`). 이 둘은 플러그인이 켜져 있는 동안 본 작업자만 끝난 뒤에도 하루 동안 보여 준다. 코덱스는 부모 대화를 파일 앞에 베껴 두므로 `subagent_history_start_ordinal` 부터 읽으며, 지시문은 암호화돼 있어 읽을 수 없다. 코덱스 파일은 윈도우에서 바뀐 시각이 늦게 고쳐져 크기와 기록 속 시각으로 새 소식을 안다.

「나눠보기 열기」는 (화면 말이 한국어일 때) `agent-board/작업자.agentboard` 가 있는 작업 공간을 먼저 찾고, 없으면 지금 보고 있는 작업 공간에 `.agentboard/` 폴더를 만들어 연다. 이 폴더는 안의 `.gitignore` 때문에 저장소 변경으로 잡히지 않는다.

## 볼 내용

「영어 안내문 보기」를 끄면(기본) 오르카가 지시에 자동으로 붙이는 안내문과 편지 머리말을 빼고 실제 지시만 보여 준다(`withoutGuide`).

「대화만」은 지시와 작업자가 쓴 글만, 「상세 진행」은 도구 사용까지 보여준다. 「대화 숨기기」는 이름과 일, 상태, 일한 시간만 작은 칸으로 보여주고 대화 내용은 가져오지 않는다. 다만 「모델 버전 보기」가 켜져 있으면 모델을 알아내려고 기록의 끝부분을 읽는다. 도구를 누르면 실행한 내용과 결과가 펼쳐진다. 결과는 안에서 부른 작업자만 읽을 수 있다(`orca agent read` 는 도구 이름만 준다).

## 마스터 보기

마스터와 작업자가 같은 에이전트면 버튼 하나로 묶고 「마스터」 표시를 단다. 그 버튼 안의 「마스터 대화도 보기」(`masters`, 에이전트마다 기억, 기본 꺼짐)로 마스터 대화를 켜고 끄며, 켜면 작업자 아래에 나온다. 마스터 대화도 그 에이전트에 고른 보기를 똑같이 따른다. 「항상 숨기기」면 함께 숨고, 「끝나면 숨기기」면 끝났을 때 숨는다. 마스터를 다른 에이전트로 바꾸면 표시도 그 버튼으로 옮겨 간다. 숨겨도 상태와 모델은 위쪽에 한마디로 나온다.

## 모델 버전

이름 아래에 대화에 쓰는 모델(예: Opus 5.6)을 보여 준다. 「모델 버전 보기」(`showModel`, 기본 켜짐)로 끄며, 끄면 읽지도 않는다. Claude 는 기록 파일의 마지막 답에 적힌 모델을 읽고(`src/models.ts`), 오르카 대화와 기록 파일은 최근에 한 말이 그대로 들어 있는지로 짝을 맞춘다. 나머지는 `worker-show` 의 `settings` 를 쓴다. 안티그래비티는 로그(`~/.gemini/antigravity-cli/log`)에 고른 모델만 있고 대화 번호가 없어, 대화가 움직인 때의 로그가 모두 같은 모델일 때만 보여 준다. 모르면 비워 둔다. 결과는 저장소의 `models` 에 있다.

## 사용량

`orca account list` 의 `rateLimits` 에서 한도마다 남은 비율과 다시 채워지는 때만 꺼낸다(`src/usage.ts`). 오르카가 읽어 둔 값을 1분에 한 번 물으며, 이메일 같은 계정 정보는 화면에 보내지도 저장하지도 않는다. 토큰 개수는 에이전트가 알려 주지 않아 비율만 있다. 남은 양과 쓴 양 가운데 고르며(`usageAs`), 「사용량 보기」(`showUsage`, 기본 켜짐)로 끄면 묻지 않는다.

## 컴퓨터 알림

`alerts` 는 끄기(`none`), 확인 필요·실패(`trouble`, 기본), 모두 끝남까지(`all`)다(`src/alerts.ts`). 현황을 새로 읽을 때마다 지난번(저장소의 `alerted`)과 견주어 새로 생긴 일만 한 번 알리고, 한꺼번에 여럿이면 하나로 묶는다. 처음 켰을 때의 상태와 10분 넘게 지난 일은 알리지 않는다. 화면이 닫혀 있어도 `agent.status.changed` 로 읽는다. 「소식 없음」은 아무 일도 일어나지 않는 것이라 알리지 않는다. 숨긴 에이전트의 작업자도 알린다.

「마스터도 알리기」(`alertMaster`, 기본 꺼짐)를 켜면 마스터가 답을 마쳤거나, 확인을 기다리거나, 실패했을 때도 알린다. 마스터의 지난 상태와 요청 글의 짧은 표시(글 자체는 아님)를 `alerted` 에 적어 두고 견준다. 사용자가 직접 멈춘 것은 알리지 않고, 안에서 부른 작업자를 기다리는 동안에는 답을 마친 것으로 보지 않는다. 오르카의 기본 알림과 겹치면 오르카 설정의 알림에서 작업 완료와 확인 필요를 끈다. 지금 보고 있는 대화인지는 알 수 없어, 보고 있을 때도 뜬다.

## 일한 시간

진행 중인 작업자의 상태 옆에 일한 시간을 1초마다 고쳐 보여 준다(`src/clock.ts`). 「일한 시간 보기」(`showTime`, 기본 켜짐)로 끄고, 사이드바의 「시간 모양」(`timeFormat`)에서 모양을 고르거나 `{시}` `{분}` `{초}`, `{hh}` `{mm}` `{ss}` 로 직접 적는다(`timeText`). 이미 아는 시작 시각으로 셈만 하므로 더 읽는 것은 없다.

## 설정 적용과 저장

사이드바에서 고친 설정은 초안으로만 있다가 「적용」을 누르면 쓰이고, 「취소」를 누르면 버린다(`src/prefs.ts`). 초안은 고친 것만 담으므로 그 사이 나눠보기에서 바꾼 다른 설정은 덮지 않는다. 나눠보기 위쪽의 단추와 「현황판 켜기」는 누르는 즉시 바뀐다. 「기본 설정」과 「저장한 설정」은 초안으로 불러오기만 하므로 그 뒤에 「적용」을 눌러야 한다. 「지금 설정 저장」은 적용된 설정을 저장소의 `prefs` 에 하나 남긴다. 고른 작업 공간, 고정한 작업자, 정리함, 켜기/끄기는 담지 않는다.

## 순서

`order` 는 급한 순서(기본), 오래 일한 순서, 최근 시작한 순서다(`src/order.ts`). 시간 순서여도 확인 필요와 실패는 맨 앞에 두고, 그 뒤로 진행 중, 대기, 끝난 작업자 차례다. 직접 고정한 작업자는 늘 맨 앞이다. 「자동」이 작업 공간을 고르는 기준은 순서와 상관없이 늘 급한 순서다.

## 칸 배치

작업자 칸을 나란히(`side`, 기본), 위아래(`down`), 격자(`grid`)로 놓는다. 격자는 한 줄에 놓을 칸 수를 2·3·4 로 정하거나 자동으로 둔다. 자동은 가로세로 칸 수를 비슷하게 맞추되 화면 폭에 들어가는 만큼만 놓는다(`gridColumns`). 칸이 많으면 화면을 내려서 본다.

## 고정

칸의 「고정」을 누르면 그 작업자는 끝나도, 다른 작업 공간을 골라도 맨 앞에 남는다. 「고정한 작업자만」을 켜면 나머지는 아래로 접는다. 고정 목록은 플러그인 저장소의 `columns.fixed` 에 있고, 하루가 지난 내부 작업자도 고정돼 있으면 계속 읽는다.

## 정리

- 「정리함으로」, 「모두 정리」, 자동 정리(설정 `autoTidyHours`, 기본 3시간)는 화면에서만 치운다. 고정한 작업자와 끝나지 않은 작업자는 치우지 않고, 정리한 작업자가 다시 일하면 저절로 돌아온다. 목록은 저장소의 `tidy` 에 있다.
- 「대화 닫기」는 두 번 눌러야 하며 `orca orchestration worker-release` 를 부른다. 보고까지 끝난 오르카 작업자만 닫고 기록은 남는다. 자동으로는 절대 부르지 않는다.

## 켜기와 끄기

설정 `enabled` 하나로 정한다. 사이드바의 「현황판 켜기」, 나눠보기 오른쪽 위 단추, 오르카 설정, 명령 「Worker Board: Turn on or off · 켜기/끄기」가 모두 이 값을 바꾼다. 꺼져 있으면 작업자 정보를 읽지 않는다. 「나눠보기 열기」는 꺼져 있어도 어디에 열지 고르려고 작업 공간 목록을 묻고, 필요하면 `.agentboard/` 폴더를 만든 뒤 `workspace:write` 권한으로 탭을 연다.

## 소식 없음

일하는 중인데 설정 `quietMinutes`(기본 10분) 동안 새 기록이 없으면 「n분째 소식 없음」으로 표시하고 앞으로 올린다. 오래 걸리는 명령을 돌리는 중일 수도 있으므로 멈췄다는 뜻은 아니다.

## 로고

`assets/*.png` 는 에이전트 로고(각 회사의 상표)이며 lobe-icons 의 그림을 흰 타일에 얹어 만들었다. 새 에이전트는 파일을 넣고 `src/words.ts` 의 `LOGOS` 에 이름을 더한다. 로고가 없으면 나눠보기는 첫 글자를 보여 주고 사이드바는 비워 둔다. 오르카의 `Image` 는 SVG 를 받지 않는다.

## 닫힌 작업자

일을 마치고 오르카에서 대화가 닫힌 작업자(코덱스·안티그래비티 등)는 `worker-list` 기록으로 찾아 하루 동안, 작업 공간마다 20명까지 보여 준다. 고정한 작업자는 더 오래 남는다. 대화는 `agent read` 로 읽는다. 일하는 작업자가 없으면 최근에 끝난 셋을 펼쳐 둔다.

## 에이전트별 보기

위쪽 로고 버튼(사이드바는 에이전트별 고르기 상자)에서 Claude·Codex·Antigravity 등 에이전트마다 작업자를 어떻게 보여 줄지 고른다. 저장소의 `columns.agents` 에 있다.

- 기본: 일하는 동안 펼치고 끝나면 아래에 접어 둔다.
- 끝나면 숨기기(`done`): 끝난 작업자는 접어 둔 곳과 정리함에도 나오지 않는다. 실패·확인 필요는 보인다.
- 항상 숨기기(`off`): 일하는 중에도 보이지 않는다. 확인 필요·실패·소식 없음이 생기면 버튼에 점을 붙인다.
- 고정(`pin`): 끝나도 펼쳐 두고 자동으로 정리하지 않는다. 칸에서 직접 정리할 수는 있고 「모두 정리」에서는 빠진다. 순서는 고른 작업자 순서를 따르고, 「고정한 작업자만」에도 들어간다.

마스터가 아니면 누가 어떻게 불렀든 모두 같은 작업자로 다룬다. 작업자가 안에서 부른 작업자는 부른 에이전트의 묶음에 들어가 함께 켜고 꺼진다(`innerAgent`). 코덱스가 안에서 부른 작업자는 Codex 버튼을 따른다.

칸에서 하나씩 고정한 작업자는 에이전트를 숨겨도 남는다. 버튼의 「진행」은 지금 일하는 작업자, 「전체」는 끝난 작업자까지 더한 수다(정리함 제외).

## 사이드바

사이드바는 설정이 중심이다. 설정은 화면 모양, 에이전트별 보기, 함께 보여 줄 정보, 컴퓨터 알림, 끝난 작업자·소식 없음, 설정 저장과 불러오기로 묶어 접어 두며, 접힌 채로도 지금 값이 한 줄로 보인다. 보기 설정(대화 내용·칸 배치·작업자 순서·에이전트·마스터·끝난 작업자·영어 안내문·모델 버전·사용량·일한 시간)은 나눠보기와 같은 값을 쓰며(`src/view.ts`, 저장소의 `columns`), 나눠보기에서 바꾸거나 사이드바에서 「적용」을 누르면 `view.changed` 로 다른 쪽도 바뀐다. 작업자 목록과 시킨 일은 설정 `showWork`(기본 꺼짐)를 켰을 때만 아래에 나온다.
