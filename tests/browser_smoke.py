"""Проверка опубликованной сборки в локальном Chromium, без внешних запросов."""
import argparse
import csv
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *args):
        pass


def check_register(page, rows):
    trigger = page.locator(".reg-trigger")
    dialog = page.get_by_role("dialog", name="Реестр закупок")
    first = next(r for r in rows if r["fp"] is not None and r["rg"] and "робототех" in r["t"].lower())
    second = next(r for r in rows if r["fp"] is None and r["rg"] and r["rg"] != first["rg"])
    search = dialog.get_by_role("searchbox")
    field = page.get_by_role("combobox", name="Регион")
    page.set_viewport_size({"width": 390, "height": 844})
    field.fill(first["rg"])
    trigger.click()
    dialog.get_by_role("checkbox", name="С ценой победителя").check()
    search.fill("робототех " + first["n"])
    check = dialog.get_by_role("checkbox", name="Закупка " + first["n"])
    check.press("Space")
    expect(check).to_be_checked()
    page.keyboard.press("Escape")
    # В поле поиска Escape сначала очищает запрос, если фокус остался в нём.
    expect(dialog).not_to_be_visible()
    expect(trigger).to_be_focused()
    field.fill(second["rg"])
    trigger.click()
    search.fill(second["n"])
    dialog.get_by_role("checkbox", name="Закупка " + second["n"]).check()
    page.reload()
    trigger.click()
    dialog.get_by_role("button", name="Подборка 2").click()
    expect(dialog.locator(".reg-item")).to_have_count(2)
    expect(dialog.locator(".reg-total")).to_contain_text("1 из 2")
    assert dialog.evaluate("d => d.scrollWidth === d.clientWidth")
    search.fill(first["n"])
    expect(dialog.locator(".reg-item")).to_have_count(1)
    with page.expect_download() as downloaded:
        dialog.get_by_role("button", name="Скачать CSV").click()
    with open(downloaded.value.path(), encoding="utf-8-sig", newline="") as file:
        data = {r["number"]: r for r in csv.DictReader(file, delimiter=";")}
    assert set(data) == {first["n"], second["n"]}
    assert data[first["n"]]["object"] == first["t"]
    assert int(data[first["n"]]["winner_price_rub"]) == first["fp"]
    assert data[second["n"]]["winner_price_rub"] == ""
    dialog.get_by_role("button", name="Очистить").click()
    dialog.get_by_role("button", name="Отмена").click()
    expect(dialog.get_by_role("button", name="Подборка 2")).to_be_visible()
    dialog.get_by_role("button", name="Очистить").click()
    dialog.get_by_role("button", name="Убрать все отметки").click()
    expect(dialog.get_by_role("button", name="Скачать CSV")).to_be_disabled()
    dialog.get_by_role("button", name="Закрыть реестр").click()


def check_page(page, url, rows):
    errors = []
    page.on("pageerror", lambda exc: errors.append(type(exc).__name__))
    page.route("**/*", lambda route: route.continue_()
               if urlsplit(route.request.url).hostname == "127.0.0.1" else route.abort())
    page.goto(url)
    page.evaluate("document.fonts.ready")
    expect(page.get_by_role("heading", level=1).first).to_be_visible()
    expect(page.locator("svg .map-label").first).to_be_visible()
    field = page.get_by_role("combobox", name="Регион")
    toggle = page.get_by_role("button", name="Все фильтры", exact=True)
    expect(toggle).to_have_attribute("aria-expanded", "false", timeout=2500)
    toggle.click()
    expect(page.get_by_role("button", name="44-ФЗ", exact=True)).to_be_visible()
    toggle.click()
    ranking = page.get_by_role("region", name="Рейтинг регионов")
    ranked_region = ranking.get_by_role("button").first
    ranked_region.click()
    expect(ranked_region).to_have_attribute("aria-pressed", "true")
    expect(field).not_to_have_value("")
    page.get_by_role("button", name="Сбросить", exact=True).click()
    field.press_sequentially("Алтайский")
    expect(field).to_have_value("Алтайский")
    assert "reg=" not in page.url
    field.press_sequentially(" край")
    expect(page.locator(".dos-list button").first).to_be_visible()
    assert parse_qs(urlsplit(page.url).fragment)["reg"] == ["Алтайский край"]
    page.reload()
    expect(field).to_have_value("Алтайский край")

    for width in (360, 390, 768, 1440):
        page.set_viewport_size({"width": width, "height": 850})
        for expanded in (False, True):
            if expanded:
                toggle.click()
            dimensions = page.evaluate("() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]")
            assert dimensions[0] == dimensions[1], (width, expanded, dimensions)
        toggle.click()

    old_hash = urlsplit(page.url).fragment
    page.get_by_role("button", name="Поставщики", exact=True).click()
    expect(page.locator("#suppliers")).to_be_focused()
    assert urlsplit(page.url).fragment == old_hash
    page.get_by_role("button", name="Карта", exact=True).click()
    expect(page.locator("#atlas")).to_be_focused()

    page.get_by_role("button", name="Сбросить", exact=True).click()
    expect(field).to_have_value("")
    pareto = page.get_by_role("heading", name="Кто держит деньги: топ и концентрация").locator("..")
    pareto.locator("svg rect").first.click()
    key = parse_qs(urlsplit(page.url).fragment)["c"][0]
    expected = {r["n"] for r in rows if r["cid"] == key}
    assert expected
    with page.expect_download() as download:
        page.get_by_role("button", name="Экспорт выборки в CSV", exact=False).click()
    with open(download.value.path(), encoding="utf-8-sig", newline="") as file:
        exported = list(csv.DictReader(file, delimiter=";"))
    assert {r["customer_id"] for r in exported} == {key}
    actual = {r["number"] for r in exported}
    assert actual == expected
    page.get_by_role("button", name="Сбросить", exact=True).click()
    check_register(page, rows)
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", help="Например, chrome для установленного Google Chrome")
    args = parser.parse_args()
    rows = json.loads((ROOT / "docs/rows.json").read_text(encoding="utf-8"))["rows"]
    handler = partial(QuietHandler, directory=str(ROOT / "docs"))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = p.chromium.launch(channel=args.channel)
            page = browser.new_page(viewport={"width": 1440, "height": 850}, reduced_motion="reduce")
            check_page(page, f"http://127.0.0.1:{server.server_port}/", rows)
            browser.close()
        finally:
            server.shutdown()
    print("Chromium: регион, ссылка, 4 ширины, досье, подборка из двух регионов и CSV — OK")


if __name__ == "__main__":
    main()
