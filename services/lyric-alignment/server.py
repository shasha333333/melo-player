"""v1 loopback transport. Never log request headers, bodies or song data."""
import json
import os
import secrets
import sys
import threading
import time
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID

from engine import Engine, LineRejected

HOST = "127.0.0.1"
PORT = 4198
ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173", "http://127.0.0.1:4173"}
PATHS = {"/v1/capabilities", "/v1/align"}


def parse_line(content_type, body):
    if not content_type.startswith("multipart/form-data;"):
        raise ValueError
    message = BytesParser().parsebytes(b"Content-Type: " + content_type.encode("ascii") + b"\r\n\r\n" + body)
    if not message.is_multipart() or len(message.get_payload()) != 2:
        raise ValueError
    parts = {p.get_param("name", header="content-disposition"): p.get_payload(decode=True)
             for p in message.get_payload()}
    meta, pcm = parts["metadata"], parts["pcm"]
    if len(meta) > 16384 or not 12800 <= len(pcm) <= 960000 or len(pcm) % 64:
        raise ValueError
    data = json.loads(meta)
    if not isinstance(data, dict) or not isinstance(data["text"], str) or not 0 < len(data["text"]) <= 512:
        raise ValueError
    if data["sampleRate"] != 16000 or type(data["refine"]) is not bool:
        raise ValueError
    if not isinstance(data["requestId"], str) or str(UUID(data["requestId"])) != data["requestId"]:
        raise ValueError
    return data, pcm


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def reply(self, status, data=None):
        payload = json.dumps(data).encode() if data is not None else b""
        self.send_response(status)
        origin = self.headers.get("Origin")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def permitted(self):
        if self.path not in PATHS or self.headers.get("Host") != f"{HOST}:{PORT}":
            return False
        if self.headers.get("Origin") not in ORIGINS:
            return False
        return self.command == "OPTIONS" or secrets.compare_digest(
            self.headers.get("Authorization", "").encode(), self.server.auth)

    def do_OPTIONS(self):
        self.reply(204 if self.permitted() else 403)

    def do_GET(self):
        if not self.permitted() or self.path != "/v1/capabilities":
            return self.reply(403)
        self.reply(200, self.server.engine.capabilities())

    def do_POST(self):
        if not self.permitted() or self.path != "/v1/align":
            return self.reply(403)
        if not self.server.lock.acquire(blocking=False):
            return self.reply(429)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 980000 or self.headers.get("Transfer-Encoding"):
                return self.reply(413)
            data, pcm = parse_line(self.headers.get("Content-Type", ""), self.rfile.read(size))
            engine = self.server.engine
            if data["refine"] and not engine.capabilities()["refine"]:
                return self.reply(422, {"reason": "no_separator"})
            start = time.monotonic()
            spans = engine.align(data["text"], pcm, data["refine"])
            self.reply(200, dict(requestId=data["requestId"], engineRevision=engine.revision,
                                 spans=spans, inferenceMs=round((time.monotonic() - start) * 1000)))
        except LineRejected as exc:
            self.reply(422, exc.details)
        except (ValueError, KeyError, TypeError):
            self.reply(422, {"reason": "invalid_input"})
        except (ConnectionError, TimeoutError):
            pass
        except Exception as exc:
            print("Inference error:", type(exc).__name__, file=sys.stderr)
            self.reply(500)
        finally:
            self.server.lock.release()


class Server(ThreadingHTTPServer):
    def __init__(self, engine, code):
        super().__init__((HOST, PORT), Handler)
        self.engine = engine
        self.auth = ("Bearer " + code).encode()
        self.lock = threading.Lock()

    def service_actions(self):
        if self.lock.acquire(blocking=False):
            try:
                self.engine.release_idle()
            finally:
                self.lock.release()


if __name__ == "__main__":
    os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                      TOKENIZERS_PARALLELISM="false", GRADIO_ANALYTICS_ENABLED="False")
    token = secrets.token_urlsafe(18)
    with Server(Engine(Path(sys.argv[1])), token) as server:
        print("Melo Player | Local alignment | Ctrl+C to stop")
        print("Pairing code:", token)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
