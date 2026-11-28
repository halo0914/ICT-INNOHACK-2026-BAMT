# 밤티 BAMT

**당신의 퇴근 시간에 맞춘 한 끼.**

밤티는 동남권 교대근무자의 근무 주기를 읽고, 실제 퇴근 날짜에 맞춰 완조리 도시락과 수령 일정을 구성하는 ICT INNOHACK 시연 서비스입니다. 초기 시연 권역은 부산 강서구와 사하구입니다.

## 실행

Node.js 22.13 이상을 사용합니다. 외부 패키지 설치 없이 로컬 SQLite로 실행할 수 있습니다.

```powershell
npm.cmd run dev
```

브라우저에서 [로컬 밤티](http://127.0.0.1:4181)를 엽니다. 미리 설정된 4일 야간·2일 휴무 예시를 수정해 14일과 30일 일정을 확인할 수 있습니다. 맞춤 도시락과 배송별 반찬 제외, 구독과 모의 결제, 배송 건너뛰기는 별도 시연 세션의 SQLite에 저장됩니다.

```powershell
npm.cmd test
```

- [구조와 선택 근거](docs/ARCHITECTURE.md)
- [공공데이터와 조사 근거](docs/DATA_SOURCES.md)
- [API 계약](docs/API_CONTRACT.md)
- [맞춤 도시락 API, 저장 구조와 이미지 복원](docs/MODULAR_MEAL_DESIGN.md)
- [팀 작업 및 브랜치](docs/TEAM_WORKFLOW.md)
- [구현과 한계](docs/IMPLEMENTATION_STATUS.md)
- [실제 테스트 기록](docs/TEST_RESULTS.md)

상품, 구독 요금, 재고, 냉장 배송 및 픽업은 해커톤 시연 범위입니다. 실물은 판매되지 않으며 결제 정보와 상세 집 주소를 받지 않습니다. 후보 업체와 후보지는 공개데이터에 근거합니다.
