import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qsl, urlsplit

import server


@unittest.skipUnless(shutil.which("gjs"), "Requires GJS to compare the browser client")
class ApiParity(unittest.TestCase):
    def test_direct_and_proxy(self):
        directory = Path("tests/fixtures/local-circumstances")
        event, paths = (json.loads((directory / name).read_text()) for name in ("event.json", "paths.json"))
        event["date_time"] = "2026-03-08T12:00:00Z"
        pages = [{"count": 2, "next": 2, "results": [event]},
                 {"count": 2, "next": None, "results": [dict(event, id="other")]}]
        url = server.API_URL + event["id"] + "/"
        with patch.object(server, "get_json", side_effect=[event, paths, *pages]):
            fixture = dict(pages=pages, event=server.get_event_details(url),
                           paths=server.get_event_paths(url + "get_occultation_paths/"),
                           result=dict(server.get_all_events(server.API_URL), cached=False))
        for zone in ("UTC+05:45", "America/New_York"):
            with self.subTest(zone=zone), tempfile.NamedTemporaryFile(mode="w") as data:
                query = dict(latitude="-22", longitude="-43", timezone=zone, nightside="false",
                             date_from="2026-03-08", date_to="2026-03-08", magnitude_drop="1.5",
                             diameter_min="12", limit="1")
                url = server.event_url({key: [value] for key, value in query.items()})
                json.dump(dict(fixture, query=query, filters=dict(parse_qsl(urlsplit(url).query))), data)
                data.flush()
                subprocess.run(["gjs", "tests/test_api.js", data.name], check=True)
