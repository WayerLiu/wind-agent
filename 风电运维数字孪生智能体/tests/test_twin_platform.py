import json
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path

from service.agent_service import ask_agent
from service.twin_api import create_server
from service.twin_simulator import SEED_TURBINES
from service.twin_store import TwinStore


class TwinPlatformTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database = Path(self.temp_dir.name) / "test.db"
        self.store = TwinStore(self.database)
        self.store.seed(SEED_TURBINES[:2])

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_store_summary_and_work_order(self):
        summary = self.store.summary()
        self.assertEqual(summary["turbine_count"], 2)

        order = self.store.create_work_order({
            "turbine_id": SEED_TURBINES[0]["id"],
            "title": "检查偏航系统",
            "description": "核对偏航误差趋势",
        })

        self.assertEqual(order["status"], "draft")
        self.assertEqual(len(self.store.list_work_orders()), 1)

    def test_local_agent_uses_twin_context(self):
        turbine_id = SEED_TURBINES[0]["id"]
        self.store.sync_alarm(turbine_id, "YAW_ERROR", "偏航误差", "warning", True)

        result = ask_agent(self.store, turbine_id, "偏航告警如何排查？")

        self.assertEqual(result["source"], "local_rules")
        self.assertEqual(result["turbine_id"], turbine_id)
        self.assertTrue(result["root_cause_hypotheses"])

    def test_http_api_and_static_frontend(self):
        server = create_server("127.0.0.1", 0, self.database, start_simulator=False)
        server.app.store.seed(SEED_TURBINES[:2])
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base_url = f"http://127.0.0.1:{server.server_address[1]}"
        try:
            with urllib.request.urlopen(f"{base_url}/api/v1/turbines") as response:
                body = json.loads(response.read().decode("utf-8"))
            self.assertEqual(len(body["items"]), 2)

            request = urllib.request.Request(
                f"{base_url}/api/v1/work-orders",
                data=json.dumps({"turbine_id": SEED_TURBINES[0]["id"], "title": "测试工单"}).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(request) as response:
                self.assertEqual(response.status, 201)

            with urllib.request.urlopen(f"{base_url}/") as response:
                html = response.read().decode("utf-8")
            self.assertIn("风电运维数字孪生智能体", html)
        finally:
            server.shutdown()
            server.server_close()
            server.app.stop()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
