"""Normalize downloaded public snapshots into the service area catalog.

Run from repository root with a directory containing the numbered official CSV
files listed in docs/DATA_SOURCES.md. The optional PDF/CSV source metadata
appears in the output when that original file is available.
"""

import argparse
import csv
from hashlib import file_digest
from io import StringIO
import json
from pathlib import Path


PORTAL = "https://www.data.go.kr/data"
SOURCES = {
    "industrial-busan": ("15088731.csv", f"{PORTAL}/15088731/fileData.do", "부산광역시 산업단지 입주기업", "2026-08-31", "연간", "부산", "이용허락범위 제한 없음"),
    "industrial-kicox": ("15085886.csv", f"{PORTAL}/15085886/fileData.do", "한국산업단지공단 일반산업단지 통계", "2026-06-30", "분기", "전국", "이용허락범위 제한 없음"),
    "food-factories": ("15005387.csv", f"{PORTAL}/15005387/fileData.do", "부산광역시 제조업 공장등록", "2026-06-30", "분기", "부산", "이용허락범위 제한 없음"),
    "tagobus": ("15067528.csv", f"{PORTAL}/15067528/fileData.do", "국토교통부 버스정류장 위치", "2026-11-09", "연간", "전국 TAGO 연계 지자체", "이용허락범위 제한 없음"),
    "ulsanbus": ("15052671.csv", f"{PORTAL}/15052671/fileData.do", "울산광역시 버스 정류소 위치", "2026-05-22", "반기", "울산", "이용허락범위 제한 없음"),
    "food-safety": ("15163536.csv", f"{PORTAL}/15163536/fileData.do", "식품안전국가인증 인증업체현황", "2026-09-06", "연간", "전국", "이용허락범위 제한 없음"),
    "food-retail": ("15006230.csv", f"{PORTAL}/15006230/fileData.do", "부산 강서구 식품접객업소 현황", "2026-09-09", "연간", "부산 강서구", "이용허락범위 제한 없음"),
    "resident-population": ("3033254.csv", f"{PORTAL}/3033254/fileData.do", "행정안전부 행정동별 주민등록 인구증감", "2026-10-31", "월간", "전국", "이용허락범위 제한 없음"),
    "mfds-nutrition": ("nutri-full.csv", f"{PORTAL}/15100064/standard.do", "식약처 통합 식품 영양", "2026-10-29", "매월 병합", "전국", "공식 제공 출처 표시"),
    "labor-southeast": ("economy.pdf", "https://mods.go.kr/boardDownload.es?bid=11802&list_no=445571&seq=4", "동남권 경제적 삶 보고서", "2025년 상반기", "보고서", "전국·동남권", "출처 인용"),
    "commute-southeast": ("commute.pdf", "https://mods.go.kr/boardDownload.es?bid=11802&list_no=445176&seq=3", "동남권 통근이동 현황", "2025년", "격년 조사 비교", "동남권", "출처 인용"),
}

PORTAL_ORIGINAL_FILES = {
    "industrial-busan": "7703270", "industrial-kicox": "7689090", "food-factories": "3670482",
    "tagobus": "7759750", "ulsanbus": "3644754", "food-safety": "7652536",
    "food-retail": "7679496", "resident-population": "7754354", "mfds-nutrition": "7750658",
}

PILOTS = {
    "강서구": ("busan-gangseo", "명지환승센터", "BSB513440000", "11:00",
             (("myeongji", "명지환승센터 인근", "BSB513440000", "06:00", "09:30"),
              ("sinho", "신호마을 인근", "BSB215250201", "06:30", "09:00"))),
    "사하구": ("busan-saha", "하단역", "BSB177710301", "10:00",
             (("hadan", "하단역 인근", "BSB177710301", "06:00", "09:30"),
              ("sinpyeong", "신평역 인근", "BSB177630201", "06:30", "09:00"))),
}

PICKUP_LOCATIONS = {
    "myeongji": ("부산광역시 강서구 명지동 2307-1", "https://gsg.purpleo.kr/article/14817"),
    "sinho": ("부산광역시 강서구 신호일로144번길 62", "https://gsg.purpleo.kr/article/19246"),
    "hadan": ("부산광역시 사하구 낙동남로 1424", "https://gsg.purpleo.kr/article/10154"),
    "sinpyeong": ("부산광역시 사하구 신평동 662", "https://gsg.purpleo.kr/article/10122"),
}


def read_rows(path):
    raw = path.read_bytes()
    for encoding in ("utf-8-sig", "cp949"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError(f"Unsupported CSV encoding: {path.name}")
    reader = csv.DictReader(StringIO(text))
    return [
        {key.strip(): (value or "").strip() for key, value in row.items() if key is not None}
        for row in reader
    ]


def point(lat, lon):
    lat, lon = float(lat), float(lon)
    if not (33 <= lat <= 39 and 124 <= lon <= 133):
        raise ValueError(f"WGS84 coordinates out of scope: {lat}, {lon}")
    return [lat, lon]


def integer(raw):
    normalized = raw.replace(",", "")
    return int(normalized) if normalized.isdigit() else None


def industrial_complexes(bus_rows, national_rows):
    complexes = []
    for row in bus_rows:
        district = row["구군명"]
        name = row["산업단지명"]
        if district not in PILOTS or not any(prefix in name for prefix in (
            "녹산", "미음", "화전", "신평", "국제산업물류도시", "신호"
        )):
            continue
        complexes.append({
            "id": f"industrial-busan-{len(complexes) + 1}",
            "areaId": PILOTS[district][0],
            "region": "부산",
            "district": district,
            "name": name,
            "type": row["산단구분"],
            "tenants": integer(row["입주업체(개사)"]),
            "employees": integer(row["고용인원(명)"]),
            "sourceId": "industrial-busan",
        })
    regional_samples = {
        ("경남", "창원시"): ("gyeongnam", ("창원",)),
        ("경남", "김해시"): ("gyeongnam-gimhae", ("김해", "진례", "대동")),
        ("경남", "거제시"): ("gyeongnam-geoje", ("오비", "덕곡", "모사")),
    }
    for row in national_rows:
        name, district, province = row["단지명"], row["시군"], row["시도"]
        sample = ("ulsan", ("매곡", "중산", "테크노")) if province == "울산" else regional_samples.get((province, district))
        if sample is None or not name.startswith(sample[1]):
            continue
        complexes.append({
            "id": f"industrial-kicox-{len(complexes) + 1}",
            "areaId": sample[0], "region": province, "district": district,
            "name": name, "type": row["유형"], "tenants": integer(row["입주업체(개)"]),
            "employees": None, "sourceId": "industrial-kicox",
        })
    return complexes


def supplier_candidates(rows):
    candidates = []
    for row in rows:
        district = next((name for name in (*PILOTS, "사상구") if name in row["공장대표주소"]), None)
        industry = row["업종명"]
        if not district or not industry.startswith(("도시락류 제조업", "기타 식사용 가공처리 조리식품 제조업")):
            continue
        candidates.append({
            "id": f"factory-busan-{row['순번']}",
            "areaId": PILOTS[district][0] if district in PILOTS else "busan-sasang",
            "name": row["회사명"],
            "district": district,
            "address": row["공장대표주소"],
            "industry": industry,
            "type": industry,
            "candidate": True,
            "status": "candidate",
            "haccp": None,
            "publicHours": None,
            "deliveryAreas": None,
            "sourceId": "food-factories",
        })
    return candidates


def make_areas(stops, ul_stops, complexes, resident_rows):
    def stop_position(stop_id):
        stop = stops[stop_id]
        return point(stop["위도"], stop["경도"])

    areas = []
    for district, (area_id, area_point_name, stop_id, close, pickup_specs) in PILOTS.items():
        districts = [
            row for row in resident_rows if row["시도명"] == "부산광역시" and row["시군구명"] == district
        ]
        residents = [
            {"name": row["읍면동명"], "registered": integer(row["전체 당월인구수"])}
            for row in districts if row["읍면동명"]
        ]
        source_ids = ["industrial-busan", "food-factories", "tagobus"]
        if residents:
            source_ids.append("resident-population")
        areas.append({
            "id": area_id, "name": f"부산 {district}", "region": "부산", "district": district,
            "eligible": any(complex["areaId"] == area_id for complex in complexes),
            "coordinate": stop_position(stop_id), "coordinateLabel": area_point_name,
            "window": {"start": "05:00", "end": close},
            "preWindow": {"start": "16:00", "end": "20:00"},
            "lateWindow": {"start": "20:00", "end": "00:30"},
            "windowPolicy": "simulation",
            "sourceIds": source_ids,
            "residents": residents,
            "pickups": [
                {"id": pickup_id, "name": name, "coordinate": stop_position(pickup_stop),
                 "stopId": pickup_stop, "sourceId": "tagobus", "candidate": True,
                 "status": "candidate", "address": PICKUP_LOCATIONS[pickup_id][0],
                 "addressSourceUrl": PICKUP_LOCATIONS[pickup_id][1], "addressType": "stop-reference",
                 "instructions": "정류장 표지 기준 시연 후보지예요. 현장 수령은 아직 운영하지 않아요.",
                 "window": {"start": opens, "end": closes}, "windowPolicy": "simulation"}
                for pickup_id, name, pickup_stop, opens, closes in pickup_specs
            ],
        })
    comparison = [
        ("busan-sasang", "부산 사상구", "부산", "사상구", stop_position("BSB514170000"), "서부시외버스터미널(사상역)", ["tagobus", "food-factories"]),
        ("gyeongnam", "경남 창원", "경남", "창원시", stop_position("CWB379000701"), "경남도청", ["tagobus", "industrial-kicox"]),
        ("gyeongnam-gimhae", "경남 김해", "경남", "김해시", stop_position("GHB151"), "김해시청", ["tagobus", "industrial-kicox"]),
        ("gyeongnam-geoje", "경남 거제", "경남", "거제시", stop_position("GJB410"), "거제시청", ["tagobus", "industrial-kicox"]),
    ]
    ul_stop = next((row for row in ul_stops if row["서비스아이디"] == "31109"), None)
    ul_point = point(ul_stop["위도"], ul_stop["경도"]) if ul_stop else None
    comparison.insert(1, ("ulsan", "울산", "울산", "남구", ul_point,
                          ul_stop["정류장명"] if ul_stop else None,
                          ["industrial-kicox"] + (["ulsanbus"] if ul_stop else [])))
    for area_id, name, region, district, coordinate, label, source_ids in comparison:
        areas.append({
            "id": area_id, "name": name, "region": region, "district": district,
            "eligible": False, "coordinate": coordinate, "coordinateLabel": label,
            "window": None, "pickups": [], "sourceIds": source_ids,
        })
    return areas


def read_nutrition_references(path):
    wanted = {"D705-324000000-0001", "D314-640080000-0001", "P123-213020300-0651"}
    fields = {
        "kcal": "에너지(kcal)", "carbs": "탄수화물(g)", "protein": "단백질(g)",
        "fat": "지방(g)", "sugar": "당류(g)", "sodium": "나트륨(mg)",
    }
    selected, count = [], 0
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        for row in rows:
            count += 1
            if row["식품코드"] not in wanted or row["데이터기준일자"] != "2026-10-29":
                continue
            selected.append({
                "code": row["식품코드"], "name": row["식품명"], "basis": row["영양성분함량기준량"],
                "referenceSize": row["식품중량"], "sourceId": "mfds-nutrition", "asOf": row["데이터기준일자"],
                "supplier": row["제조사명"] or None,
                "nutrition": {key: float(row[label]) if row[label] else None for key, label in fields.items()},
            })
            wanted.remove(row["식품코드"])
    return selected, count, rows.fieldnames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Directory containing the numbered original CSVs")
    parser.add_argument("--output", type=Path, default=Path("data/regions.json"))
    args = parser.parse_args()
    snapshots, sources, nutrition_references = {}, [], []
    for source_id, (filename, url, title, as_of, cadence, coverage, license_text) in SOURCES.items():
        path = args.input / filename
        if not path.is_file():
            continue
        with path.open("rb") as file:
            digest = file_digest(file, "sha256").hexdigest()
        source = {
            "id": source_id, "name": title, "title": title, "url": url, "asOf": as_of,
            "cadence": cadence, "coverage": coverage, "license": license_text,
            "bytes": path.stat().st_size, "sha256": digest, "status": "downloaded",
        }
        if source_id in PORTAL_ORIGINAL_FILES:
            file_id = PORTAL_ORIGINAL_FILES[source_id].zfill(15)
            source["downloadUrl"] = f"https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_{file_id}&fileDetailSn=1"
        if source_id == "mfds-nutrition":
            nutrition_references, source["rowCount"], source["fields"] = read_nutrition_references(path)
        elif path.suffix == ".csv":
            snapshots[source_id] = read_rows(path)
            source["rowCount"] = len(snapshots[source_id])
            source["fields"] = list(snapshots[source_id][0])
        sources.append(source)

    complexes = industrial_complexes(snapshots["industrial-busan"], snapshots["industrial-kicox"])
    areas = make_areas(
        {row["정류장번호"]: row for row in snapshots["tagobus"]}, snapshots.get("ulsanbus", []), complexes,
        snapshots.get("resident-population", []),
    )
    catalog = {
        "areas": areas, "complexes": complexes, "suppliers": supplier_candidates(snapshots["food-factories"]),
        "sources": sources,
        "nutritionReferences": nutrition_references,
        "about": {"policy": "시연용 배송 가능 권역·시간대", "pickup": "실제 정류장 위치 인근 설치 후보", "coordinate": "WGS84"},
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {len(areas)} areas, {len(complexes)} complexes and {len(catalog['suppliers'])} supplier candidates")


if __name__ == "__main__":
    main()
