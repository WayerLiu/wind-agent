# -*- coding: utf-8 -*-
"""数字孪生实时测点服务（移植自 数字孪生/service 的 twin_simulator / twin_store）。

同事原版用 SQLite + http.server + Python 3.10+ 语法（str | Path）。本机只有 3.9，
故此处改写为「纯内存 + Python 3.9 兼容」的等价实现，复用其:
  - 测点生成数学模型（sin 相位驱动风速、功率∝风速、周期性异常注入）
  - 齿轮箱油温/振动异常告警联动
  - summary / turbines / get_turbine / alarms 数据接口
并保持测点字段口径一致，供 Flask 以 /api/twin/* 暴露给单机监控页复用。
"""
import math
import random
import threading
import time
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


# 机组种子：沿用同事 SEED_TURBINES 的结构与初始测点口径，
# 但机组编号与前端 wind-farm-data.js 对齐（B01–B10），便于单机页按 id 取数。
def _seed_turbines() -> List[Dict]:
    models = ["明阳 MY2.0-121"] * 7 + ["金风 GW150-2.5MW"] * 3
    seeds = []
    for i in range(10):
        idx = i + 1
        seeds.append({
            "id": "B%02d" % idx,
            "site_id": "SITE-A",
            "name": "%02d#风机" % idx,
            "model": models[i],
            "rated_power_kw": 2000 if i < 7 else 2500,
            "status": "running",
            "telemetry": {
                "wind_speed_mps": 9.5,
                "power_kw": 1400,
                "rotor_rpm": 9.8,
                "nacelle_direction_deg": 132,
                "gearbox_oil_temp_c": 61,
                "generator_temp_c": 68,
                "main_bearing_temp_c": 58,
                "gearbox_vibration_rms": 2.1,
                "pitch_angle_deg": 1.8,
                "yaw_error_deg": 2.2,
                "ambient_temp_c": 22,
                "voltage_v": 690,
                "current_a": 1160,
            },
        })
    return seeds


class TwinService:
    """内存版数字孪生：后台线程按同事模型持续刷新测点，线程安全读写。"""

    def __init__(self, interval: float = 2.0) -> None:
        self.interval = interval
        self._lock = threading.RLock()
        self._turbines: Dict[str, Dict] = {}
        self._alarms: Dict[str, Dict] = {}  # key: "id|code"
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._tick = 0
        for seed in _seed_turbines():
            seed = dict(seed)
            seed["updated_at"] = utc_now()
            seed["active_alarm_count"] = 0
            self._turbines[seed["id"]] = seed

    # ---------- 生命周期 ----------
    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="twin-service", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)

    # ---------- 模拟循环（复用同事 twin_simulator._run 的数学模型）----------
    def _run(self) -> None:
        while not self._stop.wait(self.interval):
            self._advance()

    def _advance(self) -> None:
        with self._lock:
            self._tick += 1
            for index, turbine in enumerate(self._turbines.values(), start=1):
                phase = self._tick / 8 + index * 0.6
                wind_speed = max(2.5, 9.5 + math.sin(phase) * 2.2 + random.uniform(-0.35, 0.35))
                power_ratio = min(1.0, max(0.0, (wind_speed - 3) / 9))
                # 周期性异常：第 6、9 号机组（与前端 abnormal 机组呼应）
                anomaly = index in (6, 9) and self._tick % 75 >= 38
                gearbox_temp = 61 + power_ratio * 13 + random.uniform(-0.8, 0.8)
                vibration = 2.0 + power_ratio * 1.1 + random.uniform(-0.15, 0.15)
                if anomaly:
                    gearbox_temp += 18
                    vibration += 3.2
                status = "alarm" if anomaly else "running"
                power_kw = round(turbine["rated_power_kw"] * power_ratio ** 2.1, 1)
                telemetry = {
                    "wind_speed_mps": round(wind_speed, 2),
                    "power_kw": power_kw,
                    "rotor_rpm": round(6.2 + power_ratio * 6.1, 2),
                    "nacelle_direction_deg": round((128 + math.sin(phase / 3) * 18) % 360, 1),
                    "gearbox_oil_temp_c": round(gearbox_temp, 1),
                    "generator_temp_c": round(64 + power_ratio * 12 + random.uniform(-0.6, 0.6), 1),
                    "main_bearing_temp_c": round(56 + power_ratio * 12 + random.uniform(-0.6, 0.6), 1),
                    "gearbox_vibration_rms": round(vibration, 2),
                    "pitch_angle_deg": round(1.2 + max(0, wind_speed - 11) * 2.5, 1),
                    "yaw_error_deg": round(abs(math.sin(phase * 1.4)) * 5.2, 1),
                    "ambient_temp_c": round(21.5 + math.sin(phase / 5) * 2, 1),
                    "voltage_v": round(688 + random.uniform(-2, 6), 0),
                    "current_a": round(power_kw / 1.2, 0),
                }
                turbine["telemetry"] = telemetry
                turbine["status"] = status
                turbine["updated_at"] = utc_now()
                self._sync_alarm(turbine["id"], "GBX_TEMP_HIGH", "齿轮箱油温高", "warning", anomaly)
                self._sync_alarm(turbine["id"], "GBX_VIBRATION_HIGH", "齿轮箱振动高", "alarm", anomaly)
                turbine["active_alarm_count"] = sum(
                    1 for a in self._alarms.values() if a["turbine_id"] == turbine["id"] and a["active"]
                )

    def _sync_alarm(self, turbine_id: str, code: str, text: str, severity: str, active: bool) -> None:
        key = "%s|%s" % (turbine_id, code)
        existing = self._alarms.get(key)
        if active and (existing is None or not existing["active"]):
            self._alarms[key] = {
                "turbine_id": turbine_id, "code": code, "text": text,
                "severity": severity, "active": True,
                "started_at": utc_now(), "cleared_at": None,
            }
        elif not active and existing and existing["active"]:
            existing["active"] = False
            existing["cleared_at"] = utc_now()

    # ---------- 只读查询接口（对齐同事 twin_store 的返回结构）----------
    def list_turbines(self) -> List[Dict]:
        with self._lock:
            return [dict(t, telemetry=dict(t["telemetry"])) for t in self._turbines.values()]

    def get_turbine(self, turbine_id: str) -> Optional[Dict]:
        with self._lock:
            t = self._turbines.get(turbine_id)
            return dict(t, telemetry=dict(t["telemetry"])) if t else None

    def list_alarms(self, turbine_id: Optional[str] = None, active_only: bool = False) -> List[Dict]:
        with self._lock:
            items = list(self._alarms.values())
        if turbine_id:
            items = [a for a in items if a["turbine_id"] == turbine_id]
        if active_only:
            items = [a for a in items if a["active"]]
        items.sort(key=lambda a: (not a["active"], a["started_at"]), reverse=True)
        return [dict(a) for a in items[:200]]

    def summary(self) -> Dict:
        turbines = self.list_turbines()
        active = self.list_alarms(active_only=True)
        total_power = sum(float(t["telemetry"].get("power_kw", 0)) for t in turbines)
        available = sum(1 for t in turbines if t["status"] != "offline")
        return {
            "turbine_count": len(turbines),
            "available_count": available,
            "active_alarm_count": len(active),
            "total_power_kw": round(total_power, 1),
            "availability_pct": round(available / len(turbines) * 100, 1) if turbines else 0,
            "updated_at": utc_now(),
        }


# 单例，供 app.py 引用。
_service: Optional[TwinService] = None


def get_service() -> TwinService:
    global _service
    if _service is None:
        _service = TwinService()
        _service.start()
    return _service


# ============================================================
# 上游接入：直连同事数字孪生服务（数字孪生/service/twin_api.py，默认 :8090）。
# 优先走同事真实服务；不可达时回退到上面的本地移植版 TwinService。
# ============================================================
import json as _json
import os as _os
import urllib.request as _urlreq
import urllib.error as _urlerr

UPSTREAM_BASE = _os.getenv("TWIN_UPSTREAM", "http://127.0.0.1:8090")
UPSTREAM_TIMEOUT = float(_os.getenv("TWIN_UPSTREAM_TIMEOUT", "2.0"))

# 前端机组号 B0N ↔ 同事机组号 SITE-A-WT-00N（同事仅 8 台，B09/B10 无对应）。
def _to_upstream_id(turbine_id: str) -> Optional[str]:
    if turbine_id and turbine_id.startswith("B") and turbine_id[1:].isdigit():
        n = int(turbine_id[1:])
        if 1 <= n <= 8:
            return "SITE-A-WT-%03d" % n
    return None


def _upstream_get(path: str):
    url = UPSTREAM_BASE.rstrip("/") + path
    try:
        with _urlreq.urlopen(url, timeout=UPSTREAM_TIMEOUT) as resp:
            if resp.status != 200:
                return None
            return _json.loads(resp.read().decode("utf-8"))
    except (_urlerr.URLError, OSError, ValueError, TimeoutError):
        return None


# 同事测点缺 generator_temp_c / voltage_v / current_a，按功率派生补齐，保证前端字段口径一致。
def _normalize_upstream_turbine(turbine_id: str, data: dict) -> dict:
    tm = dict(data.get("telemetry", {}))
    power = float(tm.get("power_kw", 0))
    tm.setdefault("generator_temp_c", round(64 + power / 6250 * 12, 1))
    tm.setdefault("voltage_v", 690)
    tm.setdefault("current_a", round(power / 1.2, 0))
    return {
        "id": turbine_id,  # 回填前端机组号
        "site_id": data.get("site_id", "SITE-A"),
        "name": "%s号风机" % turbine_id,
        "model": data.get("model", ""),
        "rated_power_kw": data.get("rated_power_kw", 6250),
        "status": data.get("status", "running"),
        "telemetry": tm,
        "active_alarm_count": data.get("active_alarm_count", 0),
        "updated_at": data.get("updated_at", utc_now()),
        "source": "upstream",
    }


def fetch_turbine(turbine_id: str) -> Optional[dict]:
    up_id = _to_upstream_id(turbine_id)
    if up_id:
        data = _upstream_get("/api/v1/turbines/%s" % up_id)
        if data and data.get("telemetry"):
            return _normalize_upstream_turbine(turbine_id, data)
    # 回退本地移植版
    local = get_service().get_turbine(turbine_id)
    if local:
        local["source"] = "local"
    return local


def fetch_turbines() -> dict:
    """返回 B01–B10 全量测点：上游可达则 B01–B08 用同事真实数据，B09/B10 及回退用本地移植模型。

    供首页大屏 / 场级总览的孪生实景动画批量取数（每台单独直连成本高，这里一次拉齐）。
    返回 {"items": [...], "source": "upstream"|"local"}，只要有一台命中上游即标记 upstream。
    """
    up_items = _upstream_get("/api/v1/turbines")
    up_map = {}
    if up_items and isinstance(up_items.get("items"), list):
        for item in up_items["items"]:
            if item.get("id"):
                up_map[item["id"]] = item

    result = []
    any_upstream = False
    for local in get_service().list_turbines():
        up_id = _to_upstream_id(local["id"])
        data = up_map.get(up_id) if up_id else None
        if data and data.get("telemetry"):
            result.append(_normalize_upstream_turbine(local["id"], data))
            any_upstream = True
        else:
            local["source"] = "local"
            result.append(local)
    return {"items": result, "source": "upstream" if any_upstream else "local"}


def fetch_summary() -> dict:
    data = _upstream_get("/api/v1/summary")
    if data:
        data["source"] = "upstream"
        return data
    s = get_service().summary()
    s["source"] = "local"
    return s


def upstream_online() -> bool:
    return _upstream_get("/healthz") is not None

