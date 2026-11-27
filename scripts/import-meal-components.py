"""Refresh food estimates from the pinned USDA SR Legacy CSV archive."""

import argparse
import csv
import hashlib
import io
import json
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from zipfile import ZipFile


NUTRIENTS = {
    "kcal": "1008",
    "carbs": "1005",
    "protein": "1003",
    "fat": "1004",
    "sugar": "2000",
    "sodium": "1093",
    "fiber": "1079",
}
ARCHIVE_SHA256 = "b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0"
CATALOG = Path(__file__).resolve().parents[1] / "data" / "foods.json"


def csv_rows(bundle, name):
    member = next(entry for entry in bundle.namelist() if entry.endswith(f"/{name}.csv"))
    with bundle.open(member) as source, io.TextIOWrapper(source, encoding="utf-8-sig") as reader:
        yield from csv.DictReader(reader)


def load_references(archive, record_ids):
    with ZipFile(archive) as bundle:
        names = {
            int(row["fdc_id"]): row["description"]
            for row in csv_rows(bundle, "food")
            if int(row["fdc_id"]) in record_ids
        }
        if record_ids - names.keys():
            raise ValueError(f"Unknown USDA record IDs: {sorted(record_ids - names.keys())}")
        reference = {record_id: {} for record_id in names}
        nutrient_ids = set(NUTRIENTS.values())
        for row in csv_rows(bundle, "food_nutrient"):
            values = reference.get(int(row["fdc_id"]))
            field = row["nutrient_id"]
            if values is None or field not in nutrient_ids or not row["amount"]:
                continue
            if field in values:
                raise ValueError(f"Duplicate value for {row['fdc_id']}, nutrient {field}")
            values[field] = Decimal(row["amount"])
    return names, reference


def serving_estimate(records, reference):
    totals = {}
    for field, nutrient_id in NUTRIENTS.items():
        amounts = []
        for record in records:
            amount = reference.get(record["fdcId"], {}).get(nutrient_id)
            if amount is None:
                totals[field] = None
                break
            amounts.append(amount * Decimal(str(record["grams"])) / 100)
        else:
            total = sum(amounts, start=Decimal(0))
            totals[field] = float(total.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    return totals


def validate_recipes(catalog):
    ids = set()
    for item in catalog:
        food_id = item["id"]
        if food_id in ids:
            raise ValueError(f"Duplicate food ID: {food_id}")
        ids.add(food_id)
        if item["category"] not in {"rice", "main", "side", "soup"}:
            raise ValueError(f"{food_id}: invalid food category")
        if item["spicy"] not in (0, 1, 2) or type(item["fried"]) is not bool:
            raise ValueError(f"{food_id}: invalid cooking attributes")
        records = item["source"]["records"]
        if not records or any(record["grams"] <= 0 for record in records):
            raise ValueError(f"{food_id}: recipe requires positive component weights")
        weight = sum(Decimal(str(record["grams"])) for record in records)
        if weight != Decimal(str(item["servingGrams"])):
            raise ValueError(f"{food_id}: recipe weights do not sum to the serving weight")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with args.archive.open("rb") as archive_file:
        digest = hashlib.file_digest(archive_file, "sha256").hexdigest()
    if digest != ARCHIVE_SHA256:
        parser.error("The USDA archive SHA-256 does not match the pinned source.")

    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    validate_recipes(catalog)
    record_ids = {
        record["fdcId"]
        for item in catalog
        for record in item["source"]["records"]
        if record["fdcId"] is not None
    }
    names, reference = load_references(args.archive, record_ids)
    for item in catalog:
        records = item["source"]["records"]
        for record in records:
            if record["fdcId"] is not None:
                record["description"] = names[record["fdcId"]]
        item["nutrition"] = serving_estimate(records, reference)
        item["nutritionConfidence"] = (
            "unverified" if item["nutrition"]["kcal"] is None else "ingredient-estimate"
        )
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8", newline="\n")
    print(f"Updated {len(catalog)} foods from {len(record_ids)} pinned USDA records.")


if __name__ == "__main__":
    main()
