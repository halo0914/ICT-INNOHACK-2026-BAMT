"""Extend BAMT with screened MFDS 100 g dish records and public-menu references."""
import argparse
import json
import re
from collections import defaultdict
from pathlib import Path


CATALOG = Path(__file__).resolve().parents[1] / "data" / "foods.json"
SOURCE = "https://www.data.go.kr/data/15100070/standard.do"
NUTRIENTS = {
    "kcal": "ENERC", "carbs": "CHOCDF", "protein": "PROT", "fat": "FATCE",
    "sugar": "SUGAR", "sodium": "NAT", "fiber": "FIBTG",
}
GROUPS = {
    "staple": ("rice", 130, 1000, 410, """
        귀리밥 수수밥 차조밥 찰밥 연잎밥 곤드레나물밥 누룽지 콩나물밥
        쌀죽(흰죽) 현미죽 율무죽 채소죽 팥죽 옥수수 감자
    """),
    "meat": ("main", 105, 2800, 1300, """
        갈매기살구이 갈비구이_돼지고기 갈비구이_소고기 갈비찜_소고기 돼지갈비찜 돼지등갈비찜
        닭찜 닭구이 닭갈비 닭조림 닭볶음탕 치킨데리야끼 치킨가스 닭다리튀김
        동파육 돼지불고기 돼지고기볶음(제육볶음) 떡갈비 삼겹살구이 사태찜 소고기산적 소고기볶음
        미트볼조림 장조림 오리불고기 훈제오리 함박스테이크 탕수육 수육 족발 돈가스 완자전
    """),
    "seafood": ("main", 100, 2800, 1300, """
        가오리콩나물찜 가자미조림 갈치구이 갈치조림_무 고등어조림 꽁치조림 대구찜 동태찜 동태전
        삼치구이 임연수구이 장어구이 조기구이 참치구이 코다리조림 황태구이 새우구이 새우전
        꼬막찜 낙지볶음 오징어볶음 오징어순대 주꾸미볶음 병어조림 장어탕 해물찜
    """),
    "soy-egg": ("main", 95, 2100, 900, """
        달걀찜 달걀부침(달걀후라이) 스크램블드에그 수란 두부부침 두부전 두부조림 두부김치 마파두부
    """),
    "vegetable-side": ("side", 45, 650, 290, """
        가지전 가지찜 가죽나물무침 깻잎찜 고구마줄기나물 고사리나물무침 고춧잎나물무침
        깍두기 깻잎나물 냉이나물 노각무침 다시마무침 달래무침 더덕무침 도라지나물무침
        돌나물무침 두릅무침 마늘쫑볶음 머위대나물무침 무나물무침 무말랭이무침 무생채
        미나리나물 미역줄기볶음 배추겉절이 배추나물 방풍나물무침 부추무침 비름나물무침
        브로콜리볶음 상추겉절이 세발나물무침 시래기나물무침 쑥갓나물무침 애호박볶음
        열무나물 오이소박이 우거지나물무침 유채나물 참나물 취나물_무침 토란대나물무침
        톳나물무침 파래무침 호박오가리나물무침 우엉조림 죽순볶음 물김치 김구이
    """),
    "soup-stew": ("soup", 145, 1200, 550, """
        갈비탕 감자국 게국지 곰탕 굴국 김치찌개 달걀국 닭곰탕 동태찌개 된장찌개 매생이국
        오이냉국 오징어국 재첩국 전복탕 청국장찌개 콩비지찌개 토란국 육개장 홍합탕
        부대찌개 순두부찌개 어묵국(어묵탕) 뼈해장국 버섯전골
    """),
    "other": ("side", 45, 650, 290, """
        고구마맛탕 김말이튀김 다시마튀각 메밀전 맛살전 감자전 고구마전 부추전 호박전
        김치전 녹두빈대떡 채소전 잡채 탕평채 단무지무침 어묵볶음 검정콩조림 콩조림(콩자반) 오징어채볶음
    """),
}
MENU_SOURCES = {
    "busan-sasang": (
        "부산 사상구청 식단표, 2026-02-23 주",
        "https://www.sasang.go.kr/board/view.sasang?boardId=BBS_0000001&dataSid=557021&menuCd=DOM_000000104008001000&startPage=1",
        "귀리밥 무생채 돼지고기볶음(제육볶음) 돈가스",
    ),
    "pnu": (
        "부산대학교 캠퍼스별 식단",
        "https://www.pusan.ac.kr/kor/CMS/MenuMgr/menuListOnBuilding.do?building_gb=R004&mCode=MN202&restaurant_code=PH002",
        "삼겹살구이 함박스테이크",
    ),
    "pnu-today": ("부산대학교 스마트캠퍼스 식단", "https://m.pusan.ac.kr/ko/meals", "떡갈비 무말랭이무침"),
    "gnu": (
        "경상국립대학교 가좌캠퍼스 주간 식단",
        "https://www.gnu.ac.kr/main/ad/fm/foodmenu/selectFoodMenuView.do?mi=1354",
        "무생채 깍두기",
    ),
    "uc": (
        "울산과학대학교 교내 식당",
        "https://www.uc.ac.kr/kr/CMS/DietMenuMgr/listByWeek.do?mCode=MN187",
        "깍두기 돼지불고기 어묵국(어묵탕) 돈가스",
    ),
    "ysu": (
        "영산대학교 양산 학생식당 주간 메뉴",
        "https://aig.ysu.ac.kr/kor/CMS/DietMenuMgr/list.do?itemcode1=CDE_000030&mCode=MN192",
        "고구마맛탕 마파두부 순두부찌개 부대찌개",
    ),
    "molit": (
        "국토교통인재개발원 주간 식단",
        "https://edu.molit.go.kr/klodisfr/front/diet/dietBeforeNewList",
        "어묵국(어묵탕)",
    ),
    "gangnam": (
        "서울 강남구 구내식당, 2026-08-03 주",
        "https://health.gangnam.go.kr/web/community/diet/view.do?weekStart=2026-08-03",
        "깍두기 우엉조림 배추나물 어묵국(어묵탕) 돈가스",
    ),
    "ulsan-childcare": (
        "울산 어린이급식관리지원센터 식단 예시",
        "https://ulsan.childcare.go.kr/ccef/community/common/DownloadBoardFile.jsp?ATCHMNFLSEQ=5&BBSGB=42&BID=418530",
        "감자국 두부조림 돼지불고기",
    ),
    "public-sourcing": (
        "나라장터 급식 공개 제안서 식단 사례",
        "https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=R26BK01500282&bidPbancOrd=000&fileSeq=2&fileType=&prcmBsneSeCd=03",
        "갈비구이_소고기 삼치구이 잡채 애호박볶음 어묵국(어묵탕)",
    ),
}
METHODS = {
    "밥류": "취반", "찜류": "찜", "구이류": "구이", "나물·숙채류": "나물",
    "생채·무침류": "무침", "국 및 탕류": "끓임", "찌개 및 전골류": "끓임", "전·적 및 부침류": "부침",
    "튀김류": "튀김", "김치류": "발효", "조림류": "조림", "볶음류": "볶음", "죽 및 스프류": "끓임",
}
DECLARED_INGREDIENTS = {
    "갈치": "갈치", "고등어": "고등어", "가오리": "가오리", "가자미": "가자미", "대구": "대구",
    "동태": "명태", "임연수": "임연수", "황태": "명태", "코다리": "명태", "조기": "조기",
    "연체": "연체류", "오징어": "오징어", "주꾸미": "주꾸미", "낙지": "낙지", "굴": "굴",
    "새우": "새우", "어묵": "생선", "달걀": "달걀", "두부": "대두", "마파두부": "대두",
    "소고기": "소고기", "돼지": "돼지고기", "닭": "닭고기", "메밀": "메밀",
}


def numeric(value):
    return float(value) if isinstance(value, str) and re.fullmatch(r"\d+(\.\d+)?", value) else None


def available_rows(paths):
    by_name = defaultdict(list)
    for path in paths:
        for row in json.loads(path.read_text(encoding="utf-8-sig")):
            if (row.get("NUT_CON_SRTR_QUA") != "100g" or row.get("REST_NM") not in ("", "해당없음")
                    or row.get("FOOD_ORIGIN_CD") not in ("1", "2", "3")
                    or any(numeric(row.get(key)) is None for key in ("ENERC", "PROT", "CHOCDF", "FATCE", "NAT"))):
                continue
            name = row["FOOD_NM"]
            by_name[name].append(row)
            simplified = name.split("_")[0]
            if simplified != name:
                by_name[simplified].append(row)
    return by_name


def choose_row(options, target):
    return min(options, key=lambda r: (
        r["FOOD_NM"] != target, r["DATA_PROD_NM"] != "분석",
        not r.get("FIBTG"), not r.get("SUGAR"), r["FOOD_CD"],
    ))


def make_food(row, target, group, category, grams, price, cost):
    name = target.replace("_", " ")
    known = sorted({label for token, label in DECLARED_INGREDIENTS.items() if token in name})
    per100 = {field: numeric(row.get(key)) for field, key in NUTRIENTS.items()}
    method = METHODS.get(row["FOOD_LV3_NM"], row["FOOD_LV3_NM"])
    spicy = int(bool(re.search("매운|고추|김치|낙지볶음|오징어볶음|주꾸미볶음|제육|닭갈비|육개장|닭볶음탕|부대찌개|짬뽕|마파두부", name)))
    fried = method == "튀김"
    return {
        "id": "mfds-" + row["FOOD_CD"].lower(), "name": name, "category": category, "catalogGroup": group,
        "description": "식약처 공개 음식 자료를 참고한 시연 구성품입니다.",
        "image": None, "ingredients": known, "mainIngredients": known, "allergens": known, "mayContain": [],
        "ingredientsComplete": False, "crossContact": "unverified", "servingGrams": grams,
        "nutrition": {key: round(value * grams / 100, 1) if value is not None else None for key, value in per100.items()},
        "nutritionPer100g": per100, "nutritionBasis": "식약처 음식 표준데이터의 100 g 참고값. 밤티 완제품 측정값은 없음.",
        "nutritionConfidence": "mfds-analysis" if row["DATA_PROD_NM"] == "분석" else "mfds-reference",
        "price": price, "estimatedCost": cost, "stock": 120, "available": True, "areaIds": ["busan-gangseo", "busan-saha"],
        "pricingBasis": "시연 단가 및 원가", "supplyBasis": "시연용 재고. 공급 계약 없음.", "supplierId": None,
        "readyToEat": True, "storage": "냉장 포장 시연 품목. 실물의 보관 조건은 제품 표시를 확인하세요.",
        "heating": "완조리 시연 품목. 실물의 가열 방법은 제품 표시를 확인하세요.",
        "cookingMethod": method, "spicy": spicy, "seasoningKnown": False, "fried": fried,
        "source": {
            "name": "식품의약품안전처 전국통합식품영양성분정보(음식)", "url": SOURCE,
            "recordId": row["FOOD_CD"], "recordName": row["FOOD_NM"], "basis": "100 g",
            "edition": row.get("CRTR_YMD"), "created": row.get("CRT_YMD"), "method": row["DATA_PROD_NM"],
            "ingredientStatus": "메뉴 이름에서 알 수 있는 일부 표시만 있음. 전체 원재료와 교차접촉 미확인.",
        },
        "menuReferences": [
            {"name": title, "url": url, "basis": "같은 메뉴 또는 같은 조리 계열 참고"}
            for title, url, entries in MENU_SOURCES.values() if target in entries.split()
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pages", type=Path, nargs="+", help="공공데이터포털 JSON 다운로드 페이지 파일")
    args = parser.parse_args()
    catalog = [item for item in json.loads(CATALOG.read_text(encoding="utf-8")) if not item["id"].startswith("mfds-")]
    by_name = available_rows(args.pages)
    ids = {item["id"] for item in catalog}
    names = {item["name"].replace(" ", "") for item in catalog}
    for group, (category, weight, price, cost, titles) in GROUPS.items():
        for name in titles.split():
            if name.replace("_", "").replace(" ", "") in names:
                continue
            if not by_name.get(name):
                print("Unmatched:", name)
                continue
            food = make_food(choose_row(by_name[name], name), name, group, category, weight, price, cost)
            if food["id"] not in ids:
                ids.add(food["id"])
                names.add(food["name"].replace(" ", ""))
                catalog.append(food)
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("Catalog:", len(catalog))


if __name__ == "__main__":
    main()
