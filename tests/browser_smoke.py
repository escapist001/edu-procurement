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


def check_page(page, url, rows):
    errors = []
    page.on("pageerror", lambda exc: errors.append(type(exc).__name__))
    page.route("**/*", lambda route: route.continue_()
               if urlsplit(route.request.url).hostname == "127.0.0.1" else route.abort())
    page.goto(url)
    expect(page.get_by_role("heading", level=1).first).to_be_visible()
    expect(page.locator("svg .map-label").first).to_be_visible()
    field = page.get_by_role("combobox", name="Регион")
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
        assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), width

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
    print("Chromium: регион, сохранённая ссылка, 4 ширины, досье и CSV — OK")


if __name__ == "__main__":
    main()
