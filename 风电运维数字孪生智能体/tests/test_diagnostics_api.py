import json
import sys
import unittest
from pathlib import Path


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from service.diagnostics_api import diagnose


class DiagnosticsTest(unittest.TestCase):
    def test_gearbox_combined_signal_is_high_risk(self):
        payload = {
            "turbine_id": "WT-001",
            "alarms": [
                {"text": "齿轮箱油温高", "active": True},
                {"text": "齿轮箱振动高", "active": True},
            ],
            "telemetry": {
                "gearbox_oil_temp_c": 91.4,
                "gearbox_vibration_rms": 6.2,
            },
            "maintenance_history": [],
        }

        result = diagnose(payload)

        self.assertIn(result["risk_level"], {"high", "critical"})
        self.assertEqual(result["safety_gate"], "human_confirmation")
        self.assertTrue(result["root_cause_hypotheses"])
        self.assertIn("maintenance_history", result["data_gaps"])

    def test_safety_alarm_stops_work(self):
        result = diagnose({"alarms": [{"text": "Emergency Stop active"}]})

        self.assertEqual(result["risk_level"], "critical")
        self.assertEqual(result["safety_gate"], "stop")
        self.assertTrue(any("停机" in action for action in result["recommended_actions"]))

    def test_string_json_inputs_are_supported(self):
        result = diagnose({
            "alarms": json.dumps([{"text": "偏航误差"}]),
            "telemetry": json.dumps({"wind_speed_mps": 10}),
            "maintenance_history": "[]",
        })

        self.assertEqual(result["risk_level"], "low")
        self.assertTrue(result["root_cause_hypotheses"])

    def test_offshore_work_without_weather_window_is_stopped(self):
        result = diagnose({
            "turbine_id": "OWT-01",
            "work_context": {
                "offshore_transfer": True,
                "weather_window_confirmed": False,
                "work_permit_confirmed": True,
            },
        })

        self.assertEqual(result["safety_gate"], "stop")
        self.assertTrue(any("天气窗口" in reason for reason in result["safety_reasons"]))

    def test_response_contains_data_quality_and_audit_versions(self):
        result = diagnose({"turbine_id": "WT-01", "alarms": []})

        self.assertIn(result["data_quality"]["grade"], {"good", "usable", "poor"})
        self.assertEqual(result["audit"]["ruleset_version"], result["ruleset_version"])


if __name__ == "__main__":
    unittest.main()
