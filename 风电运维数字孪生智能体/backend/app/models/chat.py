"""Pydantic models for the O&M agent chat interface."""
from typing import Any, Dict, List

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(..., description="用户输入的消息", min_length=1)
    context_id: str | None = Field(
        None, description="当前上下文标识，例如风机编号 WT-001"
    )
    farm_id: str | None = Field(
        None, description="当前所在风场 ID，例如 offshore_01（部分意图依赖场站类型）"
    )
    action: str | None = Field(
        None,
        description="快捷指令意图，如 maintenance_manual / scada_rca / ...；为空表示自由对话",
    )
    history: List[Dict[str, str]] = Field(
        default_factory=list,
        description="可选的多轮对话历史，形如 [{'role':'user','content':'...'}]",
    )


class ChatResponse(BaseModel):
    reply: str = Field(..., description="智能体回复文本")
    context_id: str | None = Field(None, description="回显的上下文标识")
    provider: str = Field(..., description="产生该回复的后端：mock/openai/dify")
    metadata: Dict[str, Any] = Field(
        default_factory=dict, description="诊断/引用等附加信息"
    )
