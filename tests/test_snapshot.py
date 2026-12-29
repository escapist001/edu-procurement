"""Проверки контракта между публичным срезом ЕИС и браузером."""
import csv
import json
import unittest
from collections import defaultdict
from pathlib import Path

from pipeline.labels import purchase_title

ROOT = Path(__file__).resolve().parents[1]


def read_csv(name):
    with (ROOT / "data" / name).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


class SnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = read_csv("base.csv")
        cls.winners = read_csv("winners.csv")
        cls.orgs = json.loads((ROOT / "data/orgs.json").read_text(encoding="utf-8"))
        payload = json.loads((ROOT / "dashboard/public/rows.json").read_text(encoding="utf-8"))
        cls.rows = {r["n"]: r for r in payload["rows"]}
        cls.suppliers = {s["inn"]: s for s in payload["suppliers"]}

    def test_purchase_numbers_are_unique_and_complete(self):
        self.assertEqual(len(self.base), len(self.rows))
        self.assertEqual(set(self.rows), {r["number"] for r in self.base})

    def test_purchase_titles_match_the_notice_without_highlight_gaps(self):
        self.assertEqual(purchase_title("Поставка учебн ого оборудован ия"), "Поставка учебного оборудования")
        self.assertEqual(purchase_title("Стенд № 17 для школы"), "Стенд № 17 для школы")
        for notice in self.base:
            self.assertEqual(self.rows[notice["number"]]["t"], purchase_title(notice["object"]))

    def test_customer_key_joins_registries_and_keeps_distinct_organisations(self):
        keys_by_org = defaultdict(set)
        for source in self.base:
            org = self.orgs.get(source["org_ref"], {})
            identity = org.get("inn") or source["org_ref"] or source["number"]
            key = self.rows[source["number"]].get("cid")
            self.assertTrue(key, "В строке отсутствует ключ заказчика")
            keys_by_org[identity].add(key)
        self.assertTrue(all(len(keys) == 1 for keys in keys_by_org.values()))
        self.assertEqual(len(set.union(*keys_by_org.values())), len(keys_by_org))

    def test_every_observed_supplier_and_region_is_available_to_filters(self):
        expected = defaultdict(set)
        for win in self.winners:
            if not win["supplier_inn"]:
                continue
            regions = expected[win["supplier_inn"]]
            region = self.rows.get(win["purchase"], {}).get("rg")
            if region:
                regions.add(region)
        self.assertEqual(len(self.suppliers), len(expected))
        self.assertTrue(all(set(self.suppliers[key]["regions"]) == regions
                            for key, regions in expected.items()))


if __name__ == "__main__":
    unittest.main()
