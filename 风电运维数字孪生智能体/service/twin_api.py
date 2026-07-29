import json
import mimetypes
import os
import queue
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from service.agent_service import ask_agent
from service.diagnostics_api import diagnose
from service.twin_simulator import TwinSimulator
from service.twin_store import TwinStore


SERVICE_VERSION = "0.1.0"
ROOT_DIR = Path(__file__).resolve().parents[1]
WEB_DIR = ROOT_DIR / "web"


class EventBroker:
    def __init__(self) -> None:
        self._subscribers: set[queue.Queue[str]] = set()
        self._lock = threading.Lock()

    def subscribe(self) -> queue.Queue[str]:
        subscriber: queue.Queue[str] = queue.Queue(maxsize=5)
        with self._lock:
            self._subscribers.add(subscriber)
        return subscriber

    def unsubscribe(self, subscriber: queue.Queue[str]) -> None:
        with self._lock:
            self._subscribers.discard(subscriber)

    def publish(self, event: dict[str, Any]) -> None:
        message = json.dumps(event, ensure_ascii=False)
        with self._lock:
            subscribers = list(self._subscribers)
        for subscriber in subscribers:
            try:
                subscriber.put_nowait(message)
            except queue.Full:
                try:
                    subscriber.get_nowait()
                    subscriber.put_nowait(message)
                except queue.Empty:
                    pass


class TwinApplication:
    def __init__(self, database_path: str | Path) -> None:
        self.store = TwinStore(database_path)
        self.broker = EventBroker()
        self.simulator = TwinSimulator(self.store, self.broker.publish)

    def start(self) -> None:
        self.simulator.start()

    def stop(self) -> None:
        self.simulator.stop()


class TwinRequestHandler(BaseHTTPRequestHandler):
    server_version = "WindOpsTwin/" + SERVICE_VERSION

    @property
    def app(self) -> TwinApplication:
        return self.server.app  # type: ignore[attr-defined]

    def log_message(self, format: str, *args: Any) -> None:
        if os.getenv("WIND_TWIN_QUIET", "0") != "1":
            super().log_message(format, *args)

    def _json(self, status: int, body: Any) -> None:
        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def _read_json(self) -> dict[str, Any]:
        content_length = int(self.headers.get("Content-Length", "0"))
        if content_length <= 0 or content_length > 2_000_000:
            raise ValueError("request body must be between 1 byte and 2 MB")
        payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("request body must be a JSON object")
        return payload

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/healthz":
            self._json(200, {"status": "ok", "service_version": SERVICE_VERSION})
        elif path == "/api/v1/summary":
            self._json(200, self.app.store.summary())
        elif path == "/api/v1/turbines":
            self._json(200, {"items": self.app.store.list_turbines()})
        elif match := re.fullmatch(r"/api/v1/turbines/([^/]+)", path):
            turbine = self.app.store.get_turbine(match.group(1))
            self._json(200, turbine) if turbine else self._json(404, {"error": "not_found"})
        elif path == "/api/v1/alarms":
            params = parse_qs(parsed.query)
            self._json(200, {"items": self.app.store.list_alarms(
                turbine_id=params.get("turbine_id", [None])[0],
                active_only=params.get("active", ["0"])[0] == "1",
            )})
        elif path == "/api/v1/work-orders":
            self._json(200, {"items": self.app.store.list_work_orders()})
        elif path == "/api/v1/events":
            self._serve_events()
        elif path == "/api/v1/config":
            self._json(200, {
                "dify_enabled": bool(os.getenv("DIFY_API_URL") and os.getenv("DIFY_API_KEY")),
                "simulation_enabled": True,
                "service_version": SERVICE_VERSION,
            })
        else:
            self._serve_static(path)

    def do_POST(self) -> None:
        try:
            payload = self._read_json()
            if self.path == "/api/v1/agent/ask":
                turbine_id = str(payload.get("turbine_id", "")).strip()
                question = str(payload.get("question", "")).strip()
                if not turbine_id or not question:
                    raise ValueError("turbine_id and question are required")
                self._json(200, ask_agent(self.app.store, turbine_id, question))
            elif self.path == "/api/v1/diagnose":
                self._json(200, diagnose(payload))
            elif self.path == "/api/v1/work-orders":
                if not str(payload.get("turbine_id", "")).strip() or not str(payload.get("title", "")).strip():
                    raise ValueError("turbine_id and title are required")
                work_order = self.app.store.create_work_order(payload)
                self.app.broker.publish({"type": "work_order_created", "work_order": work_order})
                self._json(201, work_order)
            else:
                self._json(404, {"error": "not_found"})
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._json(400, {"error": "invalid_request", "message": str(exc)})
        except Exception as exc:
            self._json(500, {"error": "internal_error", "message": str(exc)})

    def _serve_events(self) -> None:
        subscriber = self.app.broker.subscribe()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        try:
            initial = {"type": "snapshot", "summary": self.app.store.summary(), "turbines": self.app.store.list_turbines()}
            self.wfile.write(f"data: {json.dumps(initial, ensure_ascii=False)}\n\n".encode("utf-8"))
            self.wfile.flush()
            while True:
                try:
                    message = subscriber.get(timeout=15)
                    payload = f"data: {message}\n\n"
                except queue.Empty:
                    payload = ": heartbeat\n\n"
                self.wfile.write(payload.encode("utf-8"))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            self.app.broker.unsubscribe(subscriber)

    def _serve_static(self, request_path: str) -> None:
        relative = "index.html" if request_path in {"", "/"} else request_path.lstrip("/")
        candidate = (WEB_DIR / relative).resolve()
        if WEB_DIR.resolve() not in candidate.parents and candidate != WEB_DIR.resolve():
            self._json(403, {"error": "forbidden"})
            return
        if not candidate.is_file():
            candidate = WEB_DIR / "index.html"
        content = candidate.read_bytes()
        content_type = mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8" if content_type.startswith("text/") else content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


class TwinHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], app: TwinApplication) -> None:
        self.app = app
        super().__init__(address, TwinRequestHandler)


def create_server(
    host: str = "0.0.0.0",
    port: int = 8090,
    database_path: str | Path | None = None,
    start_simulator: bool = True,
) -> TwinHTTPServer:
    database = database_path or os.getenv("WIND_TWIN_DB", str(ROOT_DIR / "data" / "wind_twin.db"))
    app = TwinApplication(database)
    if start_simulator:
        app.start()
    return TwinHTTPServer((host, port), app)


def main() -> None:
    host = os.getenv("WIND_TWIN_HOST", "0.0.0.0")
    port = int(os.getenv("WIND_TWIN_PORT", "8090"))
    server = create_server(host, port)
    print(f"WindOpsTwin listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.app.stop()
        server.server_close()


if __name__ == "__main__":
    main()
