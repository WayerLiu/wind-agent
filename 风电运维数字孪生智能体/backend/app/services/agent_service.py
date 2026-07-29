"""Agent service.

Central place to plug in a real LLM backend (OpenAI, Dify, or any
OpenAI-compatible endpoint). Currently defaults to a MOCK provider that delegates
to the IntentRouter (services/intent_router.py) for domain-flavoured, structured
responses, so the API contract is stable while the model integration is built out.

Switch providers via the LLM_PROVIDER env var: "mock" | "openai" | "dify".

── 未来接入真实算力 ──────────────────────────────────────────────────
provider=openai / dify 的方法已给出可用骨架。若要让真实 LLM 也具备"意图路由 +
RAG / SCADA-RCA / 叶片报告"能力，推荐把 IntentRouter 升级为 LangChain 的
Router Chain / LangGraph：分类节点决定走哪条子链，每条子链封装对应工具
（向量检索器 / 时序库查询 / 视觉识别微服务），最终由 LLM 生成话术。
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Tuple

import httpx

from app.core.config import Settings, get_settings
from app.models.chat import ChatRequest, ChatResponse
from app.services.intent_router import IntentRouter, get_intent_router

logger = logging.getLogger(__name__)

# 面向风电运维场景的系统提示词，作为后续接入真实 LLM 时的人设/约束
SYSTEM_PROMPT = (
    "你是一名风电场运维智能体，精通 SCADA 告警分析、故障诊断与巡检调度。"
    "回答需专业、简洁，并在可能时给出可执行的运维建议。"
)


class AgentService:
    """Orchestrates a chat turn against the configured LLM provider."""

    def __init__(
        self,
        settings: Settings | None = None,
        intent_router: IntentRouter | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        # 意图路由器：负责识别意图并分发到 RAG / SCADA-RCA / 叶片报告等 handler
        self.intent_router = intent_router or get_intent_router()

    async def chat(self, req: ChatRequest) -> ChatResponse:
        provider = self.settings.llm_provider.lower()
        try:
            if provider == "openai":
                reply, meta = await self._chat_openai(req)
            elif provider == "dify":
                reply, meta = await self._chat_dify(req)
            else:
                reply, meta = self._chat_mock(req)
                provider = "mock"
        except Exception as exc:  # noqa: BLE001 - degrade gracefully to mock
            logger.exception("LLM provider '%s' failed, falling back to mock", provider)
            reply, meta = self._chat_mock(req)
            meta = {**meta, "fallback_from": provider, "error": str(exc)}
            return ChatResponse(
                reply=reply,
                context_id=req.context_id,
                provider="mock",
                metadata=meta,
            )

        return ChatResponse(
            reply=reply, context_id=req.context_id, provider=provider, metadata=meta
        )

    # ------------------------------------------------------------------ #
    # Mock provider — delegates to the IntentRouter
    # ------------------------------------------------------------------ #
    def _chat_mock(self, req: ChatRequest) -> Tuple[str, Dict[str, Any]]:
        """走意图路由：识别意图 -> 分发 handler -> 返回 (markdown, 结构化 metadata)。"""
        _intent, text, meta = self.intent_router.route(req)
        return text, meta

    # ------------------------------------------------------------------ #
    # OpenAI (or OpenAI-compatible) provider — real integration point
    # ------------------------------------------------------------------ #
    async def _chat_openai(self, req: ChatRequest) -> Tuple[str, Dict[str, Any]]:
        if not self.settings.openai_api_key:
            raise RuntimeError("OPENAI_API_KEY 未配置")

        # 复用意图路由识别到的意图，注入 system prompt，引导真实 LLM 产出结构化报告
        intent = self.intent_router.detect_intent(req)
        messages = self._build_messages(req, intent.value)

        url = f"{self.settings.openai_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.settings.openai_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.settings.openai_model,
            "messages": messages,
            "temperature": 0.3,
        }
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
        reply = data["choices"][0]["message"]["content"].strip()
        return reply, {"intent": intent.value}

    # ------------------------------------------------------------------ #
    # Dify provider — real integration point
    # ------------------------------------------------------------------ #
    async def _chat_dify(self, req: ChatRequest) -> Tuple[str, Dict[str, Any]]:
        if not self.settings.dify_api_key:
            raise RuntimeError("DIFY_API_KEY 未配置")

        intent = self.intent_router.detect_intent(req)
        url = f"{self.settings.dify_base_url.rstrip('/')}/chat-messages"
        headers = {
            "Authorization": f"Bearer {self.settings.dify_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "inputs": {"context_id": req.context_id or "", "intent": intent.value},
            "query": req.message,
            "response_mode": "blocking",
            "user": req.context_id or "wind-ops-user",
        }
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
        reply = data.get("answer", "").strip()
        return reply, {"intent": intent.value}

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    def _build_messages(self, req: ChatRequest, intent: str | None = None) -> List[Dict[str, str]]:
        system = SYSTEM_PROMPT
        if req.context_id:
            system += f"\n当前诊断对象：风机 {req.context_id}。"
        if intent and intent != "general":
            system += (
                f"\n用户意图为『{intent}』，请输出结构化的 Markdown"
                "（可含表格与有序列表）分析报告。"
            )
        messages: List[Dict[str, str]] = [{"role": "system", "content": system}]
        messages.extend(req.history)
        messages.append({"role": "user", "content": req.message})
        return messages


# Module-level singleton for convenient DI in routers
_agent_service = AgentService()


def get_agent_service() -> AgentService:
    return _agent_service
