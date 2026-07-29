# -*- coding: utf-8 -*-
"""华润小风助手 provider；默认只运行本地确定性预设逻辑。"""
import os


class PresetAssistantProvider:
    name = "preset"

    def reply(self, message, context):
        text = (message or "").strip().lower()
        task = context.get("task")
        package = context.get("package")
        item = context.get("item")
        progress = _task_progress(task)

        if not text or any(word in text for word in ("你好", "您好", "嗨", "hello", "hi")):
            return _response(
                "你好，我是华润小风。本地预设助手已就绪，我可以说明当前进度、检查内容和下一处巡检地点。",
                "happy",
                "talking",
            )
        if any(word in text for word in ("你是谁", "介绍一下", "小风")):
            return _response(
                "我是华润小风，当前使用本地预设路线提供巡检提示，不会连接外部 AI 服务，也不会替你判定设备状态。",
                "happy",
                "talking",
            )
        if any(word in text for word in ("进度", "完成多少", "还剩多少")):
            if not task:
                return _response("当前还没有活动巡检任务，请先创建或恢复任务。", "calm", "idle")
            return _response(
                f"当前已完成 {progress['done']}/{progress['total']} 项，发现 {progress['abnormal']} 项异常，还剩 {progress['remaining']} 项。",
                "calm",
                "talking",
            )
        if any(word in text for word in ("当前检查项", "检查什么", "检查内容")):
            if not item:
                return _response("请先打开一个地点任务包，我再说明当前检查项。", "calm", "idle")
            photo_hint = " 该项需要现场拍照。" if item.get("needPhoto") else ""
            return _response(
                f"当前是{item['stage']}第{item['serialNo']}项：{item['content']}{photo_hint}",
                "focused",
                "talking",
            )
        if any(word in text for word in ("下一地点", "下一个地点", "推荐任务", "下一包")):
            next_package = _next_package(task)
            if not next_package:
                return _response("全部地点任务包已完成，可以进入汇总并导出巡检表。", "happy", "celebrate")
            return _response(
                f"建议下一步前往“{next_package['name']}”，位置是{next_package['location']}。",
                "focused",
                "talking",
            )
        if any(word in text for word in ("拍照", "照片", "留证")):
            if item and item.get("needPhoto") and not item.get("photoUrls"):
                return _response("当前项是必拍照点位，请先上传清晰的现场照片再继续。", "alert", "alert")
            return _response("照片用于现场留证。异常项建议同时填写具体备注并上传清晰照片。", "calm", "talking")
        if any(word in text for word in ("语音", "麦克风", "说话")):
            return _response(
                "语音默认使用浏览器自带识别能力；浏览器不可用时，请使用手动按钮或在这里输入文字。当前不会上传录音。",
                "calm",
                "talking",
            )
        if any(word in text for word in ("异常", "有问题", "故障")):
            actions = []
            if item:
                actions.append(
                    {
                        "action": "mark_abnormal",
                        "label": "标记当前项异常",
                        "requiresConfirmation": True,
                        "itemId": item["itemId"],
                    }
                )
            return _response(
                "发现异常时请标记当前项为异常，填写现象和位置，并拍照留证。提交前需要你确认。",
                "alert",
                "alert",
                actions,
            )
        if any(word in text for word in ("正常", "没问题", "完成当前")):
            actions = []
            if item:
                actions.append(
                    {
                        "action": "mark_normal",
                        "label": "标记当前项正常",
                        "requiresConfirmation": True,
                        "itemId": item["itemId"],
                    }
                )
            return _response(
                "请确认现场检查结果无异常后再标记为正常。这个动作需要你确认。",
                "focused",
                "talking",
                actions,
            )
        if any(word in text for word in ("下一步", "下一项", "继续")):
            return _response(
                "继续前请确认当前项已完成状态标记，必拍照项也已上传照片。",
                "focused",
                "talking",
                [{"action": "next_item", "label": "进入下一项", "requiresConfirmation": True}],
            )
        if any(word in text for word in ("帮助", "怎么用", "能做什么")):
            return _response(
                "你可以问我当前进度、当前检查内容、下一处地点、拍照要求、语音使用方式，以及正常或异常操作说明。",
                "happy",
                "talking",
            )
        if package:
            return _response(
                f"我没有匹配到这句话。当前位于“{package['name']}”，你可以问“当前进度”“检查什么”或“下一地点”。",
                "calm",
                "idle",
            )
        return _response(
            "我没有匹配到这句话。你可以问“当前进度”“下一地点”“怎么拍照”或“语音怎么用”。",
            "calm",
            "idle",
        )


class ExternalAssistantProvider:
    name = "external"

    def reply(self, message, context):
        raise RuntimeError("外部助手 provider 尚未配置")


def get_provider():
    configured = os.getenv("ASSISTANT_PROVIDER", "preset").strip().lower()
    if configured == "preset":
        return PresetAssistantProvider()
    return PresetAssistantProvider()


def get_capabilities():
    configured = os.getenv("ASSISTANT_PROVIDER", "preset").strip().lower()
    provider = get_provider()
    return {
        "assistant": {
            "available": True,
            "provider": provider.name,
            "configuredProvider": configured,
            "externalConnected": False,
            "mode": "deterministic_preset",
        },
        "voice": {
            "browserRecognition": True,
            "remoteTranscription": False,
            "audioUpload": False,
        },
    }


def build_context(task, package_id=None, item_id=None):
    package = None
    item = None
    if task:
        package = next(
            (entry for entry in task.get("taskPackages", []) if entry["packageId"] == package_id),
            None,
        )
        if item_id:
            item = next((entry for entry in task["itemList"] if entry["itemId"] == item_id), None)
        elif task.get("itemList"):
            item = task["itemList"][task.get("currentItemIndex", 0)]
    return {"task": task, "package": package, "item": item}


def _task_progress(task):
    if not task:
        return {"done": 0, "total": 0, "remaining": 0, "abnormal": 0}
    items = task["itemList"]
    done = sum(item["status"] != "未检查" for item in items)
    return {
        "done": done,
        "total": len(items),
        "remaining": len(items) - done,
        "abnormal": sum(item["status"] == "异常" for item in items),
    }


def _next_package(task):
    if not task:
        return None
    by_id = {item["itemId"]: item for item in task["itemList"]}
    for package in task.get("taskPackages", []):
        if any(by_id[item_id]["status"] == "未检查" for item_id in package["itemIds"]):
            return package
    return None


def _response(reply, emotion, animation, actions=None):
    return {
        "reply": reply,
        "emotion": emotion,
        "animation": animation,
        "suggestedActions": actions or [],
        "provider": "preset",
    }
