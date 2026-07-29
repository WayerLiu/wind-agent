# -*- coding: utf-8 -*-
"""风机登机巡检智能辅助智能体 - Flask应用入口。"""
import os
import re
from datetime import datetime

from flask import Flask, jsonify, request, send_file, send_from_directory

import assistant_service
import excel_export
import wind_farm_export
import parser as docx_parser
import storage
import twin_service
from task_packages import build_task_packages

BASE_DIR = os.path.dirname(__file__)
STATIC_DIR = os.path.join(BASE_DIR, "static")
UPLOAD_DIR = os.path.join(STATIC_DIR, "uploads")
ALLOWED_PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp"}

app = Flask(__name__, static_folder=STATIC_DIR, static_url_path="/static")


# ---------- 静态页面 ----------
@app.route("/")
def index():
    return send_from_directory(STATIC_DIR, "index.html")


# ---------- 文档解析 ----------
@app.route("/api/parse", methods=["POST"])
def api_parse():
    try:
        template = docx_parser.parse_document()
    except Exception as e:
        return jsonify({"error": f"文档解析失败：{e}，请检查文档格式是否为标准 Word/PDF 文件"}), 400
    storage.save_template(template)
    return jsonify(template)


@app.route("/api/template", methods=["GET"])
def api_get_template():
    template = storage.load_template()
    if template is None:
        return jsonify({"error": "尚未解析文档，请先调用 /api/parse"}), 404
    return jsonify(template)


@app.route("/api/template", methods=["PUT"])
def api_put_template():
    template = request.get_json(force=True)
    if not template or "stages" not in template:
        return jsonify({"error": "模板格式不正确"}), 400
    template["totalStages"] = len(template["stages"])
    template["totalItems"] = sum(len(s["items"]) for s in template["stages"])
    try:
        template["taskPackages"] = build_task_packages(template["stages"])
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    storage.save_template(template)
    return jsonify(template)


# ---------- 任务管理 ----------
@app.route("/api/tasks", methods=["POST"])
def api_create_task():
    body = request.get_json(force=True) or {}
    fan_no = (body.get("fanNo") or "").strip()
    inspector = (body.get("inspector") or "").strip()
    inspect_date = (body.get("inspectDate") or "").strip()
    user_mode = body.get("userMode") or "newbie"
    turbine_model = (body.get("turbineModel") or body.get("fanModel") or "明阳 MY2.0-121").strip()

    if not fan_no or not inspector or not inspect_date:
        return jsonify({"error": "风机编号、巡检人员、巡检日期均为必填"}), 400
    if user_mode not in ("newbie", "veteran"):
        return jsonify({"error": "userMode 必须为 newbie 或 veteran"}), 400

    template = storage.load_template()
    if template is None:
        return jsonify({"error": "尚未解析文档，请先调用 /api/parse"}), 404

    task = storage.create_task(template, fan_no, inspector, inspect_date, user_mode, turbine_model)
    return jsonify(task)


@app.route("/api/tasks", methods=["GET"])
def api_list_tasks():
    return jsonify(storage.list_tasks())


@app.route("/api/tasks/<task_id>", methods=["GET"])
def api_get_task(task_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    return jsonify(task)


def _find_item(task, item_id):
    for item in task["itemList"]:
        if item["itemId"] == item_id:
            return item
    return None


def _find_package(task, package_id):
    for package in task.get("taskPackages", []):
        if package["packageId"] == package_id:
            return package
    return None


def _first_unfinished_package(task):
    items = {item["itemId"]: item for item in task["itemList"]}
    for package in task.get("taskPackages", []):
        if any(items[item_id]["status"] == "未检查" for item_id in package["itemIds"]):
            return package
    return None


def _refresh_task_status(task):
    statuses = [item["status"] for item in task["itemList"]]
    if statuses and all(status != "未检查" for status in statuses):
        task["status"] = "已完成"
    elif any(status != "未检查" for status in statuses):
        task["status"] = "进行中"


# ---------- 任务包导航 ----------
@app.route(
    "/api/tasks/<task_id>/packages/<package_id>/open",
    methods=["POST"],
)
def api_open_package(task_id, package_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404

    package = _find_package(task, package_id)
    if package is None:
        return jsonify({"error": "任务包不存在"}), 404

    current_package = _first_unfinished_package(task)
    if (
        task["userMode"] == "newbie"
        and current_package is not None
        and package_id != current_package["packageId"]
    ):
        return jsonify(
            {
                "error": f"新人模式请先完成“{current_package['name']}”",
                "currentPackageId": current_package["packageId"],
            }
        ), 403

    item_indexes = {
        item["itemId"]: index for index, item in enumerate(task["itemList"])
    }
    target_item_id = next(
        (
            item_id
            for item_id in package["itemIds"]
            if task["itemList"][item_indexes[item_id]]["status"] == "未检查"
        ),
        package["itemIds"][0],
    )
    task["currentItemIndex"] = item_indexes[target_item_id]
    storage.save_task(task)
    return jsonify({"task": task, "package": package})


# ---------- 导航 ----------
@app.route("/api/tasks/<task_id>/nav", methods=["POST"])
def api_nav(task_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404

    body = request.get_json(force=True) or {}
    action = body.get("action")
    idx = task["currentItemIndex"]
    total = len(task["itemList"])

    if action == "next":
        if task["userMode"] == "newbie":
            current = task["itemList"][idx]
            if current["needPhoto"] and not current["photoUrls"]:
                return jsonify({"error": "该检查项为必拍照点位，请先上传现场照片再进入下一步"}), 409
            if current["status"] == "未检查":
                return jsonify({"error": "请先标记当前检查项状态（正常/异常）后再进入下一步"}), 409
        if idx >= total - 1:
            return jsonify({"error": "已到达最后一步"}), 409
        task["currentItemIndex"] = idx + 1
    elif action == "prev":
        if idx <= 0:
            return jsonify({"error": "已到达第一步"}), 409
        task["currentItemIndex"] = idx - 1
    elif action == "jump":
        if task["userMode"] == "newbie":
            return jsonify({"error": "新人模式下不可跳步，请按顺序执行"}), 403
        target = body.get("target")
        target_idx = None
        if isinstance(target, int):
            if 0 <= target < total:
                target_idx = target
        elif isinstance(target, str):
            for i, item in enumerate(task["itemList"]):
                if item["itemId"] == target:
                    target_idx = i
                    break
            if target_idx is None:
                for i, item in enumerate(task["itemList"]):
                    if item["stage"] == target:
                        target_idx = i
                        break
        if target_idx is None:
            return jsonify({"error": "未找到目标检查项/阶段，跳转已取消"}), 404
        task["currentItemIndex"] = target_idx
    else:
        return jsonify({"error": "未知的导航动作"}), 400

    _refresh_task_status(task)
    storage.save_task(task)
    return jsonify(task)


# ---------- 状态更新 ----------
@app.route("/api/tasks/<task_id>/items/<item_id>/status", methods=["POST"])
def api_update_item_status(task_id, item_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    item = _find_item(task, item_id)
    if item is None:
        return jsonify({"error": "检查项不存在"}), 404

    body = request.get_json(force=True) or {}
    status = body.get("status")
    if status not in ("正常", "异常"):
        return jsonify({"error": "status 必须为 正常 或 异常"}), 400

    item["status"] = status
    item["remark"] = body.get("remark", item.get("remark", ""))
    item["finishTime"] = datetime.now().isoformat(timespec="seconds")

    _refresh_task_status(task)
    storage.save_task(task)
    return jsonify(task)


@app.route("/api/tasks/<task_id>/stage/<int:stage_no>/bulk-normal", methods=["POST"])
def api_bulk_normal(task_id, stage_no):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    if task["userMode"] != "veteran":
        return jsonify({"error": "批量标记仅在老手模式下可用"}), 403

    now = datetime.now().isoformat(timespec="seconds")
    matched = False
    for item in task["itemList"]:
        if item["stageNo"] == stage_no:
            matched = True
            if item["status"] == "未检查":
                item["status"] = "正常"
                item["finishTime"] = now
    if not matched:
        return jsonify({"error": "未找到该阶段"}), 404

    _refresh_task_status(task)
    storage.save_task(task)
    return jsonify(task)


# ---------- 照片上传 ----------
@app.route("/api/tasks/<task_id>/items/<item_id>/photo", methods=["POST"])
def api_upload_photo(task_id, item_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    item = _find_item(task, item_id)
    if item is None:
        return jsonify({"error": "检查项不存在"}), 404

    if "photo" not in request.files:
        return jsonify({"error": "未收到照片文件"}), 400
    file = request.files["photo"]
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_PHOTO_EXT:
        return jsonify({"error": "仅支持 jpg/jpeg/png/webp 格式照片"}), 400

    task_dir = os.path.join(UPLOAD_DIR, task_id)
    os.makedirs(task_dir, exist_ok=True)

    safe_stage = re.sub(r"[^\w一-鿿-]", "_", item["stage"])
    timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
    fname = f"{task['fanNo']}-{safe_stage}-{item['serialNo']}-{timestamp}{ext}"
    fname = re.sub(r"[^\w一-鿿.-]", "_", fname)
    fpath = os.path.join(task_dir, fname)
    file.save(fpath)

    url = f"/static/uploads/{task_id}/{fname}"
    item["photoUrls"].append(url)
    storage.save_task(task)
    return jsonify(task)


# ---------- 语音指令 ----------
COMPLETE_PATTERNS = [
    r"当前项(完成|正常)",
    r"第(\d+)项(完成|正常)",
    r"(.+?)(系统)?(检查完毕|检查完成|没问题|正常)",
]
DEFECT_KEYWORDS = ["漏油", "松动", "磨损超标", "异响", "锈蚀", "破损", "开裂", "脱落"]
NAV_NEXT = ["下一步", "下一项", "next"]
NAV_PREV = ["上一步", "上一项", "prev"]
NAV_JUMP_PATTERN = r"跳到(.+?)(系统)?$"


def _match_voice_command(text, task):
    text = text.strip()
    idx = task["currentItemIndex"]
    current = task["itemList"][idx]

    if text in NAV_NEXT:
        return {"type": "nav", "action": "next"}
    if text in NAV_PREV:
        return {"type": "nav", "action": "prev"}

    m = re.search(NAV_JUMP_PATTERN, text)
    if m:
        return {"type": "nav", "action": "jump", "target": m.group(1)}

    for kw in DEFECT_KEYWORDS:
        if kw in text:
            return {"type": "status", "itemId": current["itemId"], "status": "异常", "remark": text}

    m = re.search(r"第(\d+)项(完成|正常)", text)
    if m:
        serial = int(m.group(1))
        for item in task["itemList"]:
            if item["stageNo"] == current["stageNo"] and item["serialNo"] == serial:
                return {"type": "status", "itemId": item["itemId"], "status": "正常"}

    if any(w in text for w in ("完成", "正常", "没问题", "检查完毕", "检查完成")):
        for item in task["itemList"]:
            if item["stage"] and item["stage"] in text:
                return {"type": "status", "itemId": item["itemId"], "status": "正常"}
        return {"type": "status", "itemId": current["itemId"], "status": "正常"}

    return None


@app.route("/api/tasks/<task_id>/voice-command", methods=["POST"])
def api_voice_command(task_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404

    body = request.get_json(force=True) or {}
    text = (body.get("text") or "").strip()
    if not text:
        return jsonify({"error": "未识别到语音文本，请手动勾选"}), 400

    matched = _match_voice_command(text, task)
    if matched is None:
        return jsonify({"error": f"未识别到对应检查项：“{text}”，请手动勾选", "matched": False}), 200

    if matched["type"] == "nav":
        idx = task["currentItemIndex"]
        total = len(task["itemList"])
        if matched["action"] == "next":
            if task["userMode"] == "newbie":
                current = task["itemList"][idx]
                if current["needPhoto"] and not current["photoUrls"]:
                    return jsonify({"error": "该检查项为必拍照点位，请先上传现场照片", "matched": True}), 409
                if current["status"] == "未检查":
                    return jsonify({"error": "请先标记当前检查项状态", "matched": True}), 409
            if idx >= total - 1:
                return jsonify({"error": "已到达最后一步", "matched": True}), 409
            task["currentItemIndex"] = idx + 1
        elif matched["action"] == "prev":
            if idx <= 0:
                return jsonify({"error": "已到达第一步", "matched": True}), 409
            task["currentItemIndex"] = idx - 1
        elif matched["action"] == "jump":
            if task["userMode"] == "newbie":
                return jsonify({"error": "新人模式下不可跳步", "matched": True}), 403
            target = matched["target"]
            target_idx = None
            for i, item in enumerate(task["itemList"]):
                if target in item["stage"]:
                    target_idx = i
                    break
            if target_idx is None:
                return jsonify({"error": f"未找到阶段：{target}", "matched": True}), 404
            task["currentItemIndex"] = target_idx
        storage.save_task(task)
        return jsonify({"matched": True, "task": task})

    if matched["type"] == "status":
        item = _find_item(task, matched["itemId"])
        item["status"] = matched["status"]
        if "remark" in matched:
            item["remark"] = matched["remark"]
        item["finishTime"] = datetime.now().isoformat(timespec="seconds")
        _refresh_task_status(task)
        storage.save_task(task)
        return jsonify({"matched": True, "task": task})

    return jsonify({"error": "指令处理失败", "matched": False}), 200


# ---------- 助手与能力接口 ----------
@app.route("/api/assistant/message", methods=["POST"])
def api_assistant_message():
    body = request.get_json(force=True) or {}
    task = None
    task_id = body.get("taskId")
    if task_id:
        task = storage.load_task(task_id)
        if task is None:
            return jsonify({"error": "任务不存在"}), 404

    context = assistant_service.build_context(
        task,
        package_id=body.get("packageId"),
        item_id=body.get("itemId"),
    )
    provider = assistant_service.get_provider()
    return jsonify(provider.reply(body.get("message", ""), context))


@app.route("/api/integrations/capabilities", methods=["GET"])
def api_integration_capabilities():
    return jsonify(assistant_service.get_capabilities())


# ---------- 数字孪生实时测点（接入 数字孪生/ 服务，不可达则回退本地移植）----------
# 单机监控页优先拉这里的实时数据；上游同事服务(:8090)可达则直连，否则用本地移植模型。
@app.route("/api/twin/summary", methods=["GET"])
def api_twin_summary():
    return jsonify(twin_service.fetch_summary())


@app.route("/api/twin/turbines", methods=["GET"])
def api_twin_turbines():
    return jsonify(twin_service.fetch_turbines())


@app.route("/api/twin/turbines/<turbine_id>", methods=["GET"])
def api_twin_turbine(turbine_id):
    turbine = twin_service.fetch_turbine(turbine_id)
    if turbine is None:
        return jsonify({"error": "机组不存在"}), 404
    return jsonify(turbine)


@app.route("/api/twin/alarms", methods=["GET"])
def api_twin_alarms():
    svc = twin_service.get_service()
    active_only = request.args.get("active") == "1"
    turbine_id = request.args.get("turbine_id") or None
    return jsonify({"items": svc.list_alarms(turbine_id=turbine_id, active_only=active_only)})


@app.route("/api/voice/transcribe", methods=["POST"])
def api_voice_transcribe():
    return jsonify(
        {
            "error": "远程语音转写 provider 尚未配置，请使用浏览器语音识别或手动输入",
            "code": "provider_unavailable",
            "provider": None,
        }
    ), 501


# ---------- 导出 ----------
@app.route("/api/wind-farm/export", methods=["POST"])
def api_wind_farm_export():
    payload = request.get_json(force=True) or {}
    if not isinstance(payload.get("turbines"), list):
        return jsonify({"error": "缺少风机台账数据"}), 400
    output = wind_farm_export.build_workbook(payload)
    return send_file(
        output,
        as_attachment=True,
        download_name="风电场运维月报_2026-07.xlsx",
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@app.route("/api/tasks/<task_id>/export", methods=["GET"])
def api_export(task_id):
    task = storage.load_task(task_id)
    if task is None:
        return jsonify({"error": "任务不存在"}), 404
    buf = excel_export.export_to_bytes(task)
    fname = f"风机登机巡检表_{task['fanNo']}_{task['inspectDate']}.xlsx"
    return send_file(
        buf,
        as_attachment=True,
        download_name=fname,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


if __name__ == "__main__":
    storage.ensure_dirs()
    app.run(host="0.0.0.0", port=5050, debug=True)
