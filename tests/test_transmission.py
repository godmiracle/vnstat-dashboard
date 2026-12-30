import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo

from collector.transmission import Transmission, RPCError, parse_stats, collect
from collector.monitor import Store


def legacy(rx=100, tx=200, sessions=1):
    return {"result": "success", "arguments": {"downloadSpeed": 12, "uploadSpeed": 34,
        "cumulative-stats": {"downloadedBytes": rx, "uploadedBytes": tx, "sessionCount": sessions}}}


def modern():
    return {"jsonrpc": "2.0", "id": 1, "result": {"download_speed": 12, "upload_speed": 34,
        "cumulative_stats": {"downloaded_bytes": 100, "uploaded_bytes": 200, "session_count": 1}}}


class TransmissionTests(unittest.TestCase):
    def test_protocol_and_invalid_payload(self):
        self.assertEqual(parse_stats(legacy(), False), parse_stats(modern(), True))
        for data in ({"result": "failure"}, legacy(-1), legacy(True), legacy(2**63)):
            with self.assertRaises(RPCError):
                parse_stats(data, False)

    def test_http_session_negotiation(self):
        for new in (False, True):
            requests = []
            class Handler(BaseHTTPRequestHandler):
                def log_message(self, *args): pass
                def do_POST(self):
                    requests.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"]))),
                                     self.headers.get("Authorization"), self.headers.get("X-Transmission-Session-Id")))
                    if not self.headers.get("X-Transmission-Session-Id"):
                        self.send_response(409)
                        self.send_header("X-Transmission-Session-Id", "fixture-id")
                        if new: self.send_header("X-Transmission-Rpc-Version", "6.0.0")
                        self.end_headers()
                    else:
                        self.send_response(200)
                        self.end_headers()
                        self.wfile.write(json.dumps(modern() if new else legacy()).encode())

            server = HTTPServer(("127.0.0.1", 0), Handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                client = Transmission(server.server_port, "fixture", "password")
                self.assertEqual(client.stats()["rx"], 100)
                self.assertEqual(len(requests), 2)
                self.assertEqual(requests[0][0], "/transmission/rpc")
                self.assertEqual(requests[1][1]["method"], "session_stats" if new else "session-stats")
                self.assertEqual(requests[1][3], "fixture-id")
                self.assertTrue(requests[0][2].startswith("Basic "))
            finally:
                server.shutdown()
                server.server_close()
                thread.join()

    def test_authentication_and_redirect_are_not_retried(self):
        for status in (401, 403, 302):
            requests = []
            class Handler(BaseHTTPRequestHandler):
                def log_message(self, *args): pass
                def do_POST(self):
                    requests.append(self.path)
                    self.rfile.read(int(self.headers["Content-Length"]))
                    self.send_response(status)
                    self.send_header("Location", "http://127.0.0.1:1/other")
                    self.end_headers()
            server = HTTPServer(("127.0.0.1", 0), Handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with self.assertRaisesRegex(RPCError, "authentication" if status in (401,403) else "http_error"):
                    Transmission(server.server_port).stats()
                self.assertEqual(requests, ["/transmission/rpc"])
            finally:
                server.shutdown()
                server.server_close()
                thread.join()

    def test_history_reset_disconnect_and_lifetime(self):
        class Client:
            payload = legacy()
            def stats(self):
                if self.payload is None: raise OSError("fixture")
                return parse_stats(self.payload, False)
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            store = Store(out / "metrics.sqlite3", ZoneInfo("Asia/Shanghai"))
            client = Client()
            def sample(prev, now):
                current=collect(client, store, out, "transmission", prev, 15, now)
                snap=json.loads((out/"latest.json").read_text())
                return current,snap["row"]
            prev,row=sample(None,100)
            self.assertIsNone(row["total"])
            self.assertEqual(row["lifetime"], {"rx":100,"tx":200})
            client.payload=legacy(150,300)
            prev,row=sample(prev,115)
            self.assertEqual(row["total"], {"rx":50,"tx":100})
            self.assertEqual(row["rxRate"],12)
            client.payload=None
            prev,row=sample(prev,130)
            self.assertIsNone(prev)
            self.assertIsNone(row["rxRate"])
            self.assertEqual(row["total"], {"rx":50,"tx":100})
            client.payload=legacy(500,900)
            prev,row=sample(prev,145)
            self.assertEqual(row["total"], {"rx":50,"tx":100})
            client.payload=legacy(550,950,sessions=2)
            prev,row=sample(prev,160)
            self.assertEqual(row["total"], {"rx":50,"tx":100})
            client.payload=legacy(580,970,sessions=2)
            prev,row=sample(prev,175)
            self.assertEqual(row["total"], {"rx":80,"tx":120})
            self.assertEqual(json.loads((out/"history.json").read_text())["source"], "transmission-rpc")
            store.db.close()

if __name__ == "__main__":
    unittest.main()
