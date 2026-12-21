import unittest
import urllib.error
from datetime import datetime
from unittest.mock import patch, Mock
from urllib.parse import parse_qs, urlsplit

import server


def event(identifier, date="2027-06-15T03:00:00Z"):
    return {"id": identifier, "name": "Test asteroid", "date_time": date}


class PaginationTests(unittest.TestCase):
    def setUp(self):
        server._cache.clear()
        self.url = server.event_url({
            "latitude": ["-23"], "longitude": ["-46"], "limit": ["50"],
            "date_from": ["2027-06-15"], "date_to": ["2027-06-15"],
            "timezone": ["America/Sao_Paulo"], "magnitude_drop": ["2"],
        })

    def test_all_119_events_and_filters_across_three_pages(self):
        responses = [
            {"count": 119, "pageParam": 1, "next": 2, "results": [event(i) for i in range(50)]},
            {"count": 119, "pageParam": 2, "next": 3, "results": [event(i) for i in range(50, 100)]},
            {"count": 119, "pageParam": 3, "next": None, "results": [event(i) for i in range(100, 119)]},
        ]
        with patch.object(server, "get_json", side_effect=responses) as request:
            result = server.get_all_events(self.url)
        self.assertEqual([e["id"] for e in result["events"]], list(range(119)))
        self.assertEqual((result["count"], result["pages"]), (119, 3))
        original = parse_qs(urlsplit(self.url).query)
        for number, call in enumerate(request.call_args_list, 1):
            query = parse_qs(urlsplit(call.args[0]).query)
            self.assertEqual(query.pop("page"), [str(number)])
            self.assertEqual(query, original)
        # One distant calendar day includes both local boundaries in UTC.
        self.assertEqual(original["date_time_after"], ["2027-06-15T03:00:00Z"])
        self.assertEqual(original["date_time_before"], ["2027-06-16T03:00:00Z"])

    def test_relative_period_is_frozen_for_later_pages(self):
        for period, days in [("next24h", 1), ("nextweek", 7), ("nextmonth", 30)]:
            with self.subTest(period=period):
                url = server.event_url({"latitude": ["0"], "longitude": ["0"], "period": [period]})
                responses = [
                    {"count": 2, "pageParam": 1, "next": 2, "results": [event(1)]},
                    {"count": 2, "pageParam": 2, "next": None, "results": [event(2)]},
                ]
                with patch.object(server, "get_json", side_effect=responses) as request:
                    server.get_all_events(url)
                queries = [parse_qs(urlsplit(c.args[0]).query) for c in request.call_args_list]
                for key in ("date_time_after", "date_time_before"):
                    self.assertEqual(queries[0][key], queries[1][key])
                start = datetime.fromisoformat(queries[0]["date_time_after"][0].replace("Z", "+00:00"))
                end = datetime.fromisoformat(queries[0]["date_time_before"][0].replace("Z", "+00:00"))
                self.assertEqual((end - start).days, days)

    def test_empty_and_unpaginated_responses(self):
        for payload in ({"count": 0, "pageParam": 1, "next": None, "results": []}, [], {"data": []}):
            with self.subTest(payload=payload), patch.object(server, "get_json", return_value=payload):
                self.assertEqual(server.get_all_events(self.url), {"events": [], "count": 0, "pages": 1})

    def test_bad_pagination_never_succeeds_with_partial_results(self):
        cases = [
            [{"count": 2, "next": None, "results": [event(1)]}],
            [{"count": 2, "next": 1, "results": [event(1)]}],
            [{"count": 2, "next": 2, "results": []}],
            [{"count": 1, "next": 2, "results": [event(1)]}],
            [{"count": 2, "next": "2", "results": [event(1)]}],
            [{"count": 2, "next": 2, "results": [event(1)]},
             {"count": 2, "pageParam": 1, "next": 2, "results": [event(1)]}],
            [{"count": 2, "next": 2, "results": [event(1)]},
             {"count": 3, "next": None, "results": [event(2)]}],
        ]
        for responses in cases:
            with self.subTest(responses=responses), patch.object(server, "get_json", side_effect=responses):
                with self.assertRaises(server.PaginationError):
                    server.get_all_events(self.url)

    def test_failed_second_page_is_not_cached(self):
        responses = [{"count": 2, "next": 2, "results": [event(1)]},
                     urllib.error.URLError("Offline")]
        with patch.object(server, "get_json", side_effect=responses):
            with self.assertRaises(urllib.error.URLError):
                server.cached(self.url, server.get_all_events)
        self.assertNotIn(self.url, server._cache)

    def test_complete_result_is_cached(self):
        with patch.object(server, "get_json", return_value={"count": 1, "next": None, "results": [event(1)]}) as request:
            result, hit = server.cached(self.url, server.get_all_events)
            again, second_hit = server.cached(self.url, server.get_all_events)
        self.assertFalse(hit)
        self.assertTrue(second_hit)
        self.assertEqual(result, again)
        request.assert_called_once()

    def test_prediction_expiration_and_manual_refresh(self):
        query = "latitude=-23&longitude=-46&date_from=2027-06-15&date_to=2027-06-15"
        with patch.object(server.time, "time") as clock, patch.object(server, "get_json") as remote:
            remote.side_effect = [[event(i)] for i in range(3)]
            for elapsed, suffix, expected, hit in [
                (0, "", 0, False), (10799, "", 0, True), (10800, "", 1, False),
                (10801, "&refresh=1", 2, False), (10802, "", 2, True),
            ]:
                clock.return_value = elapsed
                result, status = server.api_response("/api/events", query + suffix)
                self.assertEqual(status, 200)
                self.assertEqual((result["events"][0]["id"], result["cached"]), (expected, hit))
            self.assertEqual(remote.call_count, 3)

    def test_http_endpoint_returns_all_pages_and_metadata(self):
        handler = object.__new__(server.Handler)
        handler.path = "/api/events?" + urlsplit(self.url).query
        handler.send_json = Mock()
        responses = [{"count": 2, "pageParam": 1, "next": 2, "results": [event(1)]},
                     {"count": 2, "pageParam": 2, "next": None, "results": [event(2)]}]
        with patch.object(server, "get_json", side_effect=responses):
            handler.do_GET()
        body = handler.send_json.call_args.args[0]
        self.assertEqual([e["id"] for e in body["events"]], [1, 2])
        self.assertEqual((body["count"], body["pages"], body["cached"]), (2, 2, False))

    def test_http_endpoint_reports_incomplete_search_as_bad_gateway(self):
        handler = object.__new__(server.Handler)
        handler.path = "/api/events?" + urlsplit(self.url).query
        handler.send_json = Mock()
        with patch.object(server, "get_json", return_value={"count": 2, "next": None, "results": [event(1)]}):
            handler.do_GET()
        body, status = handler.send_json.call_args.args
        self.assertIn("error", body)
        self.assertEqual(status, 502)


if __name__ == "__main__":
    unittest.main()
