import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator


SCHEMA = """
CREATE TABLE IF NOT EXISTS turbines (
    id TEXT PRIMARY KEY,
    site_id TEXT NOT NULL,
    name TEXT NOT NULL,
    model TEXT NOT NULL,
    rated_power_kw REAL NOT NULL,
    longitude REAL NOT NULL,
    latitude REAL NOT NULL,
    status TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS telemetry (
    turbine_id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (turbine_id) REFERENCES turbines(id)
);
CREATE TABLE IF NOT EXISTS alarms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turbine_id TEXT NOT NULL,
    code TEXT NOT NULL,
    text TEXT NOT NULL,
    severity TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    started_at TEXT NOT NULL,
    cleared_at TEXT,
    UNIQUE(turbine_id, code, started_at)
);
CREATE TABLE IF NOT EXISTS work_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turbine_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    assignee TEXT NOT NULL DEFAULT '',
    safety_gate TEXT NOT NULL DEFAULT 'human_confirmation',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turbine_id TEXT NOT NULL,
    question TEXT NOT NULL,
    response TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class TwinStore:
    def __init__(self, database_path: str | Path) -> None:
        self.database_path = str(database_path)
        self._lock = threading.RLock()
        Path(self.database_path).parent.mkdir(parents=True, exist_ok=True)
        self._initialise()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.database_path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def _initialise(self) -> None:
        with self._connect() as connection:
            connection.executescript(SCHEMA)

    def seed(self, turbines: list[dict[str, Any]]) -> None:
        now = utc_now()
        with self._lock, self._connect() as connection:
            for turbine in turbines:
                connection.execute(
                    """
                    INSERT OR IGNORE INTO turbines
                    (id, site_id, name, model, rated_power_kw, longitude, latitude, status, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        turbine["id"], turbine["site_id"], turbine["name"], turbine["model"],
                        turbine["rated_power_kw"], turbine["longitude"], turbine["latitude"],
                        turbine.get("status", "running"), now,
                    ),
                )
                connection.execute(
                    "INSERT OR IGNORE INTO telemetry (turbine_id, payload, updated_at) VALUES (?, ?, ?)",
                    (turbine["id"], json.dumps(turbine.get("telemetry", {}), ensure_ascii=False), now),
                )

    def list_turbines(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT t.*, x.payload AS telemetry_payload, x.updated_at AS telemetry_updated_at,
                       (SELECT COUNT(*) FROM alarms a WHERE a.turbine_id=t.id AND a.active=1) AS active_alarm_count
                FROM turbines t
                LEFT JOIN telemetry x ON x.turbine_id=t.id
                ORDER BY t.id
                """
            ).fetchall()
        return [self._turbine_row(row) for row in rows]

    def get_turbine(self, turbine_id: str) -> dict[str, Any] | None:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT t.*, x.payload AS telemetry_payload, x.updated_at AS telemetry_updated_at,
                       (SELECT COUNT(*) FROM alarms a WHERE a.turbine_id=t.id AND a.active=1) AS active_alarm_count
                FROM turbines t LEFT JOIN telemetry x ON x.turbine_id=t.id WHERE t.id=?
                """,
                (turbine_id,),
            ).fetchone()
        return self._turbine_row(row) if row else None

    @staticmethod
    def _turbine_row(row: sqlite3.Row) -> dict[str, Any]:
        item = dict(row)
        item["telemetry"] = json.loads(item.pop("telemetry_payload") or "{}")
        item["active_alarm_count"] = int(item["active_alarm_count"])
        return item

    def update_telemetry(self, turbine_id: str, telemetry: dict[str, Any], status: str) -> None:
        now = utc_now()
        with self._lock, self._connect() as connection:
            connection.execute(
                "UPDATE turbines SET status=?, updated_at=? WHERE id=?",
                (status, now, turbine_id),
            )
            connection.execute(
                """
                INSERT INTO telemetry (turbine_id, payload, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(turbine_id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at
                """,
                (turbine_id, json.dumps(telemetry, ensure_ascii=False), now),
            )

    def sync_alarm(self, turbine_id: str, code: str, text: str, severity: str, active: bool) -> None:
        now = utc_now()
        with self._lock, self._connect() as connection:
            existing = connection.execute(
                "SELECT id FROM alarms WHERE turbine_id=? AND code=? AND active=1",
                (turbine_id, code),
            ).fetchone()
            if active and not existing:
                connection.execute(
                    "INSERT INTO alarms (turbine_id, code, text, severity, active, started_at) VALUES (?, ?, ?, ?, 1, ?)",
                    (turbine_id, code, text, severity, now),
                )
            elif not active and existing:
                connection.execute(
                    "UPDATE alarms SET active=0, cleared_at=? WHERE id=?",
                    (now, existing["id"]),
                )

    def list_alarms(self, turbine_id: str | None = None, active_only: bool = False) -> list[dict[str, Any]]:
        clauses: list[str] = []
        values: list[Any] = []
        if turbine_id:
            clauses.append("turbine_id=?")
            values.append(turbine_id)
        if active_only:
            clauses.append("active=1")
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        with self._connect() as connection:
            rows = connection.execute(
                f"SELECT * FROM alarms{where} ORDER BY active DESC, started_at DESC LIMIT 200",
                values,
            ).fetchall()
        return [dict(row) | {"active": bool(row["active"])} for row in rows]

    def create_work_order(self, payload: dict[str, Any]) -> dict[str, Any]:
        now = utc_now()
        with self._lock, self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO work_orders
                (turbine_id, title, description, priority, status, assignee, safety_gate, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["turbine_id"], payload["title"], payload.get("description", ""),
                    payload.get("priority", "medium"), payload.get("status", "draft"),
                    payload.get("assignee", ""), payload.get("safety_gate", "human_confirmation"), now, now,
                ),
            )
            row = connection.execute("SELECT * FROM work_orders WHERE id=?", (cursor.lastrowid,)).fetchone()
        return dict(row)

    def list_work_orders(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute("SELECT * FROM work_orders ORDER BY updated_at DESC LIMIT 200").fetchall()
        return [dict(row) for row in rows]

    def record_agent_event(self, turbine_id: str, question: str, response: dict[str, Any], source: str) -> None:
        with self._lock, self._connect() as connection:
            connection.execute(
                "INSERT INTO agent_events (turbine_id, question, response, source, created_at) VALUES (?, ?, ?, ?, ?)",
                (turbine_id, question, json.dumps(response, ensure_ascii=False), source, utc_now()),
            )

    def summary(self) -> dict[str, Any]:
        turbines = self.list_turbines()
        active_alarms = self.list_alarms(active_only=True)
        total_power = sum(float(item["telemetry"].get("power_kw", 0)) for item in turbines)
        available = sum(1 for item in turbines if item["status"] != "offline")
        return {
            "turbine_count": len(turbines),
            "available_count": available,
            "active_alarm_count": len(active_alarms),
            "total_power_kw": round(total_power, 1),
            "availability_pct": round(available / len(turbines) * 100, 1) if turbines else 0,
            "updated_at": utc_now(),
        }
