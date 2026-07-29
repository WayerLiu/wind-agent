import json
import os
import urllib.error
import urllib.request
from typing import Any

from service.diagnostics_api import diagnose
from service.twin_store import TwinStore


def _local_report(question: str, turbine: dict[str, Any], alarms: list[dict[str, Any]]) -> dict[str, Any]:
    result = diagnose({
        "turbine_id": turbine["id"],
        "site_id": turbine["site_id"],
        "turbine_model": turbine["model"],
        "timestamp": turbine["telemetry_updated_at"],
        "user_query": question,
        "alarms": alarms,
        "telemetry": turbine["telemetry"],
        "maintenance_history": [],
        "work_context": {},
    })
    causes = [item["cause"] for item in result["root_cause_hypotheses"][:3]]
    result["answer"] = (
        f"{result['summary']} 风险等级为 {result['risk_level']}，安全闸门为 {result['safety_gate']}。"
        f"候选根因：{'；'.join(causes) if causes else '当前证据不足'}。"
        "建议先完成只读趋势核对和现场安全确认，再依据有效规程处置。"
    )
    result["source"] = "local_rules"
    return result


def _call_dify(question: str, turbine: dict[str, Any], alarms: list[dict[str, Any]]) -> dict[str, Any] | None:
    api_url = os.getenv("DIFY_API_URL", "").rstrip("/")
    api_key = os.getenv("DIFY_API_KEY", "")
    if not api_url or not api_key:
        return None
    payload = {
        "inputs": {
            "turbine_id": turbine["id"],
            "site_id": turbine["site_id"],
            "turbine_model": turbine["model"],
            "event_timestamp": turbine["telemetry_updated_at"],
            "alarm_payload": json.dumps(alarms, ensure_ascii=False),
            "telemetry_payload": json.dumps(turbine["telemetry"], ensure_ascii=False),
            "maintenance_history": "[]",
            "work_context": "{}",
        },
        "query": question,
        "response_mode": "blocking",
        "user": os.getenv("DIFY_USER", "local-twin-console"),
    }
    request = urllib.request.Request(
        f"{api_url}/chat-messages",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            body = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return None
    return {"answer": body.get("answer", ""), "source": "dify", "raw": body}


def ask_agent(store: TwinStore, turbine_id: str, question: str) -> dict[str, Any]:
    turbine = store.get_turbine(turbine_id)
    if not turbine:
        raise ValueError("unknown turbine_id")
    alarms = store.list_alarms(turbine_id=turbine_id, active_only=True)
    result = _call_dify(question, turbine, alarms) or _local_report(question, turbine, alarms)
    result["turbine_id"] = turbine_id
    store.record_agent_event(turbine_id, question, result, result["source"])
    return result
