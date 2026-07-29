"""Agent chat endpoint."""
from fastapi import APIRouter, Depends

from app.models.chat import ChatRequest, ChatResponse
from app.services.agent_service import AgentService, get_agent_service

router = APIRouter(prefix="/agent", tags=["agent"])


@router.post("/chat", response_model=ChatResponse, summary="风电运维智能体对话")
async def chat(
    req: ChatRequest,
    service: AgentService = Depends(get_agent_service),
) -> ChatResponse:
    """接收用户 message 与 context_id（如风机编号），返回智能体回复文本。"""
    return await service.chat(req)
