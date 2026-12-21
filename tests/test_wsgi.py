import os
import unittest
from unittest.mock import patch

from wsgi import application


class RenderServiceTests(unittest.TestCase):
    def request(self, path, origin="", method="GET"):
        response = {}
        def start(status, headers):
            response.update(status=status, headers=dict(headers))
        response["body"] = b"".join(application(
            {"PATH_INFO": path, "HTTP_ORIGIN": origin, "REQUEST_METHOD": method}, start))
        return response

    @patch.dict(os.environ, FRONTEND_ORIGIN="https://example.github.io")
    def test_pages_origin_only_for_api(self):
        origin = os.environ["FRONTEND_ORIGIN"]
        allowed = self.request("/api/health", origin)
        self.assertEqual(allowed["status"], "200 OK")
        self.assertEqual(allowed["headers"]["Access-Control-Allow-Origin"], origin)
        self.assertEqual(allowed["headers"]["Cache-Control"], "no-store")
        for result in (self.request("/api/health", "https://other.github.io"), self.request("/", origin)):
            self.assertNotIn("Access-Control-Allow-Origin", result["headers"])

    def test_static_and_head(self):
        self.assertIn(b"manifest.webmanifest", self.request("/")["body"])
        worker = self.request("/service-worker.js", method="HEAD")
        self.assertIn("javascript", worker["headers"]["Content-Type"])
        self.assertGreater(int(worker["headers"]["Content-Length"]), 0)
        self.assertEqual(worker["body"], b"")
        self.assertEqual(self.request("/server.py")["status"], "404 Not Found")
        self.assertEqual(self.request("/api/events")["status"], "400 Bad Request")
