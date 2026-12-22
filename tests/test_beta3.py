"""Testes de integração sem tráfego para o LIneA."""
import io
import json
import threading
import unittest
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import proxy_limits as limits
import server
from wsgi import application

QUERY = "latitude=-25&longitude=-50&date_from=2026-12-22&date_to=2026-12-22"
EVENT = {"id": "a", "date_time": "2026-12-22T22:00:00Z"}


def search(extra=""):
    return server.api_response("/api/events", QUERY + extra)


def wsgi(method="GET"):
    result = {}
    def start(status, headers):
        result.update(status=int(status.split()[0]), headers=dict(headers))
    result["body"] = b"".join(application({
        "PATH_INFO": "/api/events", "REQUEST_METHOD": method,
        "QUERY_STRING": QUERY, "HTTP_ORIGIN": "https://chrycho.github.io",
    }, start))
    return result


class ProtectionTests(unittest.TestCase):
    def setUp(self):
        server._cache.clear()
        self.addCleanup(server._cache.clear)
        self.startPatch(patch.object(limits, "outbound", limits.RequestBudget()))
        self.network = self.startPatch(patch("urllib.request.urlopen", side_effect=AssertionError("No network")))

    def startPatch(self, replacement):
        self.addCleanup(replacement.stop)
        return replacement.start()

    def test_validation_before_upstream(self):
        for extra in ("&radius=abc", "&magnitude=nan", "&limit=2.5", "&limit=0",
                      "&diameter_min=10&diameter_max=5", "&nightside=other",
                      "&after=2027-01-01T00:00Z", "&latitude=3", "&dynclass=A&base_dynclass=B"):
            with self.subTest(extra=extra):
                self.assertEqual(search(extra)[1], 400)
        self.assertEqual(server.api_response("/api/events", QUERY.replace("date_to=2026-12-22", "date_to=2027-02-01"))[1], 400)
        self.network.assert_not_called()

    def test_incomplete_and_duplicate_rows_never_replace_valid_results(self):
        for rows in ([{}], [dict(EVENT, date_time="invalid")], [dict(EVENT, id=None)],
                     [dict(EVENT, date_time="2026-12-22")], [EVENT, EVENT]):
            server._cache.clear()
            with self.subTest(rows=rows), patch.object(server, "get_json", side_effect=[[EVENT], rows]) as get:
                self.assertEqual(search()[1], 200)
                self.assertEqual(search("&refresh=1")[1], 502)
                saved, status = search()
                self.assertEqual((status, saved["cached"], saved["events"][0]["id"]), (200, True, "a"))
                self.assertEqual(get.call_count, 2)

    def test_duplicate_across_pages(self):
        pages = [{"results": [EVENT], "next": 2}, {"results": [EVENT]}]
        with patch.object(server, "get_json", side_effect=pages):
            self.assertEqual(search()[1], 502)
        self.assertFalse(server._cache)

    def test_shared_load_and_refresh(self):
        entered, release, joined = threading.Event(), threading.Event(), threading.Event()
        def load(url):
            entered.set()
            self.assertTrue(release.wait(3))
            return [EVENT]
        with patch.object(server, "get_json", side_effect=load) as get, ThreadPoolExecutor(2) as pool:
            first = pool.submit(search)
            self.assertTrue(entered.wait(3))
            future, _ = next(iter(server._responses.pending.values()))
            original = future.result
            def wait_for_shared(**kwargs):
                joined.set()
                return original(**kwargs)
            with patch.object(future, "result", side_effect=wait_for_shared):
                second = pool.submit(search, "&refresh=1")
                self.assertTrue(joined.wait(3))
                release.set()
                self.assertEqual(first.result(), second.result())
                self.assertEqual(first.result()[1], 200)
            self.assertEqual(get.call_count, 1)

    def test_over_capacity_does_not_block_health(self):
        with patch.object(server._responses, "waiters", threading.BoundedSemaphore(0)):
            self.assertEqual(search()[1], 429)
            self.assertEqual(server.api_response("/api/health", "")[1], 200)
        self.network.assert_not_called()

    def test_volume_and_time_budgets(self):
        self.network.side_effect = lambda *a, **kw: io.BytesIO(json.dumps([EVENT]).encode())
        with patch.object(limits, "MAX_BYTES", 8):
            self.assertEqual(search()[1], 422)
        with patch.object(limits, "MAX_PAGES", 1), patch.object(server, "get_json", return_value={"results":[EVENT],"next":2}) as get:
            self.assertEqual(search()[1], 422)
            self.assertEqual(get.call_count, 1)
        with patch.object(limits, "MAX_EVENTS", 1), patch.object(server, "get_json", return_value={"count":2,"results":[EVENT]}):
            self.assertEqual(search()[1], 422)
        with patch.object(limits, "MAX_SECONDS", 0):
            self.assertEqual(search()[1], 504)
        self.assertFalse(server._cache)

    def test_cache_bytes_and_keys(self):
        with patch.object(limits, "CACHE_BYTES", 18):
            for key in ("first", "second", "third"):
                server.cached(key, lambda _: {"a": 1})
            self.assertEqual(list(server._cache), ["second", "third"])
        server._cache.clear()
        with patch.object(server, "get_json", return_value=[EVENT]) as provider:
            search()
            search()
            search("&radius=25")
            server.api_response("/api/events", QUERY.replace("-25", "-24"))
            self.assertEqual(provider.call_count, 3)

    def test_combined_response_bytes_and_missing_page(self):
        first = json.dumps({"results": [EVENT], "next": 2}).encode()
        second = json.dumps({"results": [dict(EVENT, id="b")]}).encode()
        self.network.side_effect = [io.BytesIO(first), io.BytesIO(second)]
        with patch.object(limits, "MAX_BYTES", len(first) + len(second) - 1):
            self.assertEqual(search()[1], 422)
            self.assertEqual(self.network.call_count, 2)
        with patch.object(server, "get_json", return_value={"results": [EVENT], "next": 3}) as get:
            self.assertEqual(search()[1], 502)
            get.assert_called_once()
        self.assertFalse(server._cache)

    def test_invalid_json_is_not_cached(self):
        for body in (b"not JSON", b"<html>Unavailable</html>", b'[{"id":"a","date_time":"2026-12-22T03:00:00Z","velocity":NaN}]'):
            self.network.side_effect = [io.BytesIO(body)]
            self.assertEqual(search()[1], 502)
            self.assertFalse(server._cache)

    def test_rate_window(self):
        budget = limits.RequestBudget()
        with patch.object(limits, "REQUESTS_PER_MINUTE", 1), patch.object(limits.time, "monotonic", side_effect=[1, 5, 61]):
            budget.reserve()
            with self.assertRaises(limits.Busy) as result:
                budget.reserve()
            self.assertEqual(result.exception.delay, 56)
            budget.reserve()

    def test_head_never_fetches_predictions(self):
        self.assertEqual(wsgi("HEAD")["status"], 405)
        self.network.assert_not_called()

    def test_retry_after_and_cooldown(self):
        for code in (429, 503):
            with self.subTest(code=code), patch.object(limits, "outbound", limits.RequestBudget()):
                self.network.reset_mock()
                self.network.side_effect = urllib.error.HTTPError("url", code, "wait", {"Retry-After":"42"}, None)
                response = wsgi()
                self.assertEqual(response["status"], code)
                self.assertEqual(response["headers"]["Retry-After"], "42")
                self.assertEqual(json.loads(response["body"])["upstreamStatus"], code)
                self.assertEqual(wsgi()["status"], 429)
                self.network.assert_called_once()

    def test_retry_http_date(self):
        with patch.object(limits.time, "time", return_value=0):
            self.assertEqual(limits.retry_seconds("Thu, 01 Jan 1970 00:01:30 GMT"), 90)
            self.assertIsNone(limits.retry_seconds("not a date"))
