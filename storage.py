# -*- coding: utf-8 -*-
"""任务与模板的本地JSON存取。"""
import json
import os
import uuid
from copy import deepcopy
from datetime import datetime

from task_packages import build_task_packages, build_task_packages_from_items

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
TEMPLATE_PATH = os.path.join(DATA_DIR, "parsed_template.json")
TASKS_DIR = os.path.join(DATA_DIR, "tasks")


def ensure_dirs():
    os.makedirs(TASKS_DIR, exist_ok=True)


def save_template(template):
    ensure_dirs()
    with open(TEMPLATE_PATH, "w", encoding="utf-8") as f:
        json.dump(template, f, ensure_ascii=False, indent=2)


def load_template():
    if not os.path.exists(TEMPLATE_PATH):
        return None
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as f:
        template = json.load(f)
    if "taskPackages" not in template:
        template["taskPackages"] = build_task_packages(template["stages"])
        save_template(template)
    return template


def template_exists():
    return os.path.exists(TEMPLATE_PATH)


def _task_path(task_id):
    return os.path.join(TASKS_DIR, f"{task_id}.json")


def create_task(template, fan_no, inspector, inspect_date, user_mode, turbine_model="明阳 MY2.0-121"):
    ensure_dirs()
    task_id = uuid.uuid4().hex[:12]
    item_list = []
    for stage in template["stages"]:
        for item in stage["items"]:
            item_list.append(
                {
                    "itemId": item["itemId"],
                    "stage": item["stageName"],
                    "stageNo": item["stageNo"],
                    "serialNo": item["serialNo"],
                    "content": item["content"],
                    "needPhoto": item.get("needPhoto", False),
                    "illustrationImages": item.get("illustrationImages", []),
                    "status": "未检查",
                    "remark": "",
                    "photoUrls": [],
                    "finishTime": None,
                }
            )
    task = {
        "taskId": task_id,
        "fanModel": turbine_model,
        "turbineModel": turbine_model,
        "turbineId": fan_no,
        "fanNo": fan_no,
        "inspector": inspector,
        "inspectDate": inspect_date,
        "userMode": user_mode,
        "totalStages": template["totalStages"],
        "totalItems": template["totalItems"],
        "status": "进行中",
        "currentItemIndex": 0,
        "taskPackages": deepcopy(
            template.get("taskPackages") or build_task_packages(template["stages"])
        ),
        "itemList": item_list,
        "createdAt": datetime.now().isoformat(timespec="seconds"),
    }
    save_task(task)
    return task


def save_task(task):
    ensure_dirs()
    with open(_task_path(task["taskId"]), "w", encoding="utf-8") as f:
        json.dump(task, f, ensure_ascii=False, indent=2)


def load_task(task_id):
    path = _task_path(task_id)
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        task = json.load(f)
    if "taskPackages" not in task:
        task["taskPackages"] = build_task_packages_from_items(task["itemList"])
        save_task(task)
    return task


def list_tasks():
    ensure_dirs()
    tasks = []
    for fname in sorted(os.listdir(TASKS_DIR), reverse=True):
        if fname.endswith(".json"):
            with open(os.path.join(TASKS_DIR, fname), "r", encoding="utf-8") as f:
                t = json.load(f)
                tasks.append(
                    {
                        "taskId": t["taskId"],
                        "fanNo": t["fanNo"],
                        "inspector": t["inspector"],
                        "inspectDate": t["inspectDate"],
                        "status": t["status"],
                        "createdAt": t.get("createdAt"),
                    }
                )
    tasks.sort(key=lambda task: task.get("createdAt") or "", reverse=True)
    return tasks
