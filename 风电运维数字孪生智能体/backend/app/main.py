"""FastAPI application entrypoint.

Run locally:
    cd backend
    pip install -r requirements.txt
    cp .env.example .env        # 按需填写 LLM 密钥
    uvicorn app.main:app --reload --port 8000

Interactive docs at http://localhost:8000/docs
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import agent, drones, farms

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="风电运维智能体与数字孪生系统 —— 后端 API",
)

# --- CORS：允许 React 前端跨域访问 ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- 路由注册（统一挂载到 /api 前缀下）---
app.include_router(farms.router, prefix=settings.api_prefix)
app.include_router(drones.router, prefix=settings.api_prefix)
app.include_router(agent.router, prefix=settings.api_prefix)


@app.get("/health", tags=["system"], summary="健康检查")
def health() -> dict:
    return {"status": "ok", "provider": settings.llm_provider}
