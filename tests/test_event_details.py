import json
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import Mock, patch

import server


FIXTURES = Path(__file__).parent / "fixtures" / "local-circumstances"


class EventDetailsTests(unittest.TestCase):
    def setUp(self):
        server._cache.clear()
        self.event = json.loads((FIXTURES / "event.json").read_text())
        self.paths = json.loads((FIXTURES / "paths.json").read_text())
        self.identifier = self.event["id"]

    def request(self, suffix=""):
        handler = object.__new__(server.Handler)
        handler.path = f"/api/events/{self.identifier}{suffix}"
        handler.send_json = Mock()
        handler.do_GET()
        return handler.send_json.call_args

    def test_details_preserve_calculation_fields_and_have_independent_cache(self):
        with patch.object(server, "get_json", side_effect=[self.event, self.paths]) as remote:
            details = self.request().args[0]
            paths = self.request("/paths").args[0]
            again = self.request().args[0]
            again_paths = self.request("/paths").args[0]
        self.assertEqual(remote.call_count, 2)
        self.assertEqual(remote.call_args_list[0].args[0], f"{server.API_URL}{self.identifier}/")
        self.assertEqual(remote.call_args_list[1].args[0], f"{server.API_URL}{self.identifier}/get_occultation_paths/")
        for key in ["ra_star_deg", "dec_star_deg", "pmra", "pmdec", "off_ra", "off_dec", "diameter_err_min", "diameter_err_max"]:
            self.assertEqual(details["event"][key], self.event[key])
        self.assertNotIn("occ_path_coeff", details["event"])
        self.assertEqual(paths["paths"]["central_path_latitude"], self.paths["central_path_latitude"])
        self.assertEqual(paths["paths"]["central_path_longitude"], self.paths["central_path_longitude"])
        self.assertFalse(details["cached"])
        self.assertFalse(paths["cached"])
        self.assertTrue(again["cached"])
        self.assertTrue(again_paths["cached"])

    def test_path_failure_does_not_invalidate_event_or_cache_failed_path(self):
        with patch.object(server, "get_json", side_effect=[self.event, urllib.error.URLError("offline"), self.paths]) as remote:
            self.request()
            error = self.request("/paths")
            details = self.request().args[0]
            retry = self.request("/paths").args[0]
        self.assertEqual(error.args[1], 502)
        self.assertTrue(details["cached"])
        self.assertFalse(retry["cached"])
        self.assertEqual(remote.call_count, 3)

    def test_invalid_payload_is_rejected_and_not_cached(self):
        cases = [("", []), ("", {"error": "missing event"}), ("", {**self.event, "id": "different-event"}),
                 ("/paths", []), ("/paths", {}),
                 ("/paths", {"central_path_latitude": [1, 2], "central_path_longitude": [3]}),
                 ("/paths", {"central_path_latitude": [1, 91], "central_path_longitude": [2, 3]}),
                 ("/paths", {"central_path_latitude": [1, 2], "central_path_longitude": [3, None]}),
                 ("/paths", {"central_path_latitude": [1, 2], "central_path_longitude": [3, float("inf")]})]
        for suffix, payload in cases:
            server._cache.clear()
            with self.subTest(suffix=suffix, payload=payload), patch.object(server, "get_json", return_value=payload):
                result = self.request(suffix)
                self.assertEqual(result.args[1], 502)
                self.assertEqual(server._cache, {})

    def test_identifier_cannot_modify_remote_url(self):
        for identifier in ["..", "bad%2Fid", "https%3A%2F%2Fexample.com", "bad%3Fpage%3D2", "bad!id"]:
            with self.subTest(identifier=identifier), patch.object(server, "get_json") as remote:
                self.identifier = identifier
                result = self.request()
                self.assertEqual(result.args[1], 400)
                remote.assert_not_called()


if __name__ == "__main__":
    unittest.main()
