# 风电运维数字孪生智能体

一个可在本地直接运行的全栈风电运维数字孪生平台。项目使用 Python 标准库、SQLite 和原生 HTML/CSS/JavaScript，不需要 Node.js；当前电脑只需 Python 3.12 即可运行。

## 功能

- 八台海上风机的实时数字孪生场景与动态叶轮。
- 功率、风速、温度、振动、偏航等实时测点和趋势曲线。
- SCADA 模拟告警、活动告警中心和告警状态同步。
- 本地规则诊断、风险分级、候选根因、数据缺口与安全闸门。
- 可选接入 Dify Chatflow，实现知识库 RAG 和大模型研判。
- 检修工单草稿创建、SQLite 持久化和实时页面刷新。
- REST API 与 SSE 实时事件流，便于接入真实 SCADA、CMMS 和算法服务。

## 本地启动

```powershell
.\start-local.ps1
```

或者：

```powershell
python -m service.twin_api
```

浏览器打开：

```text
http://127.0.0.1:8090
```

平台会自动创建 `data/wind_twin.db`，并启动实时风场模拟器。第三号机组会周期性出现齿轮箱温度和振动异常，便于演示告警和智能体研判。

## Dify 接入

1. 在 Dify 导入 `dify/wind-ops-copilot.dify.yml`。
2. 替换知识库占位 ID，并为 LLM 节点选择模型。
3. Dify 与平台在同一 Docker 网络时，诊断 URL 使用 `http://wind-ops-twin:8090/api/v1/diagnose`。
4. 发布 Chatflow，获得应用 API Key。
5. 启动本平台前设置：

```powershell
$env:DIFY_API_URL = "http://你的-dify-api/v1"
$env:DIFY_API_KEY = "app-xxxxxxxx"
python -m service.twin_api
```

未配置 Dify 或 Dify 调用失败时，平台自动降级到本地规则诊断。

## Docker

当前环境没有安装 Docker，但容器配置已经提供：

```powershell
docker compose up --build
```

然后访问 `http://127.0.0.1:8090`。

## 主要目录

- `web/`：数字孪生驾驶舱前端。
- `service/twin_api.py`：静态页面、REST API 和 SSE 服务。
- `service/twin_store.py`：SQLite 数据层。
- `service/twin_simulator.py`：风机状态与告警模拟器。
- `service/agent_service.py`：本地诊断与 Dify 适配器。
- `service/diagnostics_api.py`：可解释规则诊断基线。
- `dify/wind-ops-copilot.dify.yml`：Dify Chatflow DSL。
- `data/knowledge/`：知识库演示资料。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/summary` | 风场总览指标 |
| GET | `/api/v1/turbines` | 机组与最新测点 |
| GET | `/api/v1/turbines/{id}` | 单机孪生状态 |
| GET | `/api/v1/alarms?active=1` | 活动告警 |
| GET | `/api/v1/events` | SSE 实时事件流 |
| POST | `/api/v1/diagnose` | 结构化规则诊断 |
| POST | `/api/v1/agent/ask` | 基于当前孪生状态进行研判 |
| GET/POST | `/api/v1/work-orders` | 查询或创建工单 |

## 测试

```powershell
python -m unittest discover -s tests -v
```

当前测试覆盖规则诊断、安全闸门、SQLite、智能体上下文、REST API、工单写入和静态前端。

## 生产扩展

- 将模拟器替换为 SCADA/OPC UA/MQTT/Kafka 数据适配器。
- 增加时序数据库，并保存历史测点而非仅保存最新快照。
- 接入振动频谱、叶片视觉、功率曲线和天气窗口模型。
- 接入真实 CMMS/EAM，实现审批后工单写入。
- 增加用户登录、角色权限、TLS、API 鉴权、审计和数据脱敏。
- 引入 Three.js/glTF 构建真实机舱、叶片和海上基础三维模型。

当前智能体只提供只读研判和工单草稿，不直接控制 PLC、SCADA、偏航、变桨或保护系统。生产阈值必须按真实机型和场站规程校准。
