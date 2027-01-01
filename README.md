# 제로콜라 알림 수집기

OCI에서 정해진 시각에 다섯 가지 정보를 수집합니다. Mac 브리지가 전용 SSH 계정으로 보관함을 읽고, 연결된 갤럭시가 승인된 카카오톡 1:1 방으로 전달합니다. 저장소명과 systemd 서비스 이름은 기존 배포 경로를 유지합니다.

## 운영 방식

- 운영 진입점은 Discord에 로그인하지 않습니다. 카카오톡 방 식별 정보와 답장 권한은 전용 폰에만 있습니다. OCI의 `ADMIN_ID`는 기존 큐와 X 이력에 쓰는 논리 수신자 식별자입니다.
- 시작할 때 준비 알림을 보관함에 한 번 기록합니다. Mac은 보관함 항목 ID로 중복을 제거하고 폰의 전달 결과를 따로 기록합니다.
- 관리자 명령 `/관리자 스케줄상태`와 `제로콜라야 알림 상태`는 제로콜라 개인 방에서 사용합니다. OCI는 채팅 내용을 받지 않습니다.
- 수집기에서 AI는 X 새 글의 한국어 번역에만 사용합니다. [Claude 제공자 설정](documents/claude-api-provider.md)을 참고하세요.

## 수집 기능

### 스케줄러

- 아침 브리핑: 매일 06:00 KST에 제로콜라로 오늘 날씨를 보내고, 서버 디스크 사용률이 85% 이상이거나 여유 메모리가 10% 이하이거나 상태 확인에 실패했을 때 서버 상태를 함께 보냅니다. OCI에서는 Node.js의 `os.freemem()`과 `os.totalmem()`으로 여유 메모리 비율을 계산합니다.
- 내일 날씨: 매일 22:30 KST에 `ADMIN_ID` 운영자에게 내일 날씨를 보냅니다.
- 채용공고: 매일 07:00, 13:00, 19:00 KST에 공식 채용 사이트를 확인하고 새 공고만 제로콜라로 보냅니다.
- GitHub Actions 감시: 10분마다 VSCoke 저장소의 운영 smoke·API 배포 워크플로를 확인하고 새 실패를 제로콜라로 보냅니다(야간에는 06:00에 모아 보냅니다). 아래 [GitHub Actions 실패 감시](#github-actions-실패-감시)를 참고하세요.
- X 업데이트: 20분마다 X 새 글을 확인해 원문과 한국어 번역을 보냅니다. `X_MONITOR_ENABLED=true`일 때만 동작합니다. 아래 [X 업데이트 감시](#x-업데이트-감시)를 참고하세요.

#### 알림 큐와 야간 홀드

1. 각 작업은 알림을 `notification-queue.json`에 원자적으로 저장합니다. 새 채용과 워크플로 실행의 이력은 저장 성공 후 갱신합니다. X는 번역과 분할 진도를 관리하는 자체 대기열을 유지합니다.
2. 매분 실행하는 발송기가 같은 시각의 내용을 최대 2,000자씩 묶어 `zerocola-outbox.json`에 기록합니다. 야간에는 수집만 하고 아침에 생성 시각과 함께 묶어 보냅니다. 기본값은 한국 시각 23시부터 06시까지이며 `NOTIFICATION_QUIET_HOURS`로 조정합니다. 준비 알림은 예외입니다.
3. 일반 큐의 보관함 기록 실패는 1분, 2분, 4분 순으로 최대 30분 간격으로 다시 시도합니다. X는 보관함에 기록된 뒤에만 발송 진도를 저장합니다. 새 X 이력의 `destination`은 `zerocola`이고 `channelId`는 논리 수신자, `messageId`는 보관함 항목 ID입니다.
4. 보관함은 최근 3일, 최대 300개 항목을 유지합니다. Mac에서 다시 읽어도 같은 항목과 조각 번호는 한 번만 등록합니다. 보관함 등록, 폰에서 카카오톡에 전달, 상대방의 수신은 각각 다른 단계입니다.

날씨는 `WEATHER_ADMIN_REGION`을 사용하며 기본값은 서울입니다. 신규 채용은 회사별 최초 정상 수집을 기준선으로 삼고, 이후 처음 확인한 공고만 알립니다.

채용공고는 공고 제목을 기준으로 **프론트엔드, 풀스택, AX 엔지니어, Product Engineer** 직군만 감시합니다. 백엔드만 명시된 공고와 다른 직군은 알림 및 채용공고 이력 비교 대상에서 제외하며, 기존 이력은 배포 후 회사별 첫 정상 수집에서 현재 필터에 맞게 정리합니다.

#### GitHub Actions 실패 감시

공개 저장소 `icecokel/VSCoke`의 워크플로 실행 결과를 GitHub REST API(`GET /repos/{repo}/actions/workflows/{workflow}/runs?status=completed&per_page=20`)로 매시 00·10·20·30·40·50분에 확인합니다. 기본 감시 대상은 `production-chat-smoke.yml`(Production Chat Smoke)과 `deploy-api.yml`(Deploy API to OCI (native))입니다. 공개 저장소라 토큰 없이 동작하며 워크플로 2개 기준 시간당 12회로, 토큰 없는 한도(IP당 시간당 60회)의 1/5만 사용합니다.

- 알림 대상 결과는 `failure`, `timed_out`, `startup_failure`입니다. `startup_failure`는 워크플로 파일 오류 등으로 시작조차 못 한 경우라 함께 알립니다. `cancelled`·`skipped`·`neutral`은 사람이 취소했거나 의도적으로 건너뛴 경우라 알리지 않습니다.
- 알림에는 워크플로 이름, 결과, 브랜치, 짧은 SHA, 트리거(`schedule`·`workflow_dispatch`·`push` 등), 재실행 회차(2회차 이상), 완료 시각(KST), 실행 링크가 들어갑니다.
- 실패 알림을 보낸 워크플로가 다음에 성공하면 복구 알림을 한 번 보냅니다. 알림을 보내지 않은 실패(기준선 이전) 뒤의 성공에는 복구 알림을 보내지 않습니다.
- 실패 알림도 [알림 큐](#알림-큐와-야간-홀드)에 쌓였다가, 23:00~06:00에 생긴 것은 06:00에 보냅니다. 같은 시각에 다른 스케줄 알림이 있으면 기존 규칙대로 한 알림으로 합칩니다.
- 실행 키(`run.id:run_attempt`)를 `github-actions-monitor-history.json`에 저장하므로 재시작해도 같은 실행을 다시 보내지 않습니다. 실패한 실행을 재실행해 다시 실패하면 새 회차로 한 번 더 알립니다. 알림 대상 실행은 알림 큐에 저장된 뒤에만 기록하므로 저장에 실패하면 다음 주기에 다시 시도합니다. 큐에 저장된 뒤의 알림 재시도는 발송기가 맡습니다.
- 이력이 없는 첫 확인은 기준선입니다. 해당 워크플로의 **가장 최근 완료 실행이 알림 대상 결과이고 24시간 안에 끝났을 때만 그 한 건을** 알리고, 나머지 최근 20건은 조용히 기록합니다. 뒤에 성공한 실행이 있는 실패는 이미 해결된 것이라 실패·복구 알림을 모두 보내지 않습니다. 배포 직전에 깨져 아직 고쳐지지 않은 상태는 놓치지 않고, 해결된 과거 실패로 소음을 만들지 않기 위해서입니다. 감시 대상에 새 워크플로를 추가해도 같은 규칙이 워크플로별로 적용됩니다.
- 네트워크·HTTP 오류는 알림 없이 로그와 `schedule-run-history.json`에만 남기고 다음 주기에 다시 시도합니다. 한 워크플로가 실패해도 나머지는 계속 확인합니다. 403/429 속도 제한 응답은 `retry-after` 또는 `x-ratelimit-reset` 시각까지 요청을 멈추고, 정상 응답에서 `x-ratelimit-remaining`이 0이면 다음 요청을 reset 이후로 미룹니다. 대기 시각은 이력 파일에 저장해 재시작 후에도 지킵니다.
- 결과는 `/관리자 스케줄상태`의 `GitHub Actions 감시` 항목에서 확인합니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `GITHUB_ACTIONS_MONITOR_ENABLED` | 활성 | `false`·`0`·`off`·`no`이면 등록하지 않습니다. 비밀값이 필요 없어 기본 활성입니다. 같은 `ADMIN_ID`로 로컬 봇을 띄울 때는 중복 알림을 막기 위해 `false`로 둡니다. |
| `GITHUB_ACTIONS_MONITOR_REPO` | `icecokel/VSCoke` | `owner/repo` 형식입니다. |
| `GITHUB_ACTIONS_MONITOR_WORKFLOWS` | `production-chat-smoke.yml,deploy-api.yml` | 쉼표나 공백으로 구분한 워크플로 파일명 또는 ID입니다. 토큰이 없으면 최대 5개입니다. |
| `GITHUB_TOKEN` | 없음 | 선택. 있으면 `Authorization: Bearer`로 보내 한도를 높입니다. 공개 저장소의 Actions 읽기 권한만 있으면 되며 로그·알림·이력에 남기지 않습니다. |

알림 확인은 VSCoke 저장소의 Actions에서 **Production Chat Smoke**를 `force_failure=true`로 수동 실행하면 됩니다. smoke를 돌리지 않고 즉시 실패하므로, 10분 안에 `workflow_dispatch` 트리거의 실패 알림이 와야 합니다. 이어서 같은 워크플로를 기본값으로 실행해 성공하면 복구 알림이 옵니다.

```bash
gh workflow run production-chat-smoke.yml -R icecokel/VSCoke -f force_failure=true
```

#### X 업데이트 감시

`X_MONITOR_ENABLED=true`로 활성화하면 창 모드 Chromium으로 `https://x.com/thsottiaux`를 매시 00분·20분·40분에 확인합니다. 발송 완료 이력에 없는 글은 첫 수집부터 알림 대상입니다. 미발송 글의 원문 전체와 번역에 성공한 경우 Claude API 한국어 번역을 제로콜라로 공유하며, **KST 23:00~다음 날 06:00에는 수집만 하고 06:00 배치에서 모아서 알립니다**([알림 큐와 야간 홀드](#알림-큐와-야간-홀드)). 긴 모음은 여러 메시지로 나눕니다. 보관함에 기록한 메시지마다 `x-profile-history.json`의 `deliveries`에 발송 시각(UTC), 수신자·채널·메시지 ID, 실제 발송 내용, 포함 글 ID와 전송 완료 글 ID를 저장합니다. 06:00 수집 실패 시에도 저장된 대기 글은 보내고, 발송 실패·재시작 시 미전송분은 다음 주간 배치에서 재시도합니다.

번역은 주간 발송 전에 실행하고 성공한 번역을 이력에 저장합니다. 번역에 실패한 글은 실패 표시와 함께 원문만 발송하고 다시 번역하지 않습니다. 실패 건수는 그 배치의 첫 메시지 맨 위에 경고로 붙습니다. 게시물 알림 전송에 실패하면 다음 주간 배치에서 이어 보냅니다. 다른 글의 번역과 발송은 계속합니다. 원문·번역은 길어도 생략하지 않고 분할하며 전송된 부분의 위치도 저장합니다. `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` 설정을 사용합니다.

`/관리자 스케줄상태`에서 결과와 보류 건수를 볼 수 있습니다. 설정이 없으면 비활성입니다.

설치와 검증은 프로젝트 루트에서 실행합니다.

```bash
PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/ms-playwright" npx playwright install chromium
npm run check:x-profile
npm run check:x-profile -- --live
npm run check:x-profile -- --translate
```

`--translate`는 직전에 수집한 원문을 실제 Claude API로 번역해 `.local/x-bilingual-preview.json`에 원문·번역·발송 메시지를 저장합니다. Discord로 보내지 않습니다. 배포 서버의 점검 명령은 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-전환)를 참고하세요.

첫 검사는 네트워크 없이 Chromium에서 DOM 추출 규칙을 확인합니다. `--live`는 실제 X 수집 결과와 전체 본문을 `.local/x-profile-preview.json`에 저장하며 알림 이력 저장·Discord 전송은 하지 않습니다. 발송 이력이 없는 첫 수집은 화면에 보이는 최근 목록만 읽고, 그다음부터는 마지막으로 보낸 글까지 이어지는지 확인합니다. 접힌 글은 상세 페이지에서 원문을 읽습니다. 창 모드가 기본값이며, `X_MONITOR_HEADLESS=true`는 해당 환경에서 실제 수집 성공을 확인한 경우에만 사용합니다. OCI 배포 워크플로는 운영 앱의 `.local/ms-playwright`에 Chromium을 설치합니다. OCI에서 Xvfb로 실행하는 점검 명령은 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-전환)를 참고하세요.

로그인이 필요한 환경에서는 운영자가 Chromium에서 직접 로그인해 저장한 상태를 실행 디렉터리의 `.local/x-auth-state.json`에 둡니다. 파일은 `chmod 600`으로 보호하고 Git·로그·배포 아티팩트에 포함하지 않습니다. 로그인 만료·CAPTCHA·접근 차단은 실패로 기록하며 우회하지 않습니다. `.local/`과 운영 이력 `dist/data/x-profile-history.json`은 배포·재시작 시 보존합니다. 단일 봇 프로세스에서 동작하며, 전송 성공 직후 저장 전에 종료되면 같은 글이 다시 올 수 있습니다.

이전 설계의 수집 범위·인수 조건은 [X 감시 설계서](documents/x-profile-monitor-design.md)에 남아 있습니다.

#### 채용공고 감시 대상

회사를 추가하려면 `src/features/job-monitor/company-job-sources.ts`에 수집 함수를 쓰고 `COMPANY_JOB_SOURCES`에 항목을 하나 추가합니다.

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
| 하이퍼커넥트 | [Hyperconnect Careers](https://career.hyperconnect.com/jobs/) |
| 센드버드 | [Sendbird Careers](https://sendbird.com/careers) |
| 몰로코 | [Moloco Careers](https://www.moloco.com/ko/open-positions) |
| 카카오스타일 | [KakaoStyle Careers](https://career.kakaostyle.com/jobs) |
| 에이블리 | [ABLY Careers](https://ably.team/recruit) |

### 상태 데이터

운영 상태는 배포 번들 옆의 `dist/data/`에, 개발 모드에서는 `src/data/`에 저장합니다(Git 제외). 현재 `job-monitor-history.json`, `schedule-run-history.json`, `x-profile-history.json`, `github-actions-monitor-history.json`, `notification-queue.json`, `zerocola-outbox.json`이 이 경로를 사용합니다. 저장할 때는 같은 디렉터리의 임시 파일을 만든 뒤 교체하므로 기존 파일이 부분적으로 덮어써지는 일을 피합니다. 파일이 없을 때만 기본값을 사용합니다. JSON이 손상되면 원본은 그대로 두고 `*.corrupt-<timestamp>-<pid>` 복구 사본을 만든 뒤 오류를 전파하므로, 빈 상태로 자동 덮어쓰지 않습니다.

### 관리자 명령어

승인된 카톡 개인 방에서 `/관리자 스케줄상태`로 각 작업의 최근 결과, 다음 실행, 야간 보류 및 큐 상태를 확인합니다. `제로콜라야 알림 도움말`에 전체 조회 명령이 있습니다.

## AI 공급자

AI는 X 새 글 번역에만 쓰며 공급자는 Claude 하나입니다. 공식 `@anthropic-ai/sdk`로 연동하고 `ANTHROPIC_API_KEY`를 서버에서만 사용하며, 기본 모델은 `claude-sonnet-5-5`, 제한 시간은 45초, SDK 자동 재시도는 0회입니다.

번역은 JSON 스키마로 응답 형식을 제한합니다. 번역 실패는 기존 원문 발송·재시도 정책을 따릅니다.

환경변수는 [운영 서버 가이드](documents/mac-mini-deployment.md#운영-설정)에, 응답·오류 처리 방식은 [Claude provider 문서](documents/claude-api-provider.md)에 정리했습니다.

## 동작 구조

핵심 파일:

| 경로 | 역할 |
| --- | --- |
| `src/index.ts` | 수집기 시작과 보관함 준비 알림 |
| `src/core/admin-middleware.ts` | 이전 Discord 관리자 명령 처리(운영 미사용) |
| `src/core/server-ready-notifier.ts` | 이전 Discord 시작 안내(운영 미사용) |
| `src/utils/zerocola-outbox.ts` | 전용 수신자의 보관함 기록, 중복 방지와 주제별 최근 정보 |
| `src/core/ai/ai-types.ts` | Claude 호출 옵션 타입 |
| `src/core/ai/index.ts` | X 번역이 쓰는 Claude 클라이언트(`aiService`) |
| `src/core/ai/providers/claude-provider.ts` | Claude Messages API 호출과 오류 처리 |
| `src/core/scheduler/schedule-definitions.ts` | 모든 스케줄의 이름, 시각, 활성 조건, 실행 함수를 담은 유일한 정의 |
| `src/core/scheduler/private-scheduler.ts` | 1분마다 실행할 스케줄을 골라 돌리고 알림 큐를 발송 |
| `src/core/scheduler/schedule-runner.ts` | 스케줄 하나의 실행, 중복 실행 방지, 실행 원장 기록 |
| `src/utils/schedule-run-store.ts` | 스케줄 실행 결과 영속 저장소 |
| `src/utils/notification-batch.ts` | 알림 제출(큐 등록)과 1분 단위 스케줄 묶음 실행 |
| `src/utils/notification-queue-store.ts` | 알림 큐 영속 저장소(재시도·한도) |
| `src/utils/notification-dispatcher.ts` | 큐를 비워 알림으로 묶어 보내는 발송기, 야간 홀드 |
| `src/utils/quiet-hours.ts` | 야간 홀드 시간(23:00~06:00 KST) 판단 |
| `src/utils/server-health.ts` | 브리핑용 서버 디스크·메모리 상태 수집 |
| `src/features/job-monitor/company-job-sources.ts` | 공식 채용 사이트 목록과 회사별 공고 수집기 |
| `src/features/job-monitor/job-posting-notifier.ts` | 신규 채용공고 알림 등록 |
| `src/features/job-monitor/job-monitor-service.ts` | 신규 공고 비교와 기준선/알림 이력 처리 |
| `src/features/job-monitor/tracked-job-roles.ts` | 공고 제목으로 감시 직군을 고르는 규칙 |
| `src/utils/job-monitor-store.ts` | 회사별 확인 완료 공고 ID 영속 저장소 |
| `src/features/github-actions-monitor/github-actions-source.ts` | GitHub Actions 감시 설정, API 조회, 응답 파싱, 속도 제한 판단 |
| `src/features/github-actions-monitor/github-actions-monitor-service.ts` | 실패·복구 판단과 기준선/알림 이력 처리 |
| `src/features/github-actions-monitor/github-actions-message.ts` | GitHub Actions 알림 메시지 생성 |
| `src/utils/github-actions-monitor-store.ts` | 워크플로별 확인 완료 실행 키 영속 저장소 |
| `src/features/x-monitor/x-profile-source.ts` | Chromium으로 X 게시물 수집 |
| `src/features/x-monitor/x-monitor-service.ts` | 새 글 판단, 번역, 대기 글 처리 |
| `src/features/x-monitor/x-post-translation.ts` | X 게시물 Claude 한국어 번역 |
| `src/features/x-monitor/x-monitor-notifier.ts` | X 알림 발송과 발송 이력 기록 |
| `src/utils/x-monitor-store.ts` | X 대기 글과 발송 이력 영속 저장소 |
| `src/features/tools/weather-notifier.ts` | 아침 브리핑과 내일 날씨 알림 등록 |
| `src/features/tools/weather-notification-message.ts` | 날씨 스케줄러 알림 메시지 생성 |
| `src/utils/kma-helper.ts` | 기상청 단기예보 조회 |
| `scripts/check-x-profile.ts` | X 수집·번역 점검 도구(알림을 보내지 않음) |
| `scripts/deploy-oci.sh` | 운영 서버 배포, 재시작 확인, 실패 시 복구 |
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

전체 검증(타입 체크, 테스트, 빌드):

```bash
npm run verify
```

`git push` 전에는 Husky 훅이, PR에서는 GitHub 호스팅 러너가 `npm run verify`를 실행합니다. 공개 저장소이므로 PR 코드는 운영 서버의 러너에서 돌리지 않습니다.

`package.json`의 `overrides`는 테스트·개발 도구(jest, nodemon)가 쓰는 `glob`과 `minimatch`를 보안 수정 버전으로 올립니다. 두 도구가 수정 버전을 직접 쓰게 되면 지웁니다.

로컬 실행(`src/` 변경 시 재시작):

```bash
npm run dev
```

로컬 개발 데이터와 운영 보관함은 분리하세요.

운영 의존성 감사:

```bash
npm audit --omit=dev
```

Dependabot이 매주 루트 npm 의존성을 확인해 업데이트 PR을 만듭니다. 감사 결과에 강제 major 변경만 제안되는 경우에는 `npm audit fix --force`를 바로 적용하지 말고, 공급자 라이브러리의 호환 릴리스를 먼저 확인합니다.

## 배포

`main` 브랜치 push 시 춘천 OCI의 GitHub Actions 러너 `discord-bot-oci`가 테스트, 타입 검사, 빌드를 수행합니다. 같은 호스트에서 운영 번들을 배포하고 systemd가 재시작한 수집기의 준비 기록을 확인합니다. 운영 설정, 상태 확인, 복구 절차는 [운영 서버 가이드](documents/mac-mini-deployment.md)를 참고하세요.

## 문서

- `documents/claude-api-provider.md`: Claude API 연동과 오류 처리 기준
- `documents/ai-guidelines.md`: AI 사용 지침
- `documents/mac-mini-deployment.md`: Mac에서 OCI로의 전환과 운영 서버 가이드
- `documents/discord-bot-infra-diagram-vertical.svg`: 배포와 런타임 구조 다이어그램

아래는 당시 기록이라 현재 동작과 다를 수 있습니다.

- `documents/x-profile-monitor-design.md`: X 감시 설계서(2026-09)
- `docs/superpowers/plans/2026-06-03-hermes-codex-oauth-integration.md`: Hermes·Codex 통합 계획(두 공급자 모두 제거됨)
- `docs/superpowers/specs/2026-07-11-dependency-and-json-storage-reliability-design.md`와 같은 이름의 `plans/` 문서: 의존성·JSON 저장 안정성 설계와 계획
