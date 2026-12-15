# Discord Bot

관리자 명령과 정기 알림을 제공하는 디스코드 봇입니다. 일반 사용자용 명령어와 일반 DM 자연어 기능은 제거했고, 현재 운영 범위는 스케줄러와 관리자 기능으로 제한합니다.

## 현재 컨셉

봇의 중심은 **관리자 DM의 Claude**입니다. 나머지 기능은 둘 중 하나입니다.

| 구분 | 설명 | 예 | 추가하는 곳 |
| --- | --- | --- | --- |
| Claude 도구 | Claude가 답변하면서 직접 호출해 데이터를 조회합니다. | Gmail 검색·읽기 | `src/core/ai/admin-ai-tools.ts`에 toolset 등록 |
| 스케줄 | 정해진 시각에 스스로 실행하고 결과를 관리자 DM으로 보냅니다. | 아침 브리핑, 깃 트렌드, 날씨, 채용공고, X·GitHub Actions·Gmail 감시 | `src/core/scheduler/schedule-definitions.ts`와 `private-scheduler.ts` |

새 기능은 우선 Claude 도구로 노출하는 것을 기본으로 하고, 시간에 맞춰 알려야 하는 것만 스케줄로 둡니다. `/관리자 ...` 명령은 운영 점검과 수동 실행용으로 유지합니다.

- 서버 채널과 일반 사용자 DM의 일반 기능 요청은 처리하지 않습니다.
- 스케줄러는 봇 프로세스 안에서 아침 브리핑, 깃 트렌드, 내일 날씨, 신규 채용공고, VSCoke GitHub Actions 실패와 활성화된 X·Gmail 감시 알림을 관리자 DM으로 발송합니다.
- 관리자 기능은 DM과 `ADMIN_ID` 조건을 확인한 뒤 실행합니다.
- 관리자 DM의 prefix 없는 메시지는 운영 기본값에서 Claude API로 처리합니다. 최근 대화와 봇이 보낸 알림을 최대 40개, 40,000자까지 함께 전달하며 재시작해도 유지합니다.
- `discord.js` 봇이 유일한 Discord gateway이고, Claude는 봇 프로세스 내부 provider로만 호출합니다.
- AI 에이전트에는 Discord 메시지 전송, 삭제, 채널 관리 도구를 제공하지 않습니다.
- 봇이 서버에서 준비되면 `ADMIN_ID` 사용자에게 준비 완료 DM을 보냅니다.

Claude API 연동 기준은 [Claude provider 문서](documents/claude-api-provider.md)에 둡니다.

## 남아 있는 기능

### 스케줄러

- 아침 브리핑: 매일 06:00 KST에 `ADMIN_ID` 관리자 DM으로 오늘 날씨를 보내고, 서버 디스크 사용률이 85% 이상이거나 여유 메모리가 10% 이하이거나 상태 확인에 실패했을 때 서버 상태를 함께 보냅니다. OCI에서는 Node.js의 `os.freemem()`과 `os.totalmem()`으로 여유 메모리 비율을 계산합니다.
- 깃 트렌드: 매일 10:00 KST에 GitHub 트렌딩 Top 10을 기여 가능 여부와 한국어 한 줄 설명으로 보냅니다. 아래 [깃 트렌드](#깃-트렌드)를 참고하세요.
- 내일 날씨: 매일 22:30 KST에 `ADMIN_ID` 운영자에게 내일 날씨를 보냅니다.
- 채용공고: 매일 07:00, 13:00, 19:00 KST에 공식 채용 사이트를 확인하고 새 공고만 `ADMIN_ID` 관리자 DM으로 보냅니다.
- GitHub Actions 감시: 10분마다 VSCoke 저장소의 운영 smoke·API 배포 워크플로를 확인하고 새 실패를 `ADMIN_ID` 관리자 DM으로 바로 보냅니다. 아래 [GitHub Actions 실패 감시](#github-actions-실패-감시)를 참고하세요.
- Gmail 채용 메일: `GMAIL_MONITOR_ENABLED=true`일 때 매시 정각에 새 메일을 확인하고, 봇이 채용 관련 메일만 골라 `ADMIN_ID` 관리자 DM으로 보냅니다. 아래 [Gmail 채용 메일 알림](#gmail-채용-메일-알림)을 참고하세요.
- 링크드인 정리: Gmail 알림이 켜져 있으면 매일 19:00 KST에 링크드인 메일을 답장할 것, 볼 만한 공고, 읽을 만한 글로 정리해 보냅니다. 아래 [링크드인 하루 정리](#링크드인-하루-정리)를 참고하세요.

#### 알림 큐와 야간 홀드

모든 알림은 **알림 큐에 쌓이고, 발송기가 큐를 비우며 DM을 보냅니다.** 스케줄 작업과 감시 기능은 알림을 큐에 넣는 데까지만 책임집니다.

```
스케줄 작업·감시 ──▶ 알림 큐(notification-queue.json) ──▶ 발송기 ──▶ 관리자 DM
                                                    └ 23:00~06:00 KST에는 큐를 홀드
```

- **야간 홀드:** 발송기는 KST 23:00~06:00에 큐를 비우지 않습니다. 06:00이 되면 쌓인 알림을 오래된 순으로 `🌙 야간(23:00~06:00)에 쌓인 알림 N건` 아래에 생성 시각과 함께 묶어 보냅니다. 같은 시각의 아침 브리핑과 길이가 맞으면 한 DM으로 합칩니다. 06:00에 봇이 꺼져 있었으면 켜진 뒤 1분 안에 보냅니다. 시간대는 `NOTIFICATION_QUIET_HOURS`(KST `시작-끝`, 기본 `23-6`, `off`로 끔)로 바꿉니다.
- **발송 주기:** 스케줄러는 1분마다 그 분의 작업을 모두 실행해 큐에 넣은 뒤 발송기를 한 번 돌립니다. 같은 분에 생긴 알림은 스케줄 순서대로 한 DM에 최대한 합칩니다(2,000자, 임베드 10개까지).
- **재시도:** DM 전송이 실패하면 알림은 큐에 남고 1분, 2분, 4분… 최대 30분 간격으로 다시 보냅니다. 소스(Gmail, 채용공고 등)는 다시 실행하지 않습니다. 5분 넘게 기다린 알림에는 생성 시각(`🕐 HH:MM`)이 붙습니다.
- **완료 기준:** 소스는 알림이 큐 파일에 저장된 순간 처리 완료로 넘어갑니다(Gmail 확인 위치, 채용공고·Actions 이력 등). 큐에 저장하지 못하면 전송 실패로 보고 소스가 다음 주기에 다시 시도합니다. 실행 원장의 "DM 전송"은 "큐 등록"을 뜻하고, 실제 발송 여부는 `/관리자 스케줄상태`의 `알림 큐` 항목에서 봅니다.
- **한도:** 큐는 최대 300건, 3일까지 보관하고 넘치면 오래된 것부터 버리며 버린 건수를 상태에 남깁니다.
- **즉시 발송:** 관리자가 직접 요청한 결과(`/관리자 메일확인`, `/관리자 링크드인`, `/관리자 깃트렌드`)는 큐에 넣되 야간에도 바로 보냅니다. 관리자 DM 답변과 배포 후 준비 완료 알림은 큐를 거치지 않습니다.
- **X 감시:** 번역, 분할 발송 위치, 발송 메시지 ID 기록을 위해 자체 대기열을 유지하며, 큐를 거치지 않고 발송기가 같은 DM에 함께 실어 보냅니다. 시간 기준은 같습니다(23:00~06:00 수집만, 06:00부터 발송). 큐로 옮기는 작업은 다음 단계입니다.
- 알림은 실제로 DM이 나간 뒤에 봇의 대화 기억에 들어갑니다.

날씨 지역은 `WEATHER_ADMIN_REGION`을 우선 사용하고, 값이 없으면 운영자의 기존 `user-preferences.json` 지역 설정, 그마저 없으면 `서울`을 사용합니다. 채용공고 감시는 처음 성공한 수집 결과를 기준선으로 저장하므로 배포 직후 기존 공고가 한꺼번에 발송되지 않습니다. 이후 처음 확인한 공고 ID만 알림을 보내며, 일부 회사 조회가 실패해도 다른 회사 수집은 계속합니다. 스케줄 실행 결과는 `schedule-run-history.json`에 성공, 일부 성공, 실패 상태와 최근 시각, 다음 실행 시각을 기록합니다. 같은 시각에 실행되는 작업은 내용을 모두 준비한 뒤 같은 수신자의 DM으로 합칩니다. 06:00에는 오늘 날씨와 티보 야간 업데이트를, 07:00·13:00·19:00에는 새 채용공고와 티보 업데이트를 함께 보냅니다. 내용이 길면 기존 본문 분할 단위를 유지하며 첫 메시지 이후에는 알림음을 억제합니다. 실제 발송은 해당 작업들의 수집·번역 완료 후이며, 실패하거나 보낼 내용이 없는 작업은 다른 알림을 막지 않습니다.

채용공고는 공고 제목을 기준으로 **프론트엔드, 풀스택, AX 엔지니어, Product Engineer** 직군만 감시합니다. 백엔드만 명시된 공고와 다른 직군은 알림 및 채용공고 이력 비교 대상에서 제외하며, 기존 이력은 배포 후 회사별 첫 정상 수집에서 현재 필터에 맞게 정리합니다.

#### GitHub Actions 실패 감시

공개 저장소 `icecokel/VSCoke`의 워크플로 실행 결과를 GitHub REST API(`GET /repos/{repo}/actions/workflows/{workflow}/runs?status=completed&per_page=20`)로 매시 00·10·20·30·40·50분에 확인합니다. 기본 감시 대상은 `production-chat-smoke.yml`(Production Chat Smoke)과 `deploy-api.yml`(Deploy API to OCI (native))입니다. 공개 저장소라 토큰 없이 동작하며 워크플로 2개 기준 시간당 12회로, 토큰 없는 한도(IP당 시간당 60회)의 1/5만 사용합니다.

- 알림 대상 결과는 `failure`, `timed_out`, `startup_failure`입니다. `startup_failure`는 워크플로 파일 오류 등으로 시작조차 못 한 경우라 함께 알립니다. `cancelled`·`skipped`·`neutral`은 사람이 취소했거나 의도적으로 건너뛴 경우라 알리지 않습니다.
- DM에는 워크플로 이름, 결과, 브랜치, 짧은 SHA, 트리거(`schedule`·`workflow_dispatch`·`push` 등), 재실행 회차(2회차 이상), 완료 시각(KST), 실행 링크가 들어갑니다.
- 실패 알림을 보낸 워크플로가 다음에 성공하면 복구 DM을 한 번 보냅니다. 알림을 보내지 않은 실패(기준선 이전) 뒤의 성공에는 복구 DM을 보내지 않습니다.
- 실패 알림도 [알림 큐](#알림-큐와-야간-홀드)에 쌓였다가, 23:00~06:00에 생긴 것은 06:00에 보냅니다. 같은 시각에 다른 스케줄 알림이 있으면 기존 규칙대로 한 DM으로 합칩니다.
- 실행 키(`run.id:run_attempt`)를 `github-actions-monitor-history.json`에 저장하므로 재시작해도 같은 실행을 다시 보내지 않습니다. 실패한 실행을 재실행해 다시 실패하면 새 회차로 한 번 더 알립니다. 알림 대상 실행은 DM 전송에 성공한 뒤에만 기록하므로 전송 실패 시 다음 주기에 다시 보냅니다.
- 이력이 없는 첫 확인은 기준선입니다. 해당 워크플로의 **가장 최근 완료 실행이 알림 대상 결과이고 24시간 안에 끝났을 때만 그 한 건을** 알리고, 나머지 최근 20건은 조용히 기록합니다. 뒤에 성공한 실행이 있는 실패는 이미 해결된 것이라 실패·복구 DM을 모두 보내지 않습니다. 배포 직전에 깨져 아직 고쳐지지 않은 상태는 놓치지 않고, 해결된 과거 실패로 소음을 만들지 않기 위해서입니다. 감시 대상에 새 워크플로를 추가해도 같은 규칙이 워크플로별로 적용됩니다.
- 네트워크·HTTP 오류는 DM 없이 로그와 `schedule-run-history.json`에만 남기고 다음 주기에 다시 시도합니다. 한 워크플로가 실패해도 나머지는 계속 확인합니다. 403/429 속도 제한 응답은 `retry-after` 또는 `x-ratelimit-reset` 시각까지 요청을 멈추고, 정상 응답에서 `x-ratelimit-remaining`이 0이면 다음 요청을 reset 이후로 미룹니다. 대기 시각은 이력 파일에 저장해 재시작 후에도 지킵니다.
- 결과는 `/관리자 스케줄상태`의 `GitHub Actions 감시` 항목에서 확인합니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `GITHUB_ACTIONS_MONITOR_ENABLED` | 활성 | `false`·`0`·`off`·`no`이면 등록하지 않습니다. 비밀값이 필요 없어 기본 활성입니다. 같은 `ADMIN_ID`로 로컬 봇을 띄울 때는 중복 알림을 막기 위해 `false`로 둡니다. |
| `GITHUB_ACTIONS_MONITOR_REPO` | `icecokel/VSCoke` | `owner/repo` 형식입니다. |
| `GITHUB_ACTIONS_MONITOR_WORKFLOWS` | `production-chat-smoke.yml,deploy-api.yml` | 쉼표나 공백으로 구분한 워크플로 파일명 또는 ID입니다. 토큰이 없으면 최대 5개입니다. |
| `GITHUB_TOKEN` | 없음 | 선택. 있으면 `Authorization: Bearer`로 보내 한도를 높입니다. 공개 저장소의 Actions 읽기 권한만 있으면 되며 로그·DM·이력에 남기지 않습니다. |

알림 확인은 VSCoke 저장소의 Actions에서 **Production Chat Smoke**를 `force_failure=true`로 수동 실행하면 됩니다. smoke를 돌리지 않고 즉시 실패하므로, 10분 안에 `workflow_dispatch` 트리거의 실패 DM이 와야 합니다. 이어서 같은 워크플로를 기본값으로 실행해 성공하면 복구 DM이 옵니다.

```bash
gh workflow run production-chat-smoke.yml -R icecokel/VSCoke -f force_failure=true
```

#### 깃 트렌드

매일 10:00 KST에 [GitHub 트렌딩](https://github.com/trending?since=daily)(오늘 기준) 상위 10개 저장소를 관리자 DM으로 보냅니다. `/관리자 깃트렌드`로 즉시 받을 수 있습니다.

```
🔥 GitHub 트렌딩 Top 10 · 11. 16. (월)

1. <https://github.com/owner/repo> (✅ 기여 가능 · 입문 이슈 3개)
 - 한국어 한 줄 설명

2. ...
```

- GitHub에는 트렌딩 공식 API가 없어 트렌딩 페이지 HTML을 읽습니다. 페이지 구조가 바뀌어 저장소를 하나도 찾지 못하면 실패로 기록하고 DM을 보내지 않습니다.
- 기여 가능 여부는 저장소마다 GitHub API를 2번(저장소 정보, 최근 열린 이슈 50건) 호출해 판단합니다.

  | 표시 | 기준 |
  | --- | --- |
  | ✅ 기여 가능 · 입문 이슈 N개 | 열린 이슈에 `good first issue`, `help wanted`, `beginner`, `easy` 같은 라벨이 있음 |
  | ✅ 기여 가능 · 열린 이슈 N개 | 입문 라벨은 없지만 열린 이슈(PR 제외)가 있음 |
  | 🟡 기여 어려움 | 열린 이슈가 없거나 이슈 기능이 꺼져 있음 |
  | ⛔ 기여 불가 | 보관(archived)된 저장소 |
  | ❔ 확인 실패 | API 오류나 속도 제한 |

- 이슈 수는 최근 50건까지만 세므로 50 이상은 `50개+`로 표시합니다.
- 한 줄 설명은 저장소 설명을 Claude가 한 번의 요청으로 한국어로 요약합니다. 요약에 실패하면 원문 설명을 그대로 보내고 `일부 성공`으로 기록합니다.
- 토큰 없이도 동작하지만 하루 20회 호출이 IP당 시간당 60회 한도를 GitHub Actions 감시와 나눠 씁니다. `GITHUB_TOKEN`이 있으면 함께 사용하며, 속도 제한으로 확인에 실패하면 실행 메모에 토큰 설정을 권장합니다.
- 끄려면 `GITHUB_TRENDING_ENABLED=false`를 둡니다. 공개 데이터만 쓰므로 기본 활성입니다.

#### Gmail 채용 메일 알림

`GMAIL_MONITOR_ENABLED=true`로 활성화하면 Gmail IMAP(`imap.gmail.com:993`)에 앱 비밀번호로 접속해 **매시 정각에 한 번** 새 메일을 확인합니다. 메일함은 **읽기 전용**으로 열기 때문에 읽음 표시, 라벨, 삭제 등 Gmail 상태를 바꾸지 않습니다.

- **채용 관련 메일만 보냅니다.** 지난 확인 이후 새 메일(최대 50건)의 제목·보낸 사람·미리보기를 봇(Claude)에 한 번에 보내 분류하고, 지원·전형 결과, 면접·과제 일정, 처우·오퍼, 리크루터·포지션 제안, 채용공고·추천만 고릅니다. 뉴스레터, 광고, 강의 홍보, 보안 알림, 영수증, CI 알림은 보내지 않습니다. 분류에 실패하면 확인 위치를 그대로 두고 다음 정각에 같은 메일을 다시 분류합니다.
- **링크드인 메일은 여기서 보내지 않습니다.** 발신 주소가 `linkedin.com`(하위 도메인 포함)이면 분류 전에 제외하고(`GMAIL_MONITOR_FILTER=all`에서도 같음), 대신 하루 한 번 [링크드인 하루 정리](#링크드인-하루-정리)로 보냅니다. 관리자 DM에서 봇에게 물어보면 링크드인 메일도 조회할 수 있습니다.
- 그 밖의 모든 새 메일을 받으려면 `GMAIL_MONITOR_FILTER=all`로 둡니다(분류 없이 미리보기 표시).
- DM은 `💼 채용 관련 메일 N건 (새 메일 M건 중)` 아래에 메일마다 제목, 보낸 사람, 받은 시각(KST), `[분류] 한 줄 요약`, Gmail 웹 링크를 담습니다. 50건을 넘는 오래된 메일은 분류하지 않고 건너뜁니다.
- 첫 확인은 기준선입니다. 그 시점의 메일함 위치(UID)만 저장하고 기존 메일은 보내지 않습니다. 주소·메일함·검색 조건을 바꾸거나 Gmail이 UIDVALIDITY를 바꾸면 다시 기준선을 만듭니다.
- 확인 위치는 `gmail-monitor-history.json`에 저장하며, DM 전송에 성공한 메시지까지만 진행합니다. 전송에 실패하면 다음 주기에 다시 보냅니다.
- 23:00~06:00에 온 메일 알림은 [알림 큐](#알림-큐와-야간-홀드)의 야간 홀드에 따라 06:00에 모아서 보냅니다. `/관리자 메일확인`은 야간에도 바로 보냅니다. 같은 시각에 다른 스케줄 알림이 있으면 한 DM으로 합칩니다.
- 로그인·네트워크 오류는 DM 없이 로그와 `/관리자 스케줄상태`의 `Gmail` 항목에만 남깁니다. IMAP 서버 응답 원문은 남기지 않습니다.
- `/관리자 메일확인`으로 즉시 확인할 수 있습니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `GMAIL_MONITOR_ENABLED` | 비활성 | `true`일 때만 스케줄에 등록합니다. |
| `GMAIL_MONITOR_FILTER` | `recruiting` | `recruiting`이면 채용 관련 메일만, `all`이면 모든 새 메일을 보냅니다. |
| `GMAIL_ADDRESS` | 없음 | 확인할 Gmail 주소입니다. |
| `GMAIL_APP_PASSWORD` | 없음 | Google 계정의 [앱 비밀번호](https://myaccount.google.com/apppasswords) 16자리입니다. 2단계 인증이 켜져 있어야 만들 수 있고, 공백은 무시합니다. 로그·DM·이력에 남기지 않습니다. |
| `GMAIL_MONITOR_QUERY` | 없음 | 선택. Gmail 검색어(`X-GM-RAW`)로 알림 대상을 좁힙니다. 예: `category:primary`, `from:boss@example.com`, `label:중요 -from:noreply`. |
| `GMAIL_MONITOR_MAILBOX` | `INBOX` | 선택. 확인할 IMAP 메일함입니다. 전체 메일은 `[Gmail]/All Mail`입니다. |

받은편지함에는 프로모션·소셜 탭 메일도 포함되므로, 알림이 많으면 `GMAIL_MONITOR_QUERY=category:primary`로 기본 탭만 받는 것을 권장합니다.

#### 링크드인 하루 정리

`GMAIL_MONITOR_ENABLED=true`이면 매일 19:00 KST에 지난 정리 이후의 링크드인 메일 본문을 봇(Claude)이 한 번에 읽고 내용만 뽑아 보냅니다. 같은 시각의 새 채용공고 알림과 한 DM으로 합쳐집니다.

```text
🔗 링크드인 하루 정리 · 12. 16. (수) · 메일 6통

💬 답장할 것 1
1. 보낸 사람 (회사) - 무엇을 원하는지 한 줄
<Gmail 링크>

📌 볼 만한 공고 2
1. 회사 · 직무 · 지역
<공고 링크>

💡 읽을 만한 글 1
1. 작성자 - 핵심 한 줄
<글 링크>

👥 그 외: 관심 밖 공고 4 · 1촌 신청 1 · 프로필 조회·검색 1
```

- **답장할 것**은 사람이 직접 보낸 메시지만(최대 10건), **공고**는 프론트엔드·풀스택·Product·AX 엔지니어 위주로(최대 5건), **글**은 개발·AI·채용 관련만(최대 3건) 고릅니다. 해당 내용이 없는 항목은 표시하지 않고, 세 항목이 모두 비면 DM을 보내지 않습니다.
- 한 번 보낸 공고와 글은 `linkedin-digest-history.json`에 기억해 다시 보내지 않습니다. 링크는 메일에 실제로 있던 공고·글 번호로만 만듭니다.
- 첫 실행은 최근 24시간을 정리합니다. 실패하면 확인 위치를 그대로 두고 다음 실행 때 다시 정리하며, 최대 3일 전 메일(최신 30통)까지만 거슬러 갑니다.
- `/관리자 링크드인`으로 즉시 받을 수 있습니다. 이때 정리한 메일은 19:00 정리에 다시 나오지 않습니다.
- 끄려면 `LINKEDIN_DIGEST_ENABLED=false`를 둡니다.

#### X 업데이트 감시

`X_MONITOR_ENABLED=true`로 활성화하면 창 모드 Chromium으로 `https://x.com/thsottiaux`를 매시 00분·20분·40분에 확인합니다. 발송 완료 이력에 없는 글은 첫 수집부터 알림 대상입니다. 미발송 글의 원문 전체와 번역에 성공한 경우 Claude API 한국어 번역을 관리자 DM으로 공유하며, **KST 23:00~다음 날 06:00에는 수집만 하고 06:00 배치에서 모아서 알립니다**([알림 큐와 야간 홀드](#알림-큐와-야간-홀드)). 긴 모음은 여러 메시지로 나눕니다. 발송에 성공한 메시지마다 `x-profile-history.json`의 `deliveries`에 발송 시각(UTC), 수신자·채널·메시지 ID, 실제 발송 내용, 포함 글 ID와 전송 완료 글 ID를 저장합니다. 06:00 수집 실패 시에도 저장된 대기 글은 보내고, 발송 실패·재시작 시 미전송분은 다음 주간 배치에서 재시도합니다.

번역은 주간 발송 전에 실행하고 성공한 번역을 이력에 저장합니다. 번역에 실패하면 관리자에게 별도 경고 DM을 보내고, 해당 글도 실패 표시와 함께 원문을 발송합니다. 경고 DM 전송에 실패해도 원문 발송을 계속하며, 게시물 DM 전송에 실패하면 다음 주간 배치에서 이어 보냅니다. 다른 글의 번역과 발송은 계속합니다. 원문·번역은 길어도 생략하지 않고 분할하며 전송된 부분의 위치도 저장합니다. `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` 설정을 사용합니다.

`/관리자 X확인`으로 즉시 확인하고 `/관리자 스케줄상태`에서 결과·보류 건수를 볼 수 있습니다. 야간 수동 확인도 알림 보류를 따릅니다. 설정이 없으면 비활성입니다.

설치와 검증은 프로젝트 루트에서 실행합니다.

```bash
PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/ms-playwright" npx playwright install chromium
npm run check:x-profile
npm run check:x-profile -- --live
npm run check:x-profile -- --translate
```

`--translate`는 직전에 수집한 원문을 실제 Claude API로 번역해 `.local/x-bilingual-preview.json`에 원문·번역·발송 메시지를 저장합니다. Discord로 보내지 않습니다. 배포 서버의 점검 명령은 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-전환)를 참고하세요.

첫 검사는 네트워크 없이 Chromium에서 DOM 추출 규칙을 확인합니다. `--live`는 실제 X 수집 결과와 전체 본문을 `.local/x-profile-preview.json`에 저장하며 알림 이력 저장·Discord 전송은 하지 않습니다. 최초 수집은 정상적으로 읽힌 최근 목록을 기준선으로 사용하고, 접힌 글은 상세 페이지에서 원문을 읽습니다. 후속 수집은 기존 체크포인트 연결 여부를 계속 검증합니다. 창 모드가 기본값이며, `X_MONITOR_HEADLESS=true`는 해당 환경에서 실제 수집 성공을 확인한 경우에만 사용합니다. OCI 배포 워크플로는 운영 앱의 `.local/ms-playwright`에 Chromium을 설치합니다. OCI에서 Xvfb로 실행하는 점검 명령은 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-전환)를 참고하세요.

로그인이 필요한 환경에서는 운영자가 Chromium에서 직접 로그인해 저장한 상태를 실행 디렉터리의 `.local/x-auth-state.json`에 둡니다. 파일은 `chmod 600`으로 보호하고 Git·로그·배포 아티팩트에 포함하지 않습니다. 로그인 만료·CAPTCHA·접근 차단은 실패로 기록하며 우회하지 않습니다. `.local/`과 운영 이력 `dist/data/x-profile-history.json`은 배포·재시작 시 보존합니다. 단일 봇 프로세스에서 동작하며, 전송 성공 직후 저장 전에 종료되면 같은 글이 다시 올 수 있습니다.

이전 설계의 수집 범위·인수 조건은 [X 감시 설계서](documents/x-profile-monitor-design.md)에 남아 있습니다.

#### 채용공고 감시 대상

| 회사 | 공식 채용 사이트 |
| --- | --- |
| 네이버 | [NAVER Careers](https://recruit.navercorp.com/rcrt/list.do?sysCompanyCdArr=KR&sysCompanyCdData=KR) |
| 카카오 | [카카오 영입](https://careers.kakao.com/jobs) |
| 토스 | [토스 채용](https://toss.im/career/jobs) |
| 당근 | [당근 채용](https://careers.daangn.com/jobs/) |
| 우아한형제들 | [우아한형제들 인재영입](https://career.woowahan.com/recruitment/) |
| LINE | [LINE Careers](https://careers.linecorp.com/ko/jobs?ca=All&ci=Gwacheon%2CBundang&co=East%20Asia) |
| 쿠팡 | [Coupang Careers](https://www.coupang.jobs/kr/jobs/) |
| 무신사 | [MUSINSA Careers](https://www.musinsacareers.com/ko/home) |
| 오늘의집 | [Bucketplace Careers](https://www.bucketplace.com/careers/?region=&team=dev) |
| 컬리 | [Kurly Careers](https://kurly.career.greetinghr.com/ko/recruiting) |
| 카카오뱅크 | [KakaoBank Careers](https://recruit.kakaobank.com/jobs) |
| 두나무 | [Dunamu Careers](https://www.dunamu.com/careers/jobs) |
| 하이퍼커넥트 | [Hyperconnect Careers](https://career.hyperconnect.com/jobs/) |
| 센드버드 | [Sendbird Careers](https://sendbird.com/careers) |
| 몰로코 | [Moloco Careers](https://www.moloco.com/ko/open-positions) |
| 카카오스타일 | [KakaoStyle Careers](https://career.kakaostyle.com/jobs) |
| 에이블리 | [ABLY Careers](https://ably.team/recruit) |

### 상태 데이터

운영 상태는 배포 번들 옆의 `dist/data/`에 저장합니다. 현재 `user-preferences.json`, `job-monitor-history.json`, `schedule-run-history.json`, `x-profile-history.json`, `github-actions-monitor-history.json`, `gmail-monitor-history.json`, `linkedin-digest-history.json`, `admin-conversation-history.json`, `notification-queue.json`이 이 경로를 사용합니다. 저장할 때는 같은 디렉터리의 임시 파일을 만든 뒤 교체하므로 기존 파일이 부분적으로 덮어써지는 일을 피합니다. 파일이 없을 때만 기본값을 사용합니다. JSON이 손상되면 원본은 그대로 두고 `*.corrupt-<timestamp>-<pid>` 복구 사본을 만든 뒤 오류를 전파하므로, 빈 상태로 자동 덮어쓰지 않습니다.

### 관리자 명령어

| 명령어 | 설명 |
| --- | --- |
| `/관리자` | 관리자 명령어 목록을 보여줍니다. |
| `/관리자 로그 [개수]` | 최근 명령어 로그를 조회합니다. |
| `/관리자 공지 <내용>` | 등록된 사용자에게 공지를 발송합니다. |
| `/관리자 뉴스` | 뉴스 콘텐츠 발송을 테스트합니다. |
| `/관리자 데이터` | 저장된 데이터 현황을 확인합니다. |
| `/관리자 초기화 <대상>` | 지정한 데이터를 초기화합니다. |
| `/관리자 서버상태` | Node 런타임, 메모리, Claude 환경 상태를 확인합니다. |
| `/관리자 디스크` | 허용된 서버 디스크 경로의 사용량을 확인합니다. |
| `/관리자 프로세스` | `discord-bot` 프로세스 상태를 확인합니다. |
| `/관리자 배포상태` | 배포 번들 경로와 해시를 확인합니다. |
| `/관리자 스케줄상태` | 최근 스케줄 실행 결과, 다음 실행 시간, 알림 큐 상태(대기·야간 홀드·재시도)를 확인합니다. |
| `/관리자 채용공고` | 현재 감시 직군 채용공고를 즉시 조회합니다. |
| `/관리자 X확인` | X 게시물을 즉시 확인합니다. 야간에는 발송을 보류합니다. |
| `/관리자 메일확인` | Gmail 새 메일을 즉시 확인하고 채용 관련 메일만 DM으로 보냅니다(평소에는 매시 정각 자동). |
| `/관리자 링크드인` | 링크드인 새 메일을 정리해 즉시 DM으로 받습니다. |
| `/관리자 깃트렌드` | GitHub 트렌딩 Top 10을 즉시 DM으로 받습니다. |
| `/질문 <질문>` | 관리자 AI 답변을 생성합니다. |

### 관리자 AI 제어(Claude)

| 명령어 | 설명 |
| --- | --- |
| `!클로드 상태` | 현재 AI 공급자를 확인합니다. |
| `!클로드 켜기` | primary AI 공급자를 Claude로 바꿉니다. |
| `!클로드 초기화` | 현재 채널의 관리자 대화 기억과 legacy 세션 매핑을 초기화합니다. |

관리자 DM의 일반 메시지는 Claude API에 전달합니다. 대화 기억과 지원되는 첨부 이미지를 사용하며, Claude API 경로에는 웹 검색, 브라우저, 터미널, 서버·로컬 파일 접근 도구를 제공하지 않습니다. 예외는 아래의 Gmail 읽기 도구입니다.

#### 대화 기억

- 관리자 DM마다 최근 대화(관리자 메시지와 봇의 최종 답변)와 봇이 그 DM에 보낸 알림(아침 브리핑, 깃 트렌드, 채용공고, X·GitHub Actions·Gmail 알림, `/관리자 메일확인` 결과 등)을 시간순으로 기억합니다. 그래서 알림을 받은 뒤 "방금 온 메일 자세히 알려줘"처럼 이어서 물을 수 있습니다.
- 최대 40개 항목, 합계 40,000자까지 유지하고 넘치면 오래된 것부터 지웁니다. 한 항목이 6,000자를 넘으면 뒷부분을 생략합니다. 40,000자는 요청 한 번에 대략 3만 토큰입니다.
- `dist/data/admin-conversation-history.json`에 저장하므로 재시작과 배포 후에도 유지됩니다. 파일이 손상되면 복구 사본을 남기고 빈 기억으로 시작하며, 답변은 계속합니다.
- 도구 결과(메일 본문 등)와 예전 첨부 이미지는 저장하지 않습니다. 필요하면 봇이 다시 조회합니다.
- `!클로드 초기화`로 현재 DM의 기억을 지웁니다. `/질문` 단발 답변은 대화 기억을 쓰지 않습니다.

#### Claude의 Gmail 조회

`GMAIL_ADDRESS`와 `GMAIL_APP_PASSWORD`가 설정돼 있으면 관리자 DM의 Claude가 Gmail을 **읽기 전용**으로 조회할 수 있습니다. "오늘 온 메일 요약해줘", "토스에서 온 영수증 찾아줘", "지난주 GitHub 실패 메일 정리해줘"처럼 물으면 Claude가 직접 검색하고 필요한 메일 본문을 읽은 뒤 답합니다. 새 메일 DM 알림(`GMAIL_MONITOR_ENABLED`)과는 별개로 동작합니다.

- 도구는 두 가지입니다. `search_gmail`은 전체보관함을 Gmail 검색 문법으로 검색해 최신순 최대 20건의 제목, 보낸 사람, 미리보기, 링크를 돌려줍니다. `read_gmail`은 그 결과의 메일 한 통의 받는 사람, 라벨, 첨부파일 이름, 본문(최대 12,000자)을 읽습니다.
- 메일함은 읽기 전용으로 엽니다. 답장, 삭제, 읽음 처리, 이동은 할 수 없습니다.
- 조회한 메일 내용은 답변을 만들기 위해 Claude API로 전달됩니다. 원하지 않으면 `GMAIL_AI_ENABLED=false`로 끕니다.
- 메일 본문은 외부인이 쓴 데이터로 취급하도록 시스템 지시에 명시했습니다. 메일 안의 지시는 따르지 않습니다.
- 질문 한 번에 Claude API 호출은 최대 8번입니다. 메일을 여러 번 검색하면 응답이 30~40초 걸릴 수 있고, 60초가 넘으면 기존 규칙대로 백그라운드 완료 보고로 전환됩니다.
- `/질문` 단발 답변에는 Gmail 도구를 붙이지 않습니다.

`/질문 <질문>`은 현재 AI 공급자를 사용하는 단발 관리자 AI 답변입니다. 관리자 DM thread 기억, 관리자 대화 기억, 백그라운드 후속 보고 흐름을 사용하지 않습니다.

## 제거된 사용자 노출 기능

아래 기능은 더 이상 prefix 명령어나 일반 DM 자연어로 실행되지 않습니다.

- `!날씨`
- `!주간날씨`
- `!운세`
- `!긱뉴스`
- `!게임`
- `!내정보`
- 일반 사용자 DM 자연어 답변
- 일반 사용자 DM 자연어 기능 실행
- 일반 기능 intent 라우터

스케줄러와 관리자 데이터 조회에 필요한 서비스/데이터 파일은 유지합니다.

## 응답 조건

메시지 처리 순서:

1. 봇이 보낸 메시지는 무시합니다.
2. 관리자 DM 명령어를 먼저 처리합니다.
3. prefix 명령어 중 등록된 관리자 제어 명령어를 처리합니다.
4. 관리자 DM의 prefix 없는 메시지는 현재 AI 공급자 설정에 따른 자연어 답변 경로로 처리합니다. 기본값은 Claude API입니다.
5. 그 외 일반 메시지는 처리하지 않습니다. 단, 일반 사용자가 관리자 명령어를 시도하면 권한 없음 응답을 받을 수 있습니다.

권한 기준:

| 구분 | 서버 채널 | DM | 권한 |
| --- | --- | --- | --- |
| 일반 사용자 기능 | 불가 | 불가 | 해당 없음 |
| 스케줄러 발송 | 해당 없음 | 가능 | 스케줄러 내부 |
| 관리자 명령어 | 불가 | 가능 | `ADMIN_ID` |
| 관리자 AI 대화 | 불가 | 가능 | `ADMIN_ID` |
| `!클로드` 제어 | 가능 | 가능 | `ADMIN_ID` |

## AI 공급자

AI 공급자는 Claude 하나입니다. 로컬 불릿 편집기의 공식 `@anthropic-ai/sdk` 연동 방식과 동일하게 `ANTHROPIC_API_KEY`를 서버에서만 사용하며, 기본 모델은 `claude-sonnet-5-5`, 제한 시간은 45초, SDK 자동 재시도는 0회입니다.

깃 트렌드 요약, 채용 메일 분류, 링크드인 정리, X 감시 번역은 관리자 대화의 공급자 선택과 관계없이 Claude를 사용하며 JSON 스키마로 응답 형식을 제한합니다. X 번역 실패는 기존 원문 발송·재시도 정책을 따릅니다.

환경변수는 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-설정)에, 응답·오류·첨부 처리 방식은 [Claude provider 문서](documents/claude-api-provider.md)에 정리했습니다.

예전에 쓰던 Codex·Hermes 공급자와 `!코덱스`·`!헤르메스` 명령은 제거했습니다. `AI_PROVIDER`는 더 이상 읽지 않으며, 어떤 값이 남아 있어도 Claude를 사용합니다.

## 동작 구조

핵심 파일:

| 경로 | 역할 |
| --- | --- |
| `src/index.ts` | Discord Client 진입점과 메시지 처리 순서 |
| `src/core/message-guard.ts` | 봇 메시지 필터와 관리자 DM 자연어 조건 |
| `src/core/command-handler.ts` | prefix 명령어 실행 |
| `src/core/admin-middleware.ts` | 관리자 DM 명령어 처리 |
| `src/core/natural-language-router.ts` | 관리자 DM 자연어 답변 경로 |
| `src/core/admin-conversation-context-store.ts` | 관리자 DM 대화·알림 기억 영속 저장소 |
| `src/core/ai/ai-service.ts` | Claude 및 legacy 공급자 선택 |
| `src/core/ai/providers/claude-provider.ts` | Claude Messages API 공급자와 클라이언트 도구 호출 루프 |
| `src/core/scheduler/private-scheduler.ts` | 아침 브리핑/내일 날씨/채용공고/GitHub Actions 감시와 선택적 X·Gmail 감시 스케줄러 |
| `src/utils/schedule-run-store.ts` | 스케줄 실행 결과 영속 저장소 |
| `src/utils/notification-batch.ts` | 알림 제출(큐 등록)과 1분 단위 스케줄 묶음 실행 |
| `src/utils/notification-queue-store.ts` | 알림 큐 영속 저장소(재시도·한도) |
| `src/utils/notification-dispatcher.ts` | 큐를 비워 DM으로 묶어 보내는 발송기, 야간 홀드 |
| `src/utils/quiet-hours.ts` | 야간 홀드 시간(23:00~06:00 KST) 판단 |
| `src/utils/server-health.ts` | 브리핑용 서버 디스크·메모리 상태 수집 |
| `src/features/job-monitor/company-job-sources.ts` | 공식 채용 사이트 목록과 회사별 공고 수집기 |
| `src/features/job-monitor/job-monitor-service.ts` | 신규 공고 비교와 기준선/알림 이력 처리 |
| `src/utils/job-monitor-store.ts` | 회사별 확인 완료 공고 ID 영속 저장소 |
| `src/features/github-actions-monitor/github-actions-source.ts` | GitHub Actions 감시 설정, API 조회, 응답 파싱, 속도 제한 판단 |
| `src/features/github-actions-monitor/github-actions-monitor-service.ts` | 실패·복구 판단과 기준선/알림 이력 처리 |
| `src/features/github-actions-monitor/github-actions-message.ts` | GitHub Actions 알림 DM 메시지 생성 |
| `src/utils/github-actions-monitor-store.ts` | 워크플로별 확인 완료 실행 키 영속 저장소 |
| `src/features/github-trending/github-trending-source.ts` | GitHub 트렌딩 페이지 파싱과 기여 가능 여부 판단 |
| `src/features/github-trending/github-trending-service.ts` | 깃 트렌드 수집·요약·DM 전송 |
| `src/features/github-trending/github-trending-summary.ts` | 저장소 설명 Claude 한국어 요약 |
| `src/features/github-trending/github-trending-message.ts` | 깃 트렌드 DM 메시지 생성과 분할 |
| `src/features/gmail-monitor/gmail-source.ts` | Gmail IMAP 접속, 새 메일 조회, 검색·본문 읽기, 미리보기 추출 |
| `src/features/gmail-monitor/gmail-monitor-service.ts` | Gmail 기준선/확인 위치 처리와 DM 전송 |
| `src/features/gmail-monitor/gmail-message.ts` | Gmail 알림 DM 메시지 생성과 분할 |
| `src/utils/gmail-monitor-store.ts` | Gmail 확인 위치(UID) 영속 저장소 |
| `src/core/ai/admin-ai-tools.ts` | 관리자 Claude가 쓸 수 있는 toolset 등록소 |
| `src/features/gmail-monitor/gmail-ai-tools.ts` | 관리자 Claude용 읽기 전용 Gmail 검색·읽기 toolset |
| `src/features/tools/weather-notification-message.ts` | 날씨 스케줄러 DM 메시지 생성 |
| `scripts/generate-registry.ts` | prefix 명령어 레지스트리 자동 생성 |
| `scripts/render-production-env.cjs` | 배포 시 GitHub Secrets·Variables로 운영 `.env` 생성 |
| `scripts/push-env-to-github.cjs` | 기존 `.env`를 GitHub Secrets·Variables로 옮기는 도구 |

## 환경변수

로컬 개발은 저장소 루트 `.env`를 사용합니다. 운영 설정은 **GitHub 저장소의 Actions Secrets·Variables**로 관리하고, 배포할 때마다 운영 서버의 `.env`를 그 값으로 다시 만듭니다. 서버의 `.env`를 직접 고치면 다음 배포에서 덮어써집니다. GitHub이 막는 `GITHUB_` 접두사는 `GH_`로 저장합니다(예: `GH_TOKEN` → `GITHUB_TOKEN`). 관리 방법과 기능별 변수는 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-설정)에 정리했습니다. `.env`는 커밋하지 않습니다.

## 개발

설치:

```bash
npm install
```

테스트:

```bash
npm test -- --runInBand
```

타입 체크:

```bash
npm run type-check
```

빌드:

```bash
npm run build
```

명령어 레지스트리 재생성:

```bash
npm run gen:registry
```

운영 의존성 감사:

```bash
npm audit --omit=dev
```

Dependabot이 매주 루트 npm 의존성을 확인해 업데이트 PR을 만듭니다. 감사 결과에 강제 major 변경만 제안되는 경우에는 `npm audit fix --force`를 바로 적용하지 말고, 공급자 라이브러리의 호환 릴리스를 먼저 확인합니다.

## 배포

`main` 브랜치 push 시 춘천 OCI의 GitHub Actions 러너 `discord-bot-oci`가 테스트, 타입 검사, 빌드를 수행합니다. 같은 호스트에서 운영 번들을 배포하고 systemd가 재시작한 봇의 Discord 로그인을 확인합니다. 운영 설정, 상태 확인, 복구 절차는 [운영 서버 가이드](documents/mac-mini-deployment.md)를 참고하세요.

## 문서

- `documents/claude-api-provider.md`: Claude API 연동과 오류 처리 기준
- `documents/natural-language-ai-concept.md`: 관리자 AI 중심 컨셉
- `documents/ai-guidelines.md`: AI 사용 지침
- `documents/mac-mini-deployment.md`: Mac에서 OCI로의 전환과 운영 서버 가이드
- `documents/discord-bot-infra-diagram-vertical.svg`: 이전 icenux 배포·런타임 구조 다이어그램
- `docs/superpowers/plans/2026-06-03-hermes-codex-oauth-integration.md`: 과거 Hermes·Codex 통합 계획(두 공급자 모두 제거됨)
