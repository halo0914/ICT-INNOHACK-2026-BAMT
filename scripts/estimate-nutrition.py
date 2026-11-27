"""Recompute demo recipe estimates from the official USDA SR Legacy CSV ZIP."""

import argparse
import csv
import io
import json
from pathlib import Path
from zipfile import ZipFile


FDC = {
    "chicken": 171477, "tofu": 172475, "rice": 169704, "broccoli": 169967,
    "salmon": 175168, "carrot": 170394, "beef": 174693,
    "oats": 173905, "seed": 170556,
}
NUTRIENTS = {
    "kcal": 1008, "carbs": 1005, "protein": 1003, "fat": 1004, "sugar": 2000, "sodium": 1093,
}
USDA_URL = "https://fdc.nal.usda.gov/download-datasets/"
MENU = Path(__file__).resolve().parents[1] / "data" / "meals.json"


def tabular(bundle, name):
    target = next(entry for entry in bundle.namelist() if entry.endswith(f"/{name}.csv"))
    with bundle.open(target) as file, io.TextIOWrapper(file, encoding="utf-8-sig") as source:
        yield from csv.DictReader(source)


def update_menu(archive, menu):
    with ZipFile(archive) as bundle:
        lookup = {numeric: name for name, numeric in FDC.items()}
        foods = {int(row["fdc_id"]): row["description"] for row in tabular(bundle, "food")
                 if int(row["fdc_id"]) in lookup}
        composition = {name: {} for name in FDC}
        for row in tabular(bundle, "food_nutrient"):
            ingredient = lookup.get(int(row["fdc_id"]))
            nutrient = int(row["nutrient_id"])
            if ingredient and nutrient in NUTRIENTS.values() and row["amount"]:
                composition[ingredient][nutrient] = float(row["amount"])

    for meal in menu:
        recipe = meal.get("recipe")
        if not recipe or any(ingredient not in composition for ingredient in recipe):
            continue
        for field, code in NUTRIENTS.items():
            if all(code in composition[ingredient] for ingredient in recipe):
                estimate = sum(composition[ingredient][code] * weight / 100
                               for ingredient, weight in recipe.items())
                meal["nutrition"][field] = round(estimate, 1)
        meal["nutritionBasis"] = "USDA 원재료 자료와 시연 중량으로 계산한 추정값 · 실제 제품 라벨 확인 전"
        meal["nutritionReference"] = {
            "url": USDA_URL, "dataset": "USDA FoodData Central SR Legacy", "asOf": "2018-04",
            "method": "원재료별 100g 기준 성분 × 레시피 중량 / 100의 합",
            "records": [{"fdcId": FDC[key], "food": foods[FDC[key]], "grams": amount}
                        for key, amount in recipe.items()],
        }
        meal["source"] = meal["nutritionBasis"]
    return menu


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("official_zip", type=Path)
    args = cli.parse_args()
    meals = update_menu(args.official_zip, json.loads(MENU.read_text(encoding="utf-8")))
    MENU.write_text(json.dumps(meals, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{sum(bool(meal.get('nutritionReference')) for meal in meals)} recipe estimates")
