# Claude API provider

X 새 글 번역에 Claude를 사용한다. 공식 `@anthropic-ai/sdk`의 Messages API를 호출한다.

## 설정

```dotenv
CLAUDE_MODEL=claude-sonnet-5-5
CLAUDE_TIMEOUT_MS=45000
```

`ANTHROPIC_API_KEY`도 봇 프로세스 환경에 설정한다. 키는 Git, 로그, Discord 응답에 포함하지 않는다. SDK는 `https://api.anthropic.com`에 연결하고 자동 재시도는 하지 않는다. 환경변수가 없는 모델·제한 시간은 위 기본값을 사용한다. 운영 `.env` 위치는 [운영 서버 가이드](mac-mini-deployment.md#운영-설정)를 따른다.

## 요청과 응답

- `systemInstruction`은 API의 `system`으로 전달하며 사용자 원문과 분리한다.
- `max_tokens`는 4096이다.
- 번역은 `output_config.format`에 JSON 스키마를 지정하고, 결과가 한국어인지도 검증한다.
- `stop_reason=end_turn`인 완성된 텍스트만 반환한다. 잘림, 거절, 빈 응답은 실패 처리한다.
- 인증, 요청 한도, 제한 시간 오류는 안전한 안내로 바꾼다. SDK 오류 원문과 요청 데이터는 출력하지 않는다.

## 공급자

Claude가 유일한 공급자다. 실패해도 다른 공급자로 자동 전환하지 않는다.

## 공식 참고

- [TypeScript SDK](https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/typescript)
- [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
