# 风电运维智能体与数字孪生系统 —— 后端

FastAPI 后端服务，为数字孪生前端提供风机遥测、无人机巡检轨迹与运维智能体对话接口。

## 快速开始

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env         # 按需填写 OpenAI / Dify 密钥；默认 mock 无需密钥
uvicorn app.main:app --reload --port 8000
```

打开交互式文档：<http://localhost:8000/docs>

## 目录结构

```
backend/
├── requirements.txt
├── .env.example
└── app/
    ├── main.py                 # 应用入口 + CORS + 路由注册
    ├── core/
    │   └── config.py           # 环境变量配置 (Pydantic Settings)
    ├── models/                 # Pydantic 数据模型
    │   ├── turbine.py
    │   ├── drone.py
    │   └── chat.py
    ├── services/               # 业务逻辑层
    │   ├── data_service.py     # 风机 / 无人机 Mock 数据
    │   └── agent_service.py    # 智能体（mock/openai/dify 可切换）
    └── routers/                # 路由层
        ├── turbines.py
        ├── drones.py
        └── agent.py
```

## 核心接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/turbines` | 5 台风机的实时状态（经纬度、状态、功率等） |
| GET | `/api/drones/trajectories` | 无人机巡检轨迹 + 气象观测 + 安全飞行区 |
| POST | `/api/agent/chat` | 运维智能体对话（`message` + `context_id`） |
| GET | `/health` | 健康检查 |

## 智能体后端切换

在 `.env` 中设置 `LLM_PROVIDER`：

- `mock`（默认）：返回占位诊断文本，无需密钥
- `openai`：填 `OPENAI_API_KEY`（兼容 OpenAI-compatible 端点，改 `OPENAI_BASE_URL`）
- `dify`：填 `DIFY_API_KEY`

真实接入点位于 `app/services/agent_service.py` 的 `_chat_openai` / `_chat_dify` 方法，
任一 provider 调用失败会自动降级回 mock 并在响应 `metadata` 中标注。

## 示例请求

```bash
curl -X POST http://localhost:8000/api/agent/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"WT-002 为什么功率下降？","context_id":"WT-002"}'
```
