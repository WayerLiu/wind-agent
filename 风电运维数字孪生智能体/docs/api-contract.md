# 诊断 API 契约

## `POST /api/v1/diagnose`

请求体：

```json
{
  "turbine_id": "SITE_A-WT-001",
  "site_id": "SITE_A",
  "turbine_model": "WT-6.25",
  "timestamp": "2026-07-25T10:30:00+08:00",
  "user_query": "齿轮箱油温和振动升高，是否需要检查？",
  "alarms": [{"code": "GBX_TEMP_HIGH", "text": "齿轮箱油温高", "active": true}],
  "telemetry": {"gearbox_oil_temp_c": 91.4, "gearbox_vibration_rms": 6.2},
  "maintenance_history": [],
  "work_context": {
    "working_at_height": false,
    "offshore_transfer": false,
    "electrical_work": false,
    "rotating_parts_exposure": true,
    "weather_window_confirmed": true,
    "work_permit_confirmed": true,
    "loto_confirmed": true
  }
}
```

关键响应字段：

| 字段 | 含义 |
| --- | --- |
| `risk_level` | `info/low/medium/high/critical` |
| `risk_score` | 演示规则分数，不是故障概率 |
| `safety_gate` | `normal_procedure/human_confirmation/stop` |
| `safety_reasons` | 触发人工确认或停止的原因 |
| `root_cause_hypotheses` | 候选根因、证据和验证方法 |
| `recommended_actions` | 只读检查与流程建议 |
| `data_quality` | 输入完整度评分与检查项 |
| `data_gaps` | 缺失字段 |
| `audit` | 机型、场站、输入时间和规则版本 |

## 生产扩展建议

- 将规则阈值配置从代码迁移到按机型/版本生效的配置中心。
- 增加 `trace_id`、调用方身份、数据来源和模型版本。
- 外部振动、视觉、功率曲线模型返回统一的证据、置信区间和适用边界。
- API 仅返回建议，不提供控制写入接口。
