import json
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from hidraw_input import HidrawButtonWatcher, find_hidraw_nodes, parse_report
from typewhisper import TypeWhisperClient, TypeWhisperError, discovery_paths


def deck_report(low: int = 0, high: int = 0) -> bytes:
    report = bytearray(64)
    report[2] = 9
    report[8:12] = low.to_bytes(4, "little")
    report[12:16] = high.to_bytes(4, "little")
    return bytes(report)


class HidrawTests(unittest.TestCase):
    def test_parse_report_detects_r4_and_r5(self):
        self.assertEqual(parse_report(deck_report(0x10000, 0x400)), frozenset({"R4", "R5"}))
        self.assertEqual(parse_report(deck_report(0x10000, 0)), frozenset({"R5"}))
        self.assertEqual(parse_report(deck_report(0, 0x400)), frozenset({"R4"}))
        self.assertEqual(parse_report(deck_report()), frozenset())

    def test_parse_report_ignores_non_state_reports(self):
        report = bytearray(deck_report(0x10000))
        report[2] = 6
        self.assertIsNone(parse_report(bytes(report)))
        self.assertIsNone(parse_report(b"\x01\x00\x09"))
        self.assertIsNone(parse_report(b"\x00" * 16))

    def test_find_hidraw_nodes_filters_by_valve_deck_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            deck = root / "hidraw3" / "device"
            other = root / "hidraw4" / "device"
            deck.mkdir(parents=True)
            other.mkdir(parents=True)
            (deck / "uevent").write_text("HID_ID=0003:000028DE:00001205\n", encoding="ascii")
            (other / "uevent").write_text("HID_ID=0003:0000046D:0000C52B\n", encoding="ascii")
            self.assertEqual(find_hidraw_nodes(str(root)), ["/dev/hidraw3"])

    def test_watcher_rejects_unknown_button(self):
        with self.assertRaises(ValueError):
            HidrawButtonWatcher(lambda button, pressed: None, ("R9",))

    def test_watcher_start_stop_without_devices(self):
        events = []
        watcher = HidrawButtonWatcher(lambda button, pressed: events.append((button, pressed)), ("R4",), "/nonexistent")
        watcher.start()
        self.assertTrue(watcher.status()["connected"] is False)
        watcher.stop()
        self.assertEqual(events, [])


class TypeWhisperTests(unittest.TestCase):
    def test_discovery_reads_token_and_forces_loopback_base(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump({"port": 8978, "token": "secret-token", "host": "127.0.0.1"}, handle)
            path = Path(handle.name)
        try:
            client = TypeWhisperClient.from_discovery_file(path)
            self.assertEqual(client.base_url, "http://127.0.0.1:8978")
            self.assertEqual(client.token, "secret-token")
        finally:
            path.unlink(missing_ok=True)

    def test_discovery_rejects_remote_host(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump({"base_url": "http://192.168.1.20:8978", "token": "x"}, handle)
            path = Path(handle.name)
        try:
            with self.assertRaises(TypeWhisperError):
                TypeWhisperClient.from_discovery_file(path)
        finally:
            path.unlink(missing_ok=True)

    def test_discovery_paths_include_flatpak(self):
        paths = discovery_paths(Path("/home/deck"), Path("/home/deck/.local/share"))
        self.assertIn(Path("/home/deck/.local/share/typewhisper/api-discovery.json"), paths)
        self.assertIn(Path("/home/deck/.var/app/com.typewhisper.TypeWhisper/data/typewhisper/api-discovery.json"), paths)

    def test_client_calls_local_api_with_auth(self):
        seen = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append(("GET", self.path, self.headers.get("Authorization")))
                body = json.dumps({"state": "idle", "is_recording": False}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                payload = self.rfile.read(length)
                seen.append(("POST", self.path, self.headers.get("Authorization"), payload))
                body = json.dumps({"id": "session-1"}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            client = TypeWhisperClient(f"http://127.0.0.1:{server.server_port}", "local-token")
            self.assertEqual(client.dictation_status()["state"], "idle")
            self.assertEqual(client.start_dictation()["id"], "session-1")
            self.assertEqual(client.stop_dictation()["id"], "session-1")
            self.assertEqual(seen[0][0:2], ("GET", "/v1/dictation/status"))
            self.assertEqual(seen[0][2], "Bearer local-token")
            self.assertEqual(seen[1][0:2], ("POST", "/v1/dictation/start"))
            self.assertEqual(seen[1][3], b"{}")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_client_reports_http_errors(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = b'{"error":{"code":"conflict","message":"busy"}}'
                self.send_response(409)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            client = TypeWhisperClient(f"http://127.0.0.1:{server.server_port}")
            with self.assertRaises(TypeWhisperError):
                client.start_dictation()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_discover_uses_existing_discovery_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "api-discovery.json"
            path.write_text(json.dumps({"port": 8978, "base_url": "http://127.0.0.1:8978"}), encoding="utf-8")
            with mock.patch("typewhisper.discovery_paths", return_value=[path]):
                client = TypeWhisperClient.discover()
                self.assertEqual(client.base_url, "http://127.0.0.1:8978")


if __name__ == "__main__":
    unittest.main()
