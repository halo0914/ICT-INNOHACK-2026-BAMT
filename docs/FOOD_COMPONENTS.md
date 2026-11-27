# 개별 음식과 성분 출처

BAMT 개발 후보의 [음식 카탈로그](../data/foods.json)는 기존 레시피 73개와 식약처 음식 참고 레코드 168개, 총 241개를 포함한다. 신규 레코드는 100 g당 영양값과 같은 기준으로 계산된 시연 1회분, 시연 원가·재고, 조리 분류, 음식 코드와 생성 방식을 기록한다. 개별 음식 사진을 추가하지 않았다.

| 신규 참고 음식 분류 | 추가 수 |
| --- | ---: |
| 주식 | 15 |
| 육류 | 31 |
| 해산물 | 24 |
| 두부·계란 | 9 |
| 채소·반찬 | 47 |
| 국·찌개 | 24 |
| 기타 | 18 |

## 공개 식단표 조사

공식 주간 식단 페이지의 2026년 11월 30일~12월 4일 공개 이미지를 열어 한식 도시락 구성을 확인했다. 취반 곡물의 교대, 맑은국과 장국의 교대, 찜·구이·조림·볶음·튀김의 구분, 나물·뿌리채소·김치의 다양성을 시연 레시피 설계에 참고했다. BAMT 레시피의 원재료와 제공량은 독립적으로 정의했다. 조사에 사용한 이미지와 디자인은 소스 또는 서비스에 포함하지 않았으며 업체와 공급 계약을 체결하지 않았다. [헤이푸드박스 공식 주간 식단표](https://www.heyfoodbox.com/meal-plan)

부산·울산·경남의 대학 식단과 구내식당 자료에서 조리 방식과 메뉴를 대조했다. 새 식품 23개에는 개별 공개 식단 또는 같은 조리 계열의 URL을 명시했다. 그 외 새 레코드는 식약처의 공개 조리 음식에서 선택했다. 대학·업체의 상호나 메뉴 이미지는 서비스에 게시하지 않는다.

- 부산대학교 캠퍼스의 삼겹살구이·함박스테이크와 스마트캠퍼스의 떡갈비·무말랭이무침을 확인했다. [캠퍼스별 식단](https://www.pusan.ac.kr/kor/CMS/MenuMgr/menuListOnBuilding.do?building_gb=R004&mCode=MN202&restaurant_code=PH002) · [스마트캠퍼스](https://m.pusan.ac.kr/ko/meals)
- 경상국립대학교 가좌캠퍼스, 울산과학대학교, 영산대학교 양산캠퍼스 식단에서 무생채, 돼지불백 조리 계열, 마파두부를 확인했다. [경상국립대](https://www.gnu.ac.kr/main/ad/fm/foodmenu/selectFoodMenuView.do?mi=1354) · [울산과학대](https://www.uc.ac.kr/kr/CMS/DietMenuMgr/listByWeek.do?mCode=MN187) · [영산대](https://aig.ysu.ac.kr/kor/CMS/DietMenuMgr/list.do?itemcode1=CDE_000030&mCode=MN192)
- 사상구청과 강남구 구내식당에서 귀리밥·제육볶음 및 우엉조림을 확인했다. 울산산학융합원 기업연구관과 청하농공단지 협의회의 공개 식단 게시 경로는 확인했다. [사상구청](https://www.sasang.go.kr/board/view.sasang?boardId=BBS_0000001&dataSid=557021&menuCd=DOM_000000104008001000&startPage=1) · [강남구](https://health.gangnam.go.kr/web/community/diet/view.do?weekStart=2026-08-03) · [울산산학융합원](https://www.ulsan-uic.kr/cop/bbs/selectBoardList.do?bbsId=BBSMSTR_000000000080) · [청하농공단지](https://pchic.co.kr/bbs/board.php?bo_table=notice&wr_id=1515)
- 울산 어린이급식 공개 예시와 나라장터의 공개 식단 제안에서 두부조림, 삼치구이, 잡채를 대조했다. [울산 급식 자료](https://ulsan.childcare.go.kr/ccef/community/common/DownloadBoardFile.jsp?ATCHMNFLSEQ=5&BBSGB=42&BID=418530) · [나라장터 공개 첨부](https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=R26BK01500282&bidPbancOrd=000&fileSeq=2&fileType=&prcmBsneSeCd=03)
- 광주과학기술원 2026년 11월 23일 주간 식단과 굿스푼의 공개 체중조절·고단백 도시락 분류도 비교했다. 두 출처의 상품 및 영양값은 이번 카탈로그에 가져오지 않았다. [광주과학기술원 식단](https://www.gist.ac.kr/kr/html/sub05/050602.html?file_id=85242&mode=D&no=224751) · [굿스푼 공식 메뉴](https://m.goodspoon.kr/)

## 영양성분과 출처

2026년 11월 27일 식약처 음식 표준데이터의 공식 다운로드로 19,738행을 받았다. 100 g 기준이고 열량·탄수화물·단백질·지방·나트륨이 확인되는 비브랜드 음식 중 완조리 후보를 선정했다. 식약처에서 `분석`으로 표기한 참고값 166개와 다른 생성 방식 2개를 구분한다. 당류와 식이섬유의 결측은 `null`로 저장한다. 실제 밤티 완제품의 검사 결과와 공급 이력은 미확인이다. [공공데이터포털 음식 표준데이터](https://www.data.go.kr/data/15100070/standard.do)

새 168개에는 전체 원재료 및 양념의 확인값이 없어 `ingredientsComplete: false`와 `seasoningKnown: false`를 적용했다. 알레르기, 식재료 제외, 담백하게 먹고 싶다는 제약이 있으면 이 후보를 사용하지 않는다. 제약이 없는 시연에서만 기존 확인 레시피와 함께 후보가 된다.

공식 사이트의 JSON 다운로드 페이지를 저장한 뒤 아래 명령을 실행하면 같은 입력에서 자료를 재구성할 수 있다. 업체 자료는 영양 수치 계산에 사용하지 않는다.

```powershell
python scripts/import-public-dishes.py .local/v8-data/nut-page-1.json .local/v8-data/nut-page-2.json
```

2026년 11월 27일 기준 공식 USDA FoodData Central의 2018년 4월 SR Legacy 아카이브를 사용했다. 검증한 CSV ZIP은 6,074,592바이트이며 SHA-256은 `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0`이다. 카탈로그는 원재료 레코드 75개의 식품 ID, 영문 설명, 시연 투입량을 기록한다. [USDA 아카이브](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip) · [USDA SR Legacy 자료 유형](https://fdc.nal.usda.gov/data-documentation/)

1회분 영양성분은 원재료별 100 g 성분값에 시연 중량을 곱하고 100으로 나눈 값을 합산한다. 결과의 단위는 열량 kcal, 단백질·탄수화물·지방·당류·식이섬유 g, 나트륨 mg이다. 예를 들어 130 g 현미밥은 FDC `169704`의 100 g 열량 123 kcal를 1.3배하여 159.9 kcal를 표시한다. `ingredient-estimate` 품목 71개는 이 방법으로 열량·탄수화물·단백질·지방·나트륨을 확인했다. 조리 중 수분 손실, 원재료의 산지·품종, 발효에 따른 성분 변화, 튀김의 유분 흡수율은 시연 배합량과 차이가 날 수 있다. 완제품 실측은 별도다.

원재료 하나라도 해당 성분값이 없으면 음식의 해당 값은 `null`이다. 당류 수치가 있는 음식은 56개, 식이섬유 수치가 있는 음식은 64개다. 멸치볶음과 황태국은 해당 조리 형태의 건조 어류 성분이 미확인이므로 기존 `unverified` 품목으로 남겨 두었다. 식약처의 콩나물 황태국 `D705-324000000-0001`은 다른 레시피의 100 mL 비교 자료로 연결했으며 BAMT 150 g 시연분 계산에 쓰지 않았다. [식약처 통합 식품 영양 표준데이터](https://www.data.go.kr/data/15100064/standard.do) · [기존 비교 자료 상세](DATA_SOURCES.md)

다음 명령은 공식 아카이브의 체크섬과 각 레시피 중량을 검증하고 추정치를 다시 채운다. 같은 아카이브와 레시피에는 같은 결과가 나온다.

```powershell
python scripts/import-meal-components.py .local/usda-sr-legacy.zip
```

## 원재료와 시연 공급

- `ingredients`와 `allergens`는 시연 레시피를 대상으로 한다. 간장의 대두와 밀, 두부와 콩나물의 대두, 참기름의 참깨처럼 복합 재료의 구성도 기록한다.
- `ingredientsComplete`는 시연 레시피 목록의 완전성을 뜻한다. 별도로 알려진 혼입 가능 성분은 `mayContain`에 기록한다. 전 메뉴의 `crossContact`는 `unverified`이며, 실제 공급품의 생산 라인과 포장 표시 확인이 필요하다. [식약처 원재료·알레르기 표시 안내](https://dietary4u.mfds.go.kr/upload/editor/20220531102508677.pdf)
- `spicy`는 시연 레시피에 넣는 고추나 고춧가루를 기준으로 0(기본), 1(약간 매움), 2(매움)로 기록한다. `fried`는 튀김 품목에만 `true`이며, 지방 함량은 제공량으로 계산된 영양값을 사용한다.
- `price`, `estimatedCost`, `stock`는 조합 제약을 재현하기 위한 시연 값이다. 구독료와 실제 생산 가능 수량은 별도다. `supplierId`는 비어 있으며, 강서구·사하구의 시연 배송권역에만 조합을 제공한다.
- `storage`와 `heating`은 완조리 냉장 포장의 설명이다. 실물의 보관온도, 소비기한, 가열 시간은 제조사 표시 확인 후 등록한다.
