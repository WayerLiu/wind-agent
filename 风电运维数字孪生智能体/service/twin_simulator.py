import math
import random
import threading
import time
from typing import Callable

from service.twin_store import TwinStore


SEED_TURBINES = [
    {
        "id": f"SITE-A-WT-{index:03d}",
        "site_id": "SITE-A",
        "name": f"海风 {index:02d}#",
        "model": "WT-6.25-海上",
        "rated_power_kw": 6250,
        "longitude": 121.08 + (index - 1) % 4 * 0.018,
        "latitude": 31.02 + (index - 1) // 4 * 0.018,
        "status": "running",
        "telemetry": {
            "wind_speed_mps": 9.5,
            "power_kw": 3600,
            "rotor_rpm": 9.8,
            "nacelle_direction_deg": 132,
            "gearbox_oil_temp_c": 61,
            "main_bearing_temp_c": 58,
            "gearbox_vibration_rms": 2.1,
            "pitch_angle_deg": 1.8,
            "yaw_error_deg": 2.2,
            "ambient_temp_c": 22,
        },
    }
    for index in range(1, 9)
]


class TwinSimulator:
    def __init__(self, store: TwinStore, publish: Callable[[dict], None], interval: float = 2.0) -> None:
        self.store = store
        self.publish = publish
        self.interval = interval
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._tick = 0

    def start(self) -> None:
        self.store.seed(SEED_TURBINES)
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._run, name="twin-simulator", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)

    def _run(self) -> None:
        while not self._stop.wait(self.interval):
            self._tick += 1
            updates = []
            for index, turbine in enumerate(self.store.list_turbines(), start=1):
                phase = self._tick / 8 + index * 0.6
                wind_speed = max(2.5, 9.5 + math.sin(phase) * 2.2 + random.uniform(-0.35, 0.35))
                power_ratio = min(1.0, max(0.0, (wind_speed - 3) / 9))
                anomaly = index == 3 and self._tick % 75 >= 38
                gearbox_temp = 61 + power_ratio * 13 + random.uniform(-0.8, 0.8)
                vibration = 2.0 + power_ratio * 1.1 + random.uniform(-0.15, 0.15)
                if anomaly:
                    gearbox_temp += 18
                    vibration += 3.2
                status = "alarm" if anomaly else "running"
                telemetry = {
                    "wind_speed_mps": round(wind_speed, 2),
                    "power_kw": round(turbine["rated_power_kw"] * power_ratio ** 2.1, 1),
                    "rotor_rpm": round(6.2 + power_ratio * 6.1, 2),
                    "nacelle_direction_deg": round((128 + math.sin(phase / 3) * 18) % 360, 1),
                    "gearbox_oil_temp_c": round(gearbox_temp, 1),
                    "main_bearing_temp_c": round(56 + power_ratio * 12 + random.uniform(-0.6, 0.6), 1),
                    "gearbox_vibration_rms": round(vibration, 2),
                    "pitch_angle_deg": round(1.2 + max(0, wind_speed - 11) * 2.5, 1),
                    "yaw_error_deg": round(abs(math.sin(phase * 1.4)) * 5.2, 1),
                    "ambient_temp_c": round(21.5 + math.sin(phase / 5) * 2, 1),
                }
                self.store.update_telemetry(turbine["id"], telemetry, status)
                self.store.sync_alarm(
                    turbine["id"], "GBX_TEMP_HIGH", "齿轮箱油温高", "warning", anomaly
                )
                self.store.sync_alarm(
                    turbine["id"], "GBX_VIBRATION_HIGH", "齿轮箱振动高", "alarm", anomaly
                )
                updates.append({"id": turbine["id"], "status": status, "telemetry": telemetry})
            self.publish({"type": "twin_update", "summary": self.store.summary(), "turbines": updates})
