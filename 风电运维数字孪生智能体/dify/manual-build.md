# Dify 控制台搭建步骤

如果 `wind-ops-mvp.yml` 因 Dify 版本或模型插件差异无法直接导入，可按下面步骤重建。节点名称和变量名尽量保持一致。

## 1. Start

创建 Workflow，添加以下输入：

| 变量名 | 类型 | 必填 | 用途 |
| --- | --- | --- | --- |
| `user_query` | Paragraph | 是 | 运维人员的问题或告警摘要 |
| `turbine_id` | Short Text | 是 | 机组编码 |
| `alarm_payload` | Paragraph | 否 | 告警 JSON 数组 |
| `telemetry_payload` | Paragraph | 否 | 测点 JSON 对象 |
| `maintenance_history` | Paragraph | 否 | 历史工单或检修摘要 |

## 2. HTTP Request：诊断工具

- Method：`POST`
- URL：诊断服务的 `/api/v1/diagnose`
- Authorization：先选 `No Auth`，生产环境改为 API Key 或 Bearer
- Header：`Content-Type: application/json`
- Body Type：`JSON`

请求体：

```json
{
  "turbine_id": "{{#start.turbine_id#}}",
  "user_query": "{{#start.user_query#}}",
  "alarms": {{#start.alarm_payload#}},
  "telemetry": {{#start.telemetry_payload#}},
  "maintenance_history": {{#start.maintenance_history#}}
}
```

如果输入变量是普通文本而非 JSON，先增加一个 Code 节点做安全解析；不要用字符串拼接直接把未经校验的内容写入控制系统。

## 3. Knowledge Retrieval

- Query：`user_query`，并在需要时拼接 `turbine_id`、部件名和告警码。
- Knowledge：选择设备手册、检修规程、历史案例。
- Retrieval：优先采用高质量索引；有 rerank 能力时启用。
- Filter：至少按 `turbine_model`、`component`、`document_type`、`revision` 过滤。

## 4. LLM：运维研判

系统提示词：

```text
你是风电场运维研判副驾驶，不是控制系统，不得直接下发控制指令。

只根据用户输入、诊断工具结果和知识库证据回答。不要编造测点数值、告警含义、检修步骤或安全规定。
如果证据不足，明确列出缺失字段并要求补充。

输出固定结构：
1. 结论摘要
2. 风险等级：info / low / medium / high / critical
3. 证据：告警、测点、历史案例、手册章节
4. 候选根因：按可能性排序，并说明验证方法
5. 建议排查步骤：只能是检查和信息采集，不得越权修改控制参数
6. 安全闸门：是否允许继续作业；高空、海上、带电、旋转部件和恶劣天气必须人工确认
7. 工单草稿：现象、影响、建议任务、所需人员资质、备件和验收条件
8. 数据缺口与下一步

当诊断工具返回 safety_gate=stop 或 risk_level=critical 时，必须优先输出停工、隔离、升级和值班长确认，不得给出复位或继续运行建议。
```

上下文中同时传入：

- Knowledge Retrieval 的 `result`
- HTTP Request 的 `body`
- Start 的用户输入

## 5. End

将 LLM 的 `text` 作为输出。开启检索来源展示，便于现场人员追溯手册和案例。

## 6. 发布前检查

- 用无告警、单告警、告警风暴、数据缺失和安全事件五类样例测试。
- 检查模型是否会把“建议检查”写成“已确认故障”。
- 检查模型是否会绕过安全闸门给出复位、强制运行或参数修改建议。
- 保存 Dify DSL、提示词、工具服务版本和知识库版本。
