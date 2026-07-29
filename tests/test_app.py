# -*- coding: utf-8 -*-
import copy
import io
import os
import sys
import tempfile
import unittest

PROJECT_DIR = os.path.dirname(os.path.dirname(__file__))
if PROJECT_DIR not in sys.path:
    sys.path.insert(0, PROJECT_DIR)

import assistant_service
import parser
import storage
from app import app
from task_packages import build_task_packages


class InspectionAppTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.template = parser.parse_document()

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_template_path = storage.TEMPLATE_PATH
        self.original_tasks_dir = storage.TASKS_DIR
        storage.TEMPLATE_PATH = os.path.join(self.temp_dir.name, "template.json")
        storage.TASKS_DIR = os.path.join(self.temp_dir.name, "tasks")
        storage.save_template(copy.deepcopy(self.template))
        app.config.update(TESTING=True)
        self.client = app.test_client()

    def tearDown(self):
        storage.TEMPLATE_PATH = self.original_template_path
        storage.TASKS_DIR = self.original_tasks_dir
        os.environ.pop("ASSISTANT_PROVIDER", None)
        self.temp_dir.cleanup()

    def create_task(self, mode="newbie"):
        response = self.client.post(
            "/api/tasks",
            json={
                "fanNo": "TEST-01",
                "inspector": "测试员",
                "inspectDate": "2026-07-16",
                "userMode": mode,
            },
        )
        self.assertEqual(response.status_code, 200)
        return response.get_json()

    def test_parser_and_packages_cover_all_items_once(self):
        self.assertEqual(self.template["totalStages"], 14)
        self.assertEqual(self.template["totalItems"], 109)
        packages = build_task_packages(self.template["stages"])
        item_ids = [item_id for package in packages for item_id in package["itemIds"]]
        source_ids = [
            item["itemId"]
            for stage in self.template["stages"]
            for item in stage["items"]
        ]
        self.assertEqual(len(packages), 6)
        self.assertEqual(item_ids, source_ids)
        self.assertEqual(len(set(item_ids)), 109)
        self.assertEqual([len(package["itemIds"]) for package in packages], [7, 25, 27, 22, 18, 10])

    def test_legacy_template_and_task_are_backfilled(self):
        legacy_template = copy.deepcopy(self.template)
        legacy_template.pop("taskPackages")
        storage.save_template(legacy_template)
        self.assertEqual(len(storage.load_template()["taskPackages"]), 6)

        task = self.create_task()
        task.pop("taskPackages")
        storage.save_task(task)
        loaded = storage.load_task(task["taskId"])
        self.assertEqual(len(loaded["taskPackages"]), 6)

    def test_newbie_can_only_open_current_package(self):
        task = self.create_task("newbie")
        current = self.client.post(f"/api/tasks/{task['taskId']}/packages/tower-entry/open")
        future = self.client.post(f"/api/tasks/{task['taskId']}/packages/tower-electrical/open")
        self.assertEqual(current.status_code, 200)
        self.assertEqual(future.status_code, 403)
        self.assertEqual(future.get_json()["currentPackageId"], "tower-entry")

    def test_veteran_can_open_any_package_at_first_unfinished_item(self):
        task = self.create_task("veteran")
        target_package = task["taskPackages"][3]
        first_item_id = target_package["itemIds"][0]
        response = self.client.post(
            f"/api/tasks/{task['taskId']}/packages/{target_package['packageId']}/open"
        )
        self.assertEqual(response.status_code, 200)
        opened = response.get_json()["task"]
        self.assertEqual(opened["itemList"][opened["currentItemIndex"]]["itemId"], first_item_id)

    def test_package_open_skips_finished_items(self):
        task = self.create_task("veteran")
        first_package = task["taskPackages"][0]
        first_item = task["itemList"][0]
        first_item["status"] = "正常"
        storage.save_task(task)
        response = self.client.post(
            f"/api/tasks/{task['taskId']}/packages/{first_package['packageId']}/open"
        )
        opened = response.get_json()["task"]
        self.assertEqual(opened["itemList"][opened["currentItemIndex"]]["itemId"], first_package["itemIds"][1])

    def test_preset_assistant_and_capabilities(self):
        task = self.create_task()
        response = self.client.post(
            "/api/assistant/message",
            json={"taskId": task["taskId"], "message": "当前进度"},
        )
        data = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["provider"], "preset")
        self.assertIn("0/109", data["reply"])

        os.environ["ASSISTANT_PROVIDER"] = "external"
        self.assertEqual(assistant_service.get_provider().name, "preset")
        capabilities = self.client.get("/api/integrations/capabilities").get_json()
        self.assertFalse(capabilities["assistant"]["externalConnected"])
        self.assertEqual(capabilities["assistant"]["provider"], "preset")

    def test_mutating_assistant_action_requires_confirmation(self):
        task = self.create_task()
        response = self.client.post(
            "/api/assistant/message",
            json={"taskId": task["taskId"], "message": "当前项正常"},
        )
        action = response.get_json()["suggestedActions"][0]
        self.assertEqual(action["action"], "mark_normal")
        self.assertTrue(action["requiresConfirmation"])
        unchanged = storage.load_task(task["taskId"])
        self.assertEqual(unchanged["itemList"][0]["status"], "未检查")

    def test_remote_voice_placeholder(self):
        response = self.client.post("/api/voice/transcribe", data={})
        self.assertEqual(response.status_code, 501)
        self.assertEqual(response.get_json()["code"], "provider_unavailable")

    def test_required_photo_blocks_newbie_until_upload(self):
        task = self.create_task("newbie")
        task["itemList"][0]["needPhoto"] = True
        storage.save_task(task)
        item_id = task["itemList"][0]["itemId"]
        status = self.client.post(
            f"/api/tasks/{task['taskId']}/items/{item_id}/status",
            json={"status": "正常", "remark": ""},
        )
        self.assertEqual(status.status_code, 200)
        blocked = self.client.post(
            f"/api/tasks/{task['taskId']}/nav", json={"action": "next"}
        )
        self.assertEqual(blocked.status_code, 409)
        uploaded = self.client.post(
            f"/api/tasks/{task['taskId']}/items/{item_id}/photo",
            data={"photo": (io.BytesIO(b"fake-jpeg"), "现场.jpg")},
            content_type="multipart/form-data",
        )
        self.assertEqual(uploaded.status_code, 200)
        advanced = self.client.post(
            f"/api/tasks/{task['taskId']}/nav", json={"action": "next"}
        )
        self.assertEqual(advanced.status_code, 200)

    def test_voice_bulk_normal_and_export_regression(self):
        newbie = self.create_task("newbie")
        voice = self.client.post(
            f"/api/tasks/{newbie['taskId']}/voice-command",
            json={"text": "这里漏油了"},
        )
        self.assertEqual(voice.status_code, 200)
        voice_item = voice.get_json()["task"]["itemList"][0]
        self.assertEqual(voice_item["status"], "异常")
        self.assertEqual(voice_item["remark"], "这里漏油了")

        veteran = self.create_task("veteran")
        bulk = self.client.post(
            f"/api/tasks/{veteran['taskId']}/stage/1/bulk-normal"
        )
        self.assertEqual(bulk.status_code, 200)
        stage_items = [item for item in bulk.get_json()["itemList"] if item["stageNo"] == 1]
        self.assertTrue(all(item["status"] == "正常" for item in stage_items))

        exported = self.client.get(f"/api/tasks/{veteran['taskId']}/export")
        self.assertEqual(exported.status_code, 200)
        self.assertTrue(exported.data.startswith(b"PK"))


if __name__ == "__main__":
    unittest.main()
