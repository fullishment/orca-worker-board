# Changelog · 바뀐 점

## 0.17.0

- Desktop notifications when a worker needs you or fails, even when the board is not open. You can also be told when all workers are done, or turn them off. This needs one new permission, `notifications:show`.
- Sidebar settings are now grouped into six short sections, each showing its current choice in one line.
- The lower Apply button appears only when there are changes, and the saved settings explain what they do.
- 작업자가 확인을 기다리거나 실패하면 현황판을 보고 있지 않아도 컴퓨터 알림으로 알려 줍니다. 모두 끝났을 때도 알리게 하거나 끌 수 있습니다. 새 권한 `notifications:show` 가 필요합니다.
- 사이드바 설정을 여섯 묶음으로 접어 정리했습니다. 접힌 채로도 지금 값이 한 줄로 보입니다.
- 아래쪽 「적용」 버튼은 바꾼 설정이 있을 때만 나오고, 저장한 설정에 안내 문구가 붙었습니다.

## 0.16.2

- Working workers show how long they have been working, counted every second next to their status.
- You can hide that time, pick a format, or write your own, such as `{hh}:{mm}:{ss}`.
- Sidebar settings now take effect when you press Apply. You can load the defaults or settings you saved.
- New “Hide chats” choice: small cards that show only who is working on what, and for how long.
- See how much of each agent's plan limit is left or used, and when it refills.
- Choose the worker order: most urgent, longest working or newest first.
- A working worker is flagged after 10 quiet minutes instead of 5, unless you chose another time.
- 진행 중인 작업자의 일한 시간을 상태 옆에 초 단위로 보여 줍니다.
- 그 시간을 숨기거나, 모양을 고르거나, `{분}분 {초}초`처럼 직접 적을 수 있습니다.
- 사이드바의 설정은 「적용」을 눌러야 바뀝니다. 기본 설정이나 저장해 둔 설정을 불러올 수 있습니다.
- 「대화 숨기기」를 고르면 누가 무슨 일을 얼마나 하는지만 작은 칸으로 보여 줍니다.
- 에이전트마다 요금제 한도가 얼마나 남았는지(또는 썼는지), 언제 다시 채워지는지 보여 줍니다.
- 작업자 순서를 급한 순서, 오래 일한 순서, 최근 시작한 순서 가운데 고릅니다.
- 「소식 없음」 기본값을 5분에서 10분으로 늘렸습니다. 직접 고른 시간은 그대로입니다.

## 0.16.1

- First public release: split view, sidebar settings, model versions and archive, in English and Korean.
- 첫 공개 버전입니다. 나눠보기, 사이드바 설정, 모델 버전 보기, 정리함이 있으며 한국어와 영어로 나옵니다.
