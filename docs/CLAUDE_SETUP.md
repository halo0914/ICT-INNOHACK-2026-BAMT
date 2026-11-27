# BAMT Claude 연동

BAMT V9 후보는 `claude-sonnet-5-5`를 Anthropic Messages API로 호출한다. 식단과 근무표에 별도 JSON Schema를 쓰고 서버에서 결과를 다시 확인한다. 한국어 음성 전사는 브라우저 Web Speech API의 `ko-KR` 설정을 사용한다. 전사된 문장은 글로 적은 문장과 같은 분석 흐름을 따른다.

## 로컬 Windows

BAMT 프로젝트의 `.env.local`을 로컬 편집기로 열고 `ANTHROPIC_API_KEY=` 뒤에 값만 입력한 뒤 저장한다. 파일이 없다면 프로젝트 루트에서 `Copy-Item -LiteralPath .env.example -Destination .env.local`로 먼저 만들 수 있다. `.env.local`은 Git에서 제외되며 서버와 검증 명령이 직접 읽는다. 키를 디스크에 두고 싶지 않다면 같은 PowerShell 세션에서 `Read-Host -AsSecureString`으로 읽어 서버 프로세스의 `ANTHROPIC_API_KEY`에 설정할 수 있다.

```powershell
npm.cmd run verify:anthropic
npm.cmd run verify:anthropic -- --messages
npm.cmd run dev
```

첫 명령은 키의 `GET /v1/models/claude-sonnet-5-5` 접근을 확인한다. 두 번째는 합성 식단·근무 요청으로 구조화된 Messages 응답을 검증하며 실제 API 사용량이 발생한다. 두 명령은 키나 응답 본문을 출력하지 않는다. `unconfigured`는 키가 설정되지 않았거나 진단이 비활성화된 경우다. `authentication`, `access`, `rate_limited`는 각각 인증, 모델 접근, 한도 문제를 뜻한다. [모델 조회 API](https://platform.claude.com/docs/en/api/models/retrieve) · [구조화 출력](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

## ChatGPT Sites

ChatGPT에서 소유자 계정의 **Sites → 밤티 BAMT → 사이트 설정**을 연다. **Secrets / Environment variables**의 프로덕션 런타임 비밀값에 이름 `ANTHROPIC_API_KEY`를 추가하고 키를 직접 입력한다. 변수 유형을 선택하는 화면에서는 **Secret**을 선택한다. 브라우저 공개 설정이나 `.openai/hosting.json`에 넣지 않는다. 기존 공개 주소와 DB 연결은 같은 Site 프로젝트를 사용하며, 새 키는 후보에 대한 실서비스 검증과 배포 기준을 통과한 뒤 게시에 반영한다. 운영에서 Claude 호출을 일시 중지하려면 서버 런타임 값 `BAMT_CLAUDE_DISABLED`를 `1`로 설정한다. [ChatGPT Sites 비밀값 안내](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites)

## 전송과 장애 대응

Claude 전송을 거부하면 이전 Potion과 서버 규칙을 사용한다. 요청별로 동의하면 식단은 입력만, 근무표는 입력과 비교에 필요한 현재 주기만 보낸다. 연락처·상세 주소·진단 등 감지된 개인정보 표현은 로컬 분석으로 돌린다. 입력, 키, 모델 원문 또는 응답 본문을 계정에 저장하지 않는다. 주문 및 알레르기 검증은 BAMT 안에서 이루어진다. 근무표 결과는 저장 전 미리보기로 표시한다.

공급자 오류, 응답 시간 초과 또는 출력 검증 실패 시 브라우저가 한 번 로컬 경로로 요청한다. 외부 요청 실패 시에는 그 요청으로 식단을 미리 갱신하지 않는다. 식단 리비전 검사를 통해 뒤늦은 폴백이 더 최근 식단을 덮어쓰는 것도 막는다. 같은 게스트와 접속 IP의 호출 빈도를 제한하고 Worker마다 상한을 둔다.

전체 비교는 `npm.cmd run eval:anthropic`으로 직접 실행한다. 기존의 독립 합성 한국어 문장 434개에 대해 유료 Messages 요청과 BAMT 검증을 실행한다. 결과는 `.local/v9-claude-evaluation/comparison.json`에 저장되며 실제 Claude 결과, 로컬 대체, 오류 건수와 지연을 포함한다. 합격 기준을 통과하지 않으면 명령의 종료 코드는 1이다.
