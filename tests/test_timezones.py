import unittest
from urllib.parse import parse_qs, urlsplit

import server


class TimeZoneTests(unittest.TestCase):
    def test_precise_interval_and_dynamic_classes(self):
        params = {"latitude": ["0"], "longitude": ["0"],
                  "date_time_after": ["2027-02-02T20:30:00-03:00"],
                  "date_time_before": ["2027-02-02T21:30:00-03:00"]}
        for key, value in (("base_dynclass", "Main Belt"), ("dynclass", "KBO>Resonant>3:2")):
            with self.subTest(key=key):
                query = parse_qs(urlsplit(server.event_url({**params, key: [value]})).query)
                self.assertEqual(query[key], [value])
                self.assertEqual(query["date_time_after"], ["2027-02-02T23:30:00Z"])
                self.assertEqual(query["date_time_before"], ["2027-02-03T00:30:00Z"])
        for end in ("", "2027-02-02T20:30:00-03:00", "2027-02-02T12:00:00Z", "2027-02-03T00:30"):
            with self.subTest(end=end), self.assertRaises(ValueError):
                server.event_url({**params, "date_time_before": [end]})

    def test_fixed_offsets_define_full_calendar_day(self):
        for zone, start, end in [
            ("UTC-03:00", "2027-06-15T03:00:00Z", "2027-06-16T03:00:00Z"),
            ("UTC+05:45", "2027-06-14T18:15:00Z", "2027-06-15T18:15:00Z"),
            ("UTC+14:00", "2027-06-14T10:00:00Z", "2027-06-15T10:00:00Z"),
            ("UTC-12:00", "2027-06-15T12:00:00Z", "2027-06-16T12:00:00Z"),
        ]:
            with self.subTest(zone=zone):
                url = server.event_url({"latitude": ["0"], "longitude": ["0"],
                                        "date_from": ["2027-06-15"], "date_to": ["2027-06-15"],
                                        "timezone": [zone]})
                query = parse_qs(urlsplit(url).query)
                self.assertEqual(query["date_time_after"], [start])
                self.assertEqual(query["date_time_before"], [end])

    def test_auto_and_existing_regional_zones_keep_seasonal_rules(self):
        zone = server.observation_timezone("America/New_York")
        from datetime import datetime, timedelta
        self.assertEqual(datetime(2027, 1, 1, tzinfo=zone).utcoffset(), timedelta(hours=-5))
        self.assertEqual(datetime(2027, 7, 1, tzinfo=zone).utcoffset(), timedelta(hours=-4))

    def test_invalid_offsets_are_rejected(self):
        for zone in ("UTC+14:15", "UTC-12:15", "UTC+03:60", "UTC+25:00", "UTC+3:00", "invalid"):
            with self.subTest(zone=zone), self.assertRaises(ValueError):
                server.observation_timezone(zone)


if __name__ == "__main__":
    unittest.main()
