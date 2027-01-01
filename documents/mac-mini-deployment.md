# 제로콜라 수집기 운영과 배포

## 현재 운영 상태

제로콜라 전환 후에도 OCI 러너와 서비스, 앱 경로는 유지한다. `dist/data/zerocola-outbox.json`은 수집기가 쓰고 Mac이 읽는다. `[ZeroCola] ready schedules=5`과 Mac의 수집 시각, 실제 카톡 수신을 각각 확인한다. Discord 로그인은 사용하지 않는다. 운영 데이터 파일을 삭제하거나 직접 수정하지 않는다.

## 전환 이력

2026-11-11 KST에 Discord 봇과 `main`의 빌드·배포를 춘천 OCI로 이관했다. 앱 경로는 `/srv/discord-bot`(전용 계정 `discord-bot` 소유, 계정 분리 전에는 `/home/ubuntu/discord-bot`)이고, Linux ARM64 러너 이름과 전용 레이블은 `discord-bot-oci`다. 봇과 러너의 systemd 서비스는 모두 활성화돼 있다. Mac의 봇 LaunchAgent `com.icecokel.discord-bot`은 중지하고 자동 시작을 해제했다. 기존 Mac 러너는 2026-11-15 GitHub 등록을 해제하고 삭제했다.

- 23:40 KST Mac에서 X 스케줄이 끝난 뒤 실행 중인 작업이 0개인 것을 확인했다. Mac 봇을 종료한 후 `dist/data/` 전체를 OCI에 복사하고 JSON 4개의 파일 목록·SHA-256·JSON 파싱 결과를 확인한 뒤 OCI 봇을 시작했다.
- [첫 운영 배포](https://github.com/icecokel/discord-bot/actions/runs/43041159820)는 OCI 러너에서 테스트 39개 묶음·342개, 타입 검사, 빌드, 로컬 배포를 통과했다. 운영 번들 두 개와 패키지 파일 두 개가 러너의 빌드 결과와 일치했다.
- 23:43 KST 배포 재시작 후 새 프로세스에서 Discord 로그인, 준비 알림 전송, 스케줄 5개 등록을 확인했다. Xvfb DOM 검사가 통과했고 배포 후 실수집에서 게시물 5건의 본문 5건을 읽었다. 자동 재시작은 실행 중인 서비스의 프로세스 교체로 검증했다.

- 2026-11-15 KST 운영 설정을 GitHub Secrets·Variables로 전환했다. 서버 `.env`의 15개 키를 그대로 옮긴 뒤 [배포](https://github.com/icecokel/discord-bot/actions/runs/43716944216)에서 `.env`를 생성·교체했고(키 15개, discord-bot 소유·600), 새 실행의 Discord 로그인과 스케줄러 초기화를 확인했다.
- 2026-12-29 KST Claude의 Gmail 조회를 제거하면서 GitHub Secret `GMAIL_ADDRESS`·`GMAIL_APP_PASSWORD`와 서버의 예전 메일 알림 이력 파일 두 개를 지웠다.

## 운영 서버 접속

운영 서버는 춘천 OCI 1호기(`oci-termux-prod-01`, 2026-12-22부터 1 OCPU·6GB)이며 VSCoke API·PostgreSQL과 함께 쓴다. 봇(`discord-bot.service`)과 배포 러너(`discord-bot-oci`)가 모두 전용 계정 `discord-bot`으로 실행되며, 운영 작업도 이 계정으로 접속해서 한다.

```bash
ssh -F /Users/smlee/icecoke-ops/config/ssh-config oci-01-discordbot
```

- 접속하면 홈이자 앱 루트인 `/srv/discord-bot`에서 시작한다. 키는 `/Users/smlee/icecoke-ops/config/oci_discord_bot_key`이며 복사·출력·커밋하지 않는다.
- 주요 경로: `.env`(운영 비밀값, 600, 배포가 생성), `dist/`(실행 번들), `dist/data/`(운영 JSON 이력), `.local/node/bin/node`(전용 Node), `.local/ms-playwright/`(브라우저), `.local/actions-runner/`(배포 러너).

| 작업 | 명령 |
| --- | --- |
| 상태 확인 | `systemctl is-active discord-bot.service actions.runner.icecokel-discord-bot.discord-bot-oci.service` |
| 로그 | `journalctl -u discord-bot.service -n 100 --no-pager` |
| 현재 실행의 준비 기록 | `journalctl _SYSTEMD_INVOCATION_ID=$(systemctl show -p InvocationID --value discord-bot.service) --no-pager -o cat \| grep -F '[ZeroCola] ready schedules='` |
| 봇 재시작 | `kill -TERM "$(systemctl show -p MainPID --value discord-bot.service)"` → systemd(`Restart=always`)가 약 10초 뒤 다시 띄운다. 이후 위 명령으로 새 실행의 로그인을 확인한다. |
| 운영 데이터 보기 | `ls dist/data` (봇이 쓰는 중이므로 편집이 필요하면 먼저 확인받는다) |

- **할 수 없는 것:** 모든 `sudo`(패키지 설치, systemd unit 변경, 러너 재시작 포함), 포트 포워딩, 다른 프로젝트(`/srv/vscoke-api`)와 관리자 홈(`/home/ubuntu`) 접근. 필요하면 인프라 관리자 작업으로 요청한다. 관리자 접속(`oci-01`, ubuntu)은 쓰지 않는다.
- 배포는 `main` push로 도는 GitHub Actions `Deploy to OCI`로만 한다. **`main` push가 곧 운영 배포다.** 서버에서 `dist/`·`node_modules/`를 직접 바꾸지 않는다.
- **Node는 배포로 바뀌지 않는다.** 보안 업데이트는 `.local/node`를 직접 교체하고 봇을 재시작한다. 2026-12-24에 26.7.0에서 26.15.1로 교체했고, 이전 버전은 `.local/node-26.7.0`에 남겨 두었다.
- `.env`의 토큰·API 키 원문을 출력하거나 기록하지 않는다.
- Mac의 봇 LaunchAgent(`com.icecokel.discord-bot`)는 꺼 둔다. 켜면 같은 토큰으로 중복 로그인된다.
- 서버를 바꾼 작업은 이 문서에 반영한다.

## OCI 배포 경로

1. GitHub의 `main` push를 춘천 OCI의 러너가 수신한다. 러너는 봇과 별도 systemd 서비스로 실행한다.
2. [워크플로](../.github/workflows/main.yml)는 러너 checkout에서 운영 Node.js 26.15.1로 의존성 설치, 테스트, 타입 검사, 빌드를 수행하고 운영 `.env`를 만든다.
3. [배포 스크립트](../scripts/deploy-oci.sh)는 OCI 로컬에서 운영 의존성을 준비하고 번들 두 개와 패키지 명세를 교체한다. 운영 설정은 앱 경로의 `.env`, 운영 이력은 `dist/data`, Chromium과 X 인증 상태는 `.local`에 보존한다.
4. systemd가 봇을 재시작하면 **새 실행의 journal**에서 제로콜라 수집기 준비 기록을 확인한다. 게시 도중 실패하면 이전 번들과 의존성으로 복구한다. 복구 후 헬스 확인까지 실패하면 CI 오류 출력에 백업 경로가 표시된다.

서비스 이름은 `discord-bot.service`와 `actions.runner.icecokel-discord-bot.discord-bot-oci.service`다. 러너는 GitHub에 아웃바운드로 연결하며, 작업 시작 훅은 `icecokel/discord-bot`의 `main` push와 해당 배포 워크플로를 확인한다. 서비스 설치는 [OCI 준비 스크립트](../scripts/prepare-oci-system.sh)의 `--with-oci-runner` 옵션을 사용한다.

## 운영 설정

### 설정 관리: GitHub Secrets·Variables

운영 설정의 원본은 저장소의 **Settings → Secrets and variables → Actions**다. 배포 워크플로가 [`scripts/render-production-env.cjs`](../scripts/render-production-env.cjs)로 저장소의 Variable 전부와 워크플로에 적은 Secret을 `/srv/discord-bot/.env`(discord-bot 소유, 권한 600)로 만들고, [배포 스크립트](../scripts/deploy-oci.sh)가 빌드와 함께 교체한다. 배포가 실패하면 이전 빌드와 함께 이전 `.env`로 되돌린다.

- **서버의 `.env`를 직접 고치지 않는다.** 다음 배포에서 GitHub 값으로 덮어쓴다. GitHub에 없는 키는 운영 `.env`에서 사라진다.
- 값을 바꾸면 배포를 다시 실행해야 반영된다(`main` push 또는 Actions에서 `Deploy to OCI` 재실행).
- 비밀값(토큰, API 키, 비밀번호, 이메일 주소, ID)은 **Secret**, 켜고 끄는 값·모델·지역·엔드포인트 같은 설정은 **Variable**에 둔다. 같은 이름을 양쪽에 두면 배포가 실패한다.
- **Variable은 전부 자동으로 들어가지만, Secret은 [워크플로](../.github/workflows/main.yml)에 이름을 하나씩 적은 것만 들어간다.** 새 Secret을 추가하면 워크플로의 `BOT_SECRETS_JSON` 목록에 한 줄을 더한다. 모든 Secret을 통째로 넘기는 `toJSON(secrets)`는 self-hosted 러너에서 유출 패턴으로 보여 GitHub이 실행을 승인 대기로 묶는다(웹에서만 승인 가능). 목록에 있지만 GitHub에 설정하지 않은 Secret은 건너뛴다.
- GitHub은 `GITHUB_`로 시작하는 이름을 막으므로 `GH_`로 저장한다. `GH_TOKEN`은 `.env`의 `GITHUB_TOKEN`, `GH_ACTIONS_MONITOR_REPO`는 `GITHUB_ACTIONS_MONITOR_REPO`가 된다.
- `ADMIN_ID`가 없으면 서버를 건드리지 않고 배포가 실패한다. GitHub에 봇 설정이 하나도 없으면 서버의 기존 `.env`를 그대로 쓴다(전환 전 상태).
- 배포 로그에는 키 이름만 나오고 값은 나오지 않는다.

서버 `.env`를 다시 GitHub으로 옮겨야 할 때(예: 저장소 재생성)는 값이 로컬 디스크에 남지 않도록 파이프로 넘긴다. `discord-bot` 계정은 자기 `.env`를 `sudo` 없이 읽는다. `gh`는 저장소 소유 계정(icecokel) 토큰으로 실행한다.

```bash
export GH_TOKEN="$(gh auth token --user icecokel)"
# 1) 분류 확인(업로드 안 함, 키 이름만 출력)
ssh -F /Users/smlee/icecoke-ops/config/ssh-config oci-01-discordbot 'cat .env' | node scripts/push-env-to-github.cjs --dry-run
# 2) 업로드
ssh -F /Users/smlee/icecoke-ops/config/ssh-config oci-01-discordbot 'cat .env' | node scripts/push-env-to-github.cjs
# 3) Actions에서 Deploy to OCI 재실행 → 로그의 "Rendered N settings" 확인
```

### 설정 항목

| 이름 | 용도 |
| --- | --- |
| `ADMIN_ID` | 필수. 기존 큐와 X 이력의 논리 수신자. 배포 과정에서 Discord 토큰은 사용하지 않는다. |
| `ANTHROPIC_API_KEY` | X 새 글 번역. 없으면 원문만 보낸다 |
| `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` | 선택. 기본 `claude-sonnet-5-5`, 45000 |
| `X_MONITOR_ENABLED` | `true`일 때만 X 감시를 켠다 |
| `X_MONITOR_HEADLESS` | 선택. `true`면 창 없이 실행한다(기본은 창 모드) |
| `WEATHER_SHORT_END_POINT`, `WEATHER_SHORT_API_KRY` | 기상청 단기예보 조회 |
| `WEATHER_ADMIN_REGION` | 선택. 날씨 지역(기본 `서울`) |
| `NOTIFICATION_QUIET_HOURS` | 선택. 야간 홀드 시간(기본 `23-6`, `off`로 끔) |
| `GITHUB_ACTIONS_MONITOR_ENABLED`, `GITHUB_ACTIONS_MONITOR_REPO`, `GITHUB_ACTIONS_MONITOR_WORKFLOWS` | 선택. GitHub Actions 감시(기본 켜짐) |
| `GITHUB_TOKEN` | 선택. GitHub API 한도를 높인다(GitHub에는 `GH_TOKEN`으로 저장) |

X 감시는 OCI에서 Xvfb의 창 모드로 실행하고, 인증 파일은 `.local/x-auth-state.json`에 둔다.

X 감시 브라우저는 크로미움 자체 샌드박스로 실행한다. Ubuntu 24.04는 AppArmor 프로필이 없으면 샌드박스에 필요한 기능을 막으므로, 프로필이 없는 동안에는 로그에 `[XMonitor] 샌드박스를 쓸 수 없어`를 남기고 샌드박스 없이 실행한다. 브라우저에는 토큰이 든 환경변수를 넘기지 않는다. 프로필은 [OCI 준비 스크립트](../scripts/prepare-oci-system.sh)가 설치한다. 준비 스크립트는 `/srv/discord-bot/scripts/`의 파일을 쓰는데 배포는 이 폴더를 갱신하지 않으므로, 새로 실행하기 전에 저장소의 `scripts/`를 먼저 복사한다. 이미 운영 중인 서버에는 **관리자 계정**으로 저장소에서 다음 명령을 한 번 실행한다. 재배포나 재시작 없이 다음 X 확인부터 적용된다. 현재 서버에는 2026-12-25에 설치했다.

```bash
ssh -F /Users/smlee/icecoke-ops/config/ssh-config oci-01 \
  'sudo tee /etc/apparmor.d/discord-bot-chromium >/dev/null && sudo apparmor_parser -r /etc/apparmor.d/discord-bot-chromium' \
  < scripts/discord-bot-chromium.apparmor
```

VSCoke GitHub Actions 실패 감시는 별도 설정 없이 기본 활성이다. 끄려면 `GITHUB_ACTIONS_MONITOR_ENABLED=false`를 두고, 대상은 `GITHUB_ACTIONS_MONITOR_REPO`·`GITHUB_ACTIONS_MONITOR_WORKFLOWS`로 바꾼다. 공개 저장소라 토큰은 필요 없으며 `GITHUB_TOKEN`은 한도를 높일 때만 선택으로 둔다. 배포 후 `/관리자 스케줄상태`의 `GitHub Actions 감시` 항목이 10분 안에 성공(첫 실행은 `기준선 생성`)으로 바뀌는지 확인하고, VSCoke의 Production Chat Smoke를 `force_failure=true`로 실행해 실패 DM을 확인한다. 자세한 동작은 [README](../README.md#github-actions-실패-감시)에 있다.

X를 뺀 모든 알림은 `dist/data/notification-queue.json` 알림 큐에 쌓이고 발송기가 1분마다 DM으로 보낸다. 큐는 23:00~06:00 KST에 홀드됐다가 06:00에 발송되며, 시간대는 `NOTIFICATION_QUIET_HOURS`(기본 `23-6`, `off`로 끔)로 바꾼다. 큐 파일은 배포·재시작 중에도 보존해야 한다. 대기·재시도 상태는 `/관리자 스케줄상태`의 `알림 큐` 항목에서 확인한다. X 알림은 `dist/data/`의 자체 대기열에서 같은 야간 시간을 지켜 바로 보낸다.


## 운영 전환

2026-11-11에 Mac에서 OCI로 옮길 때의 절차와 기록이다. 아래 X 점검 명령은 지금도 그대로 쓴다.

- OCI 앱 번들·의존성·ARM64 Chromium을 준비하고 운영 `.env` 권한을 600으로 설정한다. Discord REST 인증, Claude 응답, 단기 날씨, 네이버 API는 준비 단계에서 확인했다.
- 두나무 채용 목록은 같은 요청에서 Mac은 HTTP 200, OCI는 CloudFront의 HTTP 403 `Request blocked`를 반환했다. 2026-12-24에 다시 확인했을 때도 `www.dunamu.com`과 `careers.dunamu.com` 모두 서버에서만 403이었다. 차단 규칙은 확인되지 않았다. 차단을 우회하지 않고 2026-12-25에 감시 목록에서 뺐다.
- 관리자 설치 후 `.local/system-prepared`를 확인한다. 앱 경로에서 다음 명령으로 DOM, 실제 X 수집, 번역을 차례로 검사한다. `--translate`는 직전 `--live` 결과를 실제 Claude API로 번역하며 DM은 보내지 않는다. 검사 결과에는 건수와 성공 여부만 남기고 미리보기·인증 파일은 배포 대상에서 제외한다.

```bash
cd /srv/discord-bot
export PATH="$PWD/.local/node/bin:$PATH"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/ms-playwright"
xvfb-run -a node -r dotenv/config dist/check-x-profile.js
xvfb-run -a node -r dotenv/config dist/check-x-profile.js --live
node -r dotenv/config dist/check-x-profile.js --translate
```

- Mac의 실행 원장에서 진행 중인 작업이 끝났는지 확인한 뒤 봇 LaunchAgent만 비활성화하고 종료한다. Mac 운영 경로는 `/Users/smlee/discord-bot/.local/deploy`다.
- 중지한 Mac의 `dist/data/` 전체를 OCI 앱 경로에 복사하고 파일 목록·파일별 SHA-256·JSON 유효성을 대조한다. 이후 `.local/activate-oci`를 생성한다. 관리자 준비 스크립트는 준비 신호를 만든 뒤 최대 15분 동안 전환 신호를 기다린다.
- OCI의 Discord 로그인, 스케줄 등록, 준비 알림 전송을 확인한 후 워크플로 변경을 `main`에 반영한다. 실제 Actions 실행의 러너 이름, 배포 결과, 봇의 새 PID·로그인, X 수집을 확인한다.

## 상태 확인과 복귀

```bash
systemctl is-active discord-bot.service actions.runner.icecokel-discord-bot.discord-bot-oci.service
systemctl is-enabled discord-bot.service actions.runner.icecokel-discord-bot.discord-bot-oci.service
systemctl show discord-bot.service -p MainPID -p Restart -p InvocationID
```

문제가 있는 변경은 `git revert` 후 `main`에 push해 이전 상태로 다시 배포한다. 2026-12-15에 Mac 배포 스크립트·LaunchAgent·PM2 설정을 저장소에서 제거했으므로 Mac으로 바로 복귀하는 경로는 없다. 다른 호스트로 옮기려면 OCI 봇을 먼저 중지하고 `dist/data/`를 복사해 해시와 JSON을 검증한 뒤 새 호스트에서 시작한다.
