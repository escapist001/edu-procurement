"""Собирает входной JSON дашборда из сохранённых в data/ файлов, без сетевых запросов."""
import argparse
import csv
import json
from pathlib import Path

from .labels import purchase_title, short_customer, short_method
from .suppliers import build_suppliers, short_supplier

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUTPUT = ROOT / "dashboard/public/rows.json"


def read_csv(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def month_of(posted):
    if not posted:
        return None
    _, month, year = posted.split(".")
    return f"{year}-{int(month):02d}"


def make_payload(data_dir):
    orgs = json.loads((data_dir / "orgs.json").read_text(encoding="utf-8"))
    outcomes = {r["number"]: r for r in read_csv(data_dir / "outcomes.csv")
                if r["has_result"] == "1" and r["drop_pct"]}
    winners_path = data_dir / "winners.csv"
    winners = read_csv(winners_path) if winners_path.exists() else []
    supplier_by_purchase = {w["purchase"]: short_supplier(w["supplier"]) for w in winners
                            if w["purchase"] and w["supplier"]}
    rows = []
    for source in read_csv(data_dir / "base.csv"):
        org = orgs.get(source["org_ref"], {})
        outcome = outcomes.get(source["number"], {})
        region = org.get("region")
        # ИНН объединяет коды одной организации в двух реестрах. При отсутствии
        # обоих реквизитов отдельный лот безопаснее объединения по короткому названию.
        customer_id = ("inn:" + org["inn"] if org.get("inn") else
                       source["org_ref"] or "lot:" + source["number"])
        rows.append({
            "n": source["number"],
            "t": purchase_title(source["object"]),
            "law": "44" if source["law"] == "44-ФЗ" else "223",
            "mt": short_method(source["method"]),
            "p": int(float(source["nmck"])) if source["nmck"] else None,
            "fp": int(float(outcome["final_price"])) if outcome.get("final_price") else None,
            "dp": round(float(outcome["drop_pct"]), 1) if outcome else None,
            "rg": None if region == "Не определён" else region,
            "mo": month_of(source["posted"]),
            "st": source["stage"],
            "cid": customer_id,
            "c": short_customer(source["customer"]) or source["customer"],
            "sup": supplier_by_purchase.get(source["number"]),
        })
    months = sorted({r["mo"] for r in rows if r["mo"]})
    with_outcome = sum(r["dp"] is not None for r in rows)
    return {
        "source": f"ЕИС zakupki.gov.ru · 44-ФЗ + 223-ФЗ · учебное оборудование · "
                  f"{len(rows)} закупок · снижение цены по {with_outcome} торгам",
        "generated_period": [months[0], months[-1]] if months else ["", ""],
        "rows": rows,
        "suppliers": build_suppliers(rows, [w for w in winners if w["supplier_inn"]]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    payload = make_payload(DATA)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"Закупок: {len(payload['rows'])}. Поставщиков: {len(payload['suppliers'])}.")


if __name__ == "__main__":
    main()
