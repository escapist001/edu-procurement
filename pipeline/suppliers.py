"""Расчёт показателей поставщиков по реестру контрактов и связанным закупкам."""
import bisect
import re
import statistics as st
from collections import defaultdict

from .labels import short_customer


def short_supplier(name: str) -> str:
    n = name.split(" (")[0]            # убираем дубль-краткое в скобках
    for junk, rep in [("ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО", "ПАО"),
                      ("ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ", "ООО"),
                      ("АКЦИОНЕРНОЕ ОБЩЕСТВО", "АО"),
                      ("ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ", "ИП")]:
        n = n.replace(junk, rep)
    return " ".join(n.split())[:46].strip()


DATE_ORD = re.compile(r"(\d{2})\.(\d{2})\.(\d{4})")


def date_ord(s: str) -> int:
    m = DATE_ORD.search(s or "")
    if not m:
        return 0
    d, mo, y = map(int, m.groups())
    return y * 372 + mo * 31 + d       # грубый порядковый ключ, годится для сравнения


def pct_rank(sorted_vals: list, v: float) -> float:
    """Перцентильный ранг значения 0..100 (для осей розы)."""
    n = len(sorted_vals)
    if n <= 1:
        return 50.0
    return bisect.bisect_left(sorted_vals, v) / (n - 1) * 100


def build_suppliers(base_rows: list, wins: list) -> list:
    """Фильтр региона применяется в браузере, поэтому сохраняем всех поставщиков."""
    if not wins:
        return []

    # база по номеру закупки: чистый регион + НМЦК (для снижения)
    base_by_num = {r["n"]: r for r in base_rows}

    now = max((date_ord(w["date"]) for w in wins), default=0)
    year = 372

    by_inn: dict[str, dict] = {}
    for w in wins:
        inn = w["supplier_inn"]
        g = by_inn.setdefault(inn, {
            "inn": inn, "name": short_supplier(w["supplier"]),
            "status": w.get("supplier_status", "иной"),
            "contracts": 0, "sum": 0.0, "cust": defaultdict(float),
            "labels": {}, "regions": defaultdict(int), "drops": [], "recent": 0, "prev": 0,
        })
        price = float(w["price"]) if w["price"] else 0.0
        g["contracts"] += 1
        g["sum"] += price
        # регион и снижение — из связанной закупки base
        b = base_by_num.get(w["purchase"])
        if w["customer"] or b:
            # В несвязанном контракте есть только полное имя из реестра.
            customer = b["cid"] if b else "name:" + w["customer"]
            g["cust"][customer] += price
            g["labels"][customer] = b["c"] if b else short_customer(w["customer"])
        if b and b.get("rg"):
            g["regions"][b["rg"]] += 1
        if b and b.get("p") is not None and price > 0:
            nmck = b["p"]
            if nmck and nmck >= price:
                g["drops"].append((nmck - price) / nmck * 100)
        d = date_ord(w["date"])
        if d and now - d <= year:
            g["recent"] += 1
        elif d and now - d <= 2 * year:
            g["prev"] += 1

    sups = []
    for g in by_inn.values():
        sum_ = g["sum"] or 1
        cust_sorted = sorted(g["cust"].items(), key=lambda kv: -kv[1])
        top1_share = cust_sorted[0][1] / sum_ if cust_sorted else 0
        regs = sorted(g["regions"].items(), key=lambda kv: -kv[1])
        reg_count = len(regs)
        home_share = (regs[0][1] / sum(g["regions"].values())) if regs else 0
        drop_med = round(st.median(g["drops"]), 1) if g["drops"] else None
        sups.append({
            "inn": g["inn"], "name": g["name"], "status": g["status"],
            "contracts": g["contracts"], "sum": round(g["sum"]),
            "customers": [{"id": c, "name": g["labels"][c], "sum": round(s2), "share": round(s2 / sum_ * 100)}
                          for c, s2 in cust_sorted[:5]],
            "top1_share": round(top1_share * 100),
            "regions": [r for r, _ in regs], "region_count": reg_count,
            "home_share": round(home_share * 100),
            "drop_median": drop_med, "drop_n": len(g["drops"]),
            "recent": g["recent"], "prev": g["prev"],
        })

    return rank_profiles(sups)


def rank_profiles(sups):
    """Все перцентили считаются до выбора региона, по одной шкале для всей выборки."""
    def col(key):
        return sorted(s[key] for s in sups if s[key] is not None)
    sums = col("sum")
    tempos = col("recent")
    reaches = col("region_count")
    entrs = col("top1_share")
    drops_all = sorted(s["drop_median"] for s in sups if s["drop_median"] is not None)
    p90_sum = sums[int(len(sums) * 0.9)] if sums else 0

    for s in sups:
        axV = pct_rank(sums, s["sum"])
        axT = pct_rank(tempos, s["recent"])
        axR = pct_rank(reaches, s["region_count"])
        axE = pct_rank(entrs, s["top1_share"])
        axP = pct_rank(drops_all, s["drop_median"]) if s["drop_median"] is not None else 50
        s["axes"] = {"price": round(axP), "volume": round(axV), "tempo": round(axT),
                     "reach": round(axR), "entrench": round(axE)}
        # уверенность в оценке растёт с числом контрактов — один контракт не «топ-угроза»
        conf = min(1.0, s["contracts"] / 4)
        s["threat"] = round((0.30 * axV + 0.25 * axT + 0.25 * axP + 0.20 * axR) * conf)
        s["rising"] = s["prev"] > 0 and s["recent"] >= s["prev"] * 1.5
        # архетип (сверху вниз, взаимоисключающие). Мало контрактов → спорадик, не «инсайдер».
        dm = s["drop_median"]
        n = s["contracts"]
        if n < 3:
            s["type"] = "sporadic"
        elif dm is not None and dm >= 15 and n >= 5:
            s["type"] = "damper"
        elif s["top1_share"] >= 60 and (dm is None or dm < 5) and n >= 4:
            s["type"] = "insider"
        elif s["region_count"] >= 8 and s["sum"] >= p90_sum:
            s["type"] = "giant"
        elif s["region_count"] <= 2 and s["home_share"] >= 80:
            s["type"] = "entrencher"
        else:
            s["type"] = "sporadic"

    return sorted(sups, key=lambda s: (-s["threat"], -s["sum"], s["inn"]))
