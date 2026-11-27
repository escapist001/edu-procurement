"""HTML-фрагменты и фиктивные ответы позволяют проверить сборщики без доступа к ЕИС."""
import unittest
from unittest.mock import patch

from pipeline import eis, resolve_regions, scrape_outcomes


class CollectorTests(unittest.TestCase):
    def test_winner_price_from_protocol(self):
        html = """
        <table><tr><th>Заявка</th><th>Место</th><th>Предложения участников, ₽</th></tr>
        <tr><td>test-bid</td><td>Победитель</td><td>120 500,50</td></tr></table>
        """
        self.assertEqual(scrape_outcomes.parse_outcome(html)["final_price"], 120500.5)

    def test_transport_failure_does_not_become_a_cached_region(self):
        with patch.object(eis, "get", return_value=None):
            self.assertIsNone(resolve_regions.resolve_spz(None, "spz:test"))

    def test_session_verifies_server_certificates(self):
        with eis.make_session() as session:
            self.assertIs(session.verify, True)
            with patch.object(session, "get") as get:
                eis.get(session, eis.HOST, pause=0)
                self.assertIsNot(get.call_args.kwargs.get("verify"), False)
