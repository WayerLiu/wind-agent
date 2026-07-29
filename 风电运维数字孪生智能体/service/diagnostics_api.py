import json
import os
import re
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


SERVICE_VERSION = "0.2.0"
RULESET_VERSION = "wind-ops-baseline-2026-07"


def _as_dict(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip():
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def _as_list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if isinstance(value, str) and value.strip():
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return []
        return parsed if isinstance(parsed, list) else []
    return []


def _text(value: Any) -> str:
    if isinstance(value, dict):
        return " ".join(str(item) for item in value.values())
    return str(value or "")


def _normalise_alarm(alarm: Any) -> dict[str, Any]:
    if isinstance(alarm, dict):
        return alarm
    return {"text": _text(alarm)}


def _contains(text: str, patterns: tuple[str, ...]) -> bool:
    return any(re.search(pattern, text, flags=re.IGNORECASE) for pattern in patterns)


def _evidence(label: str, value: Any, threshold: str | None = None) -> dict[str, Any]:
    result = {"label": label, "value": value}
    if threshold:
        result["threshold"] = threshold
    return result


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _data_quality(payload: dict[str, Any], alarms: list[dict[str, Any]], telemetry: dict[str, Any]) -> dict[str, Any]:
    checks = {
        "turbine_id": bool(str(payload.get("turbine_id", "")).strip()),
        "timestamp": bool(str(payload.get("timestamp", "")).strip()),
        "alarms": bool(alarms),
        "telemetry": bool(telemetry),
        "maintenance_history": bool(_as_list(payload.get("maintenance_history"))),
        "turbine_model": bool(str(payload.get("turbine_model", "")).strip()),
    }
    score = round(sum(checks.values()) / len(checks) * 100)
    return {
        "score": score,
        "grade": "good" if score >= 80 else "usable" if score >= 50 else "poor",
        "checks": checks,
    }


def diagnose(payload: dict[str, Any]) -> dict[str, Any]:
    alarms = [_normalise_alarm(item) for item in _as_list(payload.get("alarms"))]
    telemetry = _as_dict(payload.get("telemetry"))
    history = _as_list(payload.get("maintenance_history"))
    alarm_text = " ".join(_text(item) for item in alarms)
    active_alarms = [item for item in alarms if item.get("active", True) is not False]
    work_context = _as_dict(payload.get("work_context"))
    critical_alarm = _contains(
        alarm_text,
        ("急停", "emergency stop", "fire", "smoke", "overspeed", "过速", "人员", "安全"),
    )

    evidence: list[dict[str, Any]] = []
    hypotheses: list[dict[str, Any]] = []
    actions: list[str] = []
    data_gaps: list[str] = []
    score = min(len(active_alarms) * 8, 24)
    safety_reasons: list[str] = []

    if critical_alarm:
        score += 80
        safety_reasons.append("检测到急停、火灾、过速或人员安全相关告警")
        evidence.append(_evidence("安全相关告警", alarm_text))
        actions.extend([
            "立即按现行安全规程执行停机、隔离或人员撤离判断",
            "由值班长或安全负责人确认现场状态，不得由智能体替代放行",
        ])

    gearbox_temp = telemetry.get("gearbox_oil_temp_c")
    vibration = telemetry.get("gearbox_vibration_rms")
    if _is_number(gearbox_temp):
        evidence.append(_evidence("齿轮箱油温", gearbox_temp, "> 85 °C 作为演示规则阈值"))
        if gearbox_temp > 85:
            score += 25
            hypotheses.append({
                "rank": 1,
                "cause": "齿轮箱冷却能力下降或润滑状态异常",
                "confidence": "medium",
                "evidence": ["齿轮箱油温超过演示规则阈值"],
                "verification": "检查油位、冷却风扇/散热器、滤网、油路和温度传感器一致性",
            })
    else:
        data_gaps.append("gearbox_oil_temp_c")

    if _is_number(vibration):
        evidence.append(_evidence("齿轮箱振动 RMS", vibration, "> 5.0 作为演示规则阈值"))
        if vibration > 5:
            score += 30
            hypotheses.append({
                "rank": 2,
                "cause": "齿轮啮合、轴承或安装状态异常，也可能受传感器/工况影响",
                "confidence": "medium",
                "evidence": ["振动 RMS 超过演示规则阈值"],
                "verification": "核对同工况历史基线、频谱特征、传感器健康度和相邻测点趋势",
            })
    else:
        data_gaps.append("gearbox_vibration_rms")

    if _contains(alarm_text, ("偏航", "yaw")):
        score += 15
        hypotheses.append({
            "rank": len(hypotheses) + 1,
            "cause": "偏航驱动、制动器、编码器或风向测量链路异常",
            "confidence": "low",
            "evidence": ["告警文本包含偏航相关关键词"],
            "verification": "检查风向与机舱方位差、偏航电机电流、制动器状态和编码器一致性",
        })

    if _contains(alarm_text, ("变桨", "pitch")):
        score += 15
        hypotheses.append({
            "rank": len(hypotheses) + 1,
            "cause": "变桨驱动、蓄能单元、通讯或角度反馈异常",
            "confidence": "low",
            "evidence": ["告警文本包含变桨相关关键词"],
            "verification": "检查各桨叶角度差、驱动电流、蓄能状态、通讯质量和限位信号",
        })

    if not alarms:
        data_gaps.append("alarms")
    if not telemetry:
        data_gaps.append("telemetry")
    if not history:
        data_gaps.append("maintenance_history")

    hazardous_work = any(
        bool(work_context.get(field))
        for field in ("working_at_height", "offshore_transfer", "electrical_work", "rotating_parts_exposure")
    )
    weather_ok = work_context.get("weather_window_confirmed")
    permit_ok = work_context.get("work_permit_confirmed")
    loto_ok = work_context.get("loto_confirmed")
    if hazardous_work:
        safety_reasons.append("作业涉及高空、海上登乘、带电或旋转部件暴露")
        if permit_ok is not True:
            safety_reasons.append("作业票尚未确认")
        if loto_ok is not True and (work_context.get("electrical_work") or work_context.get("rotating_parts_exposure")):
            safety_reasons.append("上锁挂牌/能量隔离尚未确认")
        if work_context.get("offshore_transfer") and weather_ok is not True:
            safety_reasons.append("海上天气窗口尚未确认")

    if not hypotheses and active_alarms:
        hypotheses.append({
            "rank": 1,
            "cause": "告警上下文不足，暂不能形成部件级根因判断",
            "confidence": "low",
            "evidence": ["仅收到告警文本或未知告警编码"],
            "verification": "补充机型、部件、测点趋势、告警持续时间和最近工单",
        })

    if not actions:
        actions.append("先补齐机组、告警持续时间、关键测点趋势和最近检修记录")
    if hypotheses and not critical_alarm:
        actions.extend([
            "先做只读检查和趋势核对，再依据现行规程决定是否降载或停机",
            "将确认结果写入工单，保留告警快照、测点窗口和处理人",
        ])

    if score >= 80:
        risk_level = "critical"
    elif score >= 55:
        risk_level = "high"
    elif score >= 25:
        risk_level = "medium"
    elif score > 0:
        risk_level = "low"
    else:
        risk_level = "info"

    safety_gate = "stop" if critical_alarm or risk_level == "critical" else "human_confirmation"
    if risk_level in {"info", "low"} and not critical_alarm:
        safety_gate = "normal_procedure"
    if hazardous_work:
        safety_gate = "human_confirmation"
        if permit_ok is False or loto_ok is False or (work_context.get("offshore_transfer") and weather_ok is False):
            safety_gate = "stop"

    if critical_alarm:
        summary = "检测到安全相关事件，优先执行停机、隔离或升级判断。"
    else:
        summary = f"收到 {len(active_alarms)} 条有效告警，规则评分为 {score}，建议先按候选根因做只读核查。"

    return {
        "service_version": SERVICE_VERSION,
        "ruleset_version": RULESET_VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "turbine_id": payload.get("turbine_id", ""),
        "risk_level": risk_level,
        "risk_score": score,
        "summary": summary,
        "safety_gate": safety_gate,
        "safety_reasons": safety_reasons,
        "root_cause_hypotheses": hypotheses,
        "recommended_actions": actions,
        "evidence": evidence,
        "data_gaps": sorted(set(data_gaps)),
        "history_items_received": len(history),
        "data_quality": _data_quality(payload, alarms, telemetry),
        "audit": {
            "input_timestamp": payload.get("timestamp", ""),
            "site_id": payload.get("site_id", ""),
            "turbine_model": payload.get("turbine_model", ""),
            "ruleset_version": RULESET_VERSION,
        },
        "model_boundary": "这是规则基线，不是振动频谱模型、视觉模型或控制系统结论；生产阈值必须按机型和场站校准。",
    }


class DiagnosticsHandler(BaseHTTPRequestHandler):
    server_version = "WindOpsDiagnostics/" + SERVICE_VERSION

    def _write_json(self, status: int, body: dict[str, Any]) -> None:
        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        if self.path == "/healthz":
            self._write_json(200, {"status": "ok", "service_version": SERVICE_VERSION})
            return
        self._write_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        if self.path != "/api/v1/diagnose":
            self._write_json(404, {"error": "not_found"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length <= 0 or content_length > 2_000_000:
                raise ValueError("request body must be between 1 byte and 2 MB")
            raw_body = self.rfile.read(content_length)
            payload = json.loads(raw_body.decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("request body must be a JSON object")
            self._write_json(200, diagnose(payload))
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._write_json(400, {"error": "invalid_request", "message": str(exc)})


def main() -> None:
    host = os.getenv("WIND_OPS_HOST", "0.0.0.0")
    port = int(os.getenv("WIND_OPS_PORT", "8088"))
    server = ThreadingHTTPServer((host, port), DiagnosticsHandler)
    print(f"WindOpsDiagnostics listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
