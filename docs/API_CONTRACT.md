# API 계약

JSON, UTF-8. 응답 성공은 표의 리소스, 실패는 `{error:{code,message}}`이다. 인증이 있는 행은 `Authorization: Bearer <token>` 헤더를 사용한다.

| 방식 및 경로 | 인증 | 요청 또는 결과 |
| --- | --- | --- |
| GET `/api/health` | 없음 | DB 조회, 메뉴·시연 권역 수 |
| GET `/api/catalog` | 없음 | 공공 지역 자료, 시연 상품과 구성용 음식, 구독안, 예시 근무 주기 |
| GET `/api/regions/:id` | 없음 | 권역과 해당 산업단지·공급 후보 |
| POST `/api/sessions` | 없음 | 새 시연 세션 토큰, 201 |
| GET `/api/account?days=30&phase=post` | 필요 | 프로필, 근무 패턴, 일정, KST 기준 `weekly` 7일, `mealPlanSummary`, 기존 추천, 구독, 저장 주문 |
| GET `/api/calendar?month=YYYY-MM` | 필요 | 한국 시간 기준 날짜, 근무와 배송 상세. 확정 주문 스냅샷을 우선 표시 |
| PATCH `/api/account` | 필요 | `{profile?,pattern?}` 공유 필드만 병합, 변경 가능 일정 재계산 |
| POST `/api/meal-design` | 필요 | `{stateText,allergyStatus?,allergens?,nlp?,modelConsent?,expectedRevision?,likes?}`로 식단 구성 및 저장. 빈 문장은 기본 식단이며 생략한 환경설정은 보존 |
| POST `/api/parse` | 필요 | `{text,nlp?,modelConsent?}`에서 저장 전 근무표 초안과 `modelStatus`를 반환. 확인이 필요하면 `requestType: clarify`와 `questions`를 반환 |
| GET `/api/quote?planId=both&days=14` | 필요 | 마감 전 후보 일정과 서버 계산 금액 `pricing:{baseAmount,pickupDiscount,amount}`. 결제와 상태 변경 없음 |
| POST `/api/subscription` | 필요 | `{planId,useMealDesign?}`. 구독 및 모의 주문 저장, 201 |
| PATCH `/api/subscription` | 필요 | `{status}`. `paused`, `active`, `cancelled` |
| PATCH `/api/orders/:id` | 필요 | `{action,mealId?,foodId?}`. `skip`, `restore`, `change`, `complete`, `exclude-food`, `restore-food` |
| GET `/api/dispatch` | 필요 | 지역 좌표를 쓰는 동일 가상 주문의 거리 비교와 권역별 수요 |
| POST `/api/dispatch` | 필요 | `{origin:[lat,lon],orders:[{id,coordinate:[lat,lon],receiveAt}]}` 가상 주문 1~30건의 보고서 |

근무 주기는 `{templateId,startDate,cycle:[{kind,start?,end?}],overrides:{[date]:shift|null}}`이다. 날짜와 시계는 한국 시간의 `YYYY-MM-DD`, `HH:mm`이며 ISO 타임스탬프는 UTC 형태로 반환한다. `kind`는 `night`, `day`, `evening`, `off`이다. 주문의 수령 기준은 퇴근일이며 ID의 날짜는 근무 시작일이다. `null` 예외는 해당 날짜를 반복 주기로 복원한다.

프로필은 `areaId, mode, pickupId, commuteMinutes, receiveAfter, sleepAt, preferences`와 선택형 식사 설정을 사용한다. `phase`는 퇴근 `post` 또는 출근 `pre`, `mode`는 자택 `home` 또는 후보지 픽업 `pickup`이다. 주문의 `receipt`에 주문별 수령 권역과 방식을 저장한다. 예상, 잠금, 준비 시각 도달, 시연 완료, 건너뜀과 취소는 별개 상태다. 유효하지 않은 입력에는 400, 없는 주문에 404, 마감 또는 동시 충돌에 409, 불가능한 배송에 422를 반환한다.

`mealPlanSummary`는 변경 가능 건수 `editable`, 확정 건수 `fixed`, 구성 불가 건수 `unavailable`를 표시한다. 식단 생성 응답의 `changed`는 직전 음식 ID와 제공량을 비교한 실제 변경 건수다. `applied`는 이번 리비전이 적용된 변경 가능 도시락이 있을 때의 서버 조건 및 분석 공급자이며, 재구성 가능한 도시락이 없으면 `null`이다. `nutrition.before`와 `nutrition.after`는 7일 중 변경 가능한 도시락의 건수와 1끼당 평균 열량, 단백질, 탄수화물, 중량이다. 비교할 데이터나 등록된 영양 수치가 없으면 `null`이다.

V8 개발 후보에서는 `profile.mealDesign.goal`과 주문의 `design.goal`에 `diet`와 `bulk`가 추가된다. 목적과 보조 조건은 별도로 적용한다. `design.parts[].servingGrams` 및 `packing[].grams`는 선택한 수량이며 `totals.weight`는 현재 포장 구성의 전체 중량이다. 일주일 식단은 `totals.kcal`과 `totals.protein`을 표시한다. 상세는 기존 필드와 전체 중량을 사용한다. 알 수 없는 영양 성분은 `null`이다. 이전에 저장된 주문은 기록된 영양·중량을 읽는다.

`nlp`는 브라우저가 만든 선택적 로컬 분석 제안 `{version:1,domain,labels}`이다. `domain`이 요청과 일치하고 허용된 레이블만 포함하는 경우 서버 규칙 분석의 보조 신호로 쓴다. `modelStatus`의 `hybrid`는 제안을 사용했음을, `rules`는 규칙으로만 처리했음을, `not_needed`는 식단 상태를 비우고 기본값을 적용했음을 뜻한다. 근무 날짜와 시간, 알레르기, 주문 상태는 서버가 계속 검증한다. 이 경로의 원문은 밤티 API에만 보내고 키 없이 실행한다.

V9 후보에서 `modelConsent:true`와 서버 키가 있을 때 Anthropic을 호출하며, 검증을 통과한 경우 `modelStatus:'claude'`를 반환한다. 보호된 입력이나 공급자 장애에는 `503 local_analysis_needed`를 반환하며 그 요청은 식단을 저장하지 않는다. 클라이언트는 같은 리비전 값을 사용해 로컬 분석 요청을 다시 할 수 있다. 원문을 계정에 저장하지 않으며 키 등록 방식은 [Claude 연동](CLAUDE_SETUP.md)을 참조한다.

선택 배송지 `profile.deliveryAddress`는 `{label,base,detail,instructions}`다. 생략하면 유지하고 `null`이면 삭제한다. 배송지 변경은 마감 전 맞춤 배송의 `receipt.deliveryAddress`에만 적용한다. 인증된 게스트의 API에서만 배송지를 반환하고 Claude 입력에서는 사용하지 않는다. 심야 수령창으로 계산된 날짜는 `lateSimulation: true`를 기록한다.

모의 결제 직후 구독 금액은 수령 방식 변경 후에도 최초 결제 내역으로 남는다. 현재 수령 방식과 픽업 후보지에 따른 다음 예상 금액은 `subscription.nextPricing`에 별도로 표시한다. 픽업 할인 1,500원은 확인된 시연 후보지의 경우에만 계산하며 실제 결제는 이루어지지 않는다.
