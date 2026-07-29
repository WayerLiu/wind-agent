"""结构化领域模型 —— 供意图路由器返回给前端渲染。

这些模型对应三大痛点场景的结构化输出（尤其是 SCADA 根因分析要求的
结构化 JSON），随 ChatResponse.metadata 一并下发，前端既可渲染 Markdown
文本，也可直接消费结构化字段做表格/图表。
"""
from __future__ import annotations

from enum import Enum
from typing import List

from pydantic import BaseModel, Field

from app.models.turbine import GeoCoordinate


class Intent(str, Enum):
    """智能体意图枚举。"""
    MAINTENANCE_MANUAL = "maintenance_manual"   # 查阅维护手册（RAG）
    SCADA_RCA = "scada_rca"                     # SCADA 根因分析（告警降噪）
    BLADE_REPORT = "blade_report"               # 叶片巡检报告（视觉缺陷）
    # —— Task 2 新增 6 大痛点 ——
    SAFETY_CONTROL = "safety_control"           # 高空作业与安监管控
    PITCH_YAW_DEGRADATION = "pitch_yaw_degradation"  # 偏航变桨系统劣化诊断
    POWER_PREDICTION = "power_prediction"       # 功率预测与弃风优化
    GEARBOX_WARNING = "gearbox_warning"         # 齿轮箱/主轴承早期预警
    DATA_SILO = "data_silo"                     # 多源异构数据孤岛
    OFFSHORE_LOGISTICS = "offshore_logistics"   # 海上天气窗口与交通排程
    GENERAL = "general"                         # 自由对话


# ---------------- SCADA 根因分析结构化 JSON ---------------- #
class SuspectPoint(BaseModel):
    """建议排查点。"""
    component: str = Field(..., description="涉及部件")
    action: str = Field(..., description="排查/处置动作")
    priority: str = Field(..., description="优先级：high/medium/low")


class ScadaRootCause(BaseModel):
    """SCADA 根因分析结构化结果（核心故障现象 + 建议排查点）。"""
    context_id: str | None = Field(None, description="诊断对象，如风机编号")
    raw_alarm_count: int = Field(..., description="原始告警条数")
    aggregated_alarm_count: int = Field(..., description="降噪聚合后条数")
    core_phenomenon: str = Field(..., description="核心故障现象")
    root_cause: str = Field(..., description="判定根因")
    confidence: float = Field(..., ge=0, le=1, description="根因置信度")
    suspect_points: List[SuspectPoint] = Field(
        default_factory=list, description="建议排查点列表"
    )


# ---------------- 叶片巡检缺陷分级 ---------------- #
class BladeDefect(BaseModel):
    defect_id: str
    blade: str = Field(..., description="叶片编号，如 1#")
    position_m: float = Field(..., description="沿叶展位置 (m)")
    defect_type: str = Field(..., description="缺陷类型，如 雷击裂纹")
    size_desc: str = Field(..., description="尺寸描述，如 裂纹 2cm")
    level: int = Field(..., ge=1, le=5, description="损伤定级 1-5")
    confidence: float = Field(..., ge=0, le=1)


class BladeInspectionReport(BaseModel):
    context_id: str | None = None
    image_count: int = Field(..., description="分析图像数")
    defects: List[BladeDefect] = Field(default_factory=list)


# ---------------- RAG 检索引用 ---------------- #
class RagCitation(BaseModel):
    title: str
    section: str
    source: str
    score: float = Field(..., ge=0, le=1, description="相似度得分")


# ================================================================== #
# Task 2 —— 6 大痛点结构化模型
# ================================================================== #

# ---------------- 1) 高空作业与安监管控 ---------------- #
class SafetyViolation(BaseModel):
    """单条安监违规识别结果。"""
    violation_id: str
    snapshot_url: str = Field(..., description="违规截图 URL")
    content: str = Field(..., description="识别内容，如 未佩戴安全带")
    person_id: str = Field(..., description="人员标识")
    location: GeoCoordinate = Field(..., description="人员坐标")
    altitude_m: float = Field(..., description="作业高度 (m)", ge=0)
    severity: str = Field(..., description="严重程度：high/medium/low")
    timestamp: str = Field(..., description="识别时间 ISO-8601")


class SafetyAlertMetadata(BaseModel):
    context_id: str | None = None
    monitored_workers: int = Field(..., description="在监作业人数")
    violation_count: int = Field(..., description="违规条数")
    violations: List[SafetyViolation] = Field(default_factory=list)


# ---------------- 2) 偏航/变桨系统劣化诊断 ---------------- #
class TimeSeriesPoint(BaseModel):
    """时序点：横轴时间，纵轴角度偏差。"""
    t: str = Field(..., description="时间戳")
    value: float = Field(..., description="角度偏差 (度)")


class PitchYawDegradationMetadata(BaseModel):
    context_id: str | None = None
    subsystem: str = Field(..., description="子系统：yaw / pitch")
    metric_unit: str = Field("deg", description="纵轴单位")
    series: List[TimeSeriesPoint] = Field(
        default_factory=list, description="偏差时序（横轴时间，纵轴角度）"
    )
    degradation_index: float = Field(
        ..., ge=0, le=1, description="劣化评估系数（0 健康 ~ 1 严重）"
    )
    trend: str = Field(..., description="趋势：stable/worsening")
    recommendation: str = Field(..., description="处置建议")


# ---------------- 3) 功率预测与弃风优化 ---------------- #
class PowerForecastPoint(BaseModel):
    hour: str = Field(..., description="预测时刻，如 08:00")
    predicted_kw: float = Field(..., description="预测功率 (kW)", ge=0)
    available_kw: float = Field(..., description="理论可发功率 (kW)", ge=0)


class PowerPredictionMetadata(BaseModel):
    context_id: str | None = None
    horizon_hours: int = Field(24, description="预测时长（小时）")
    weather_score: float = Field(..., ge=0, le=100, description="气象综合评分")
    curtailment_recovery_kwh: float = Field(
        ..., description="预计可挽回弃风电量 (kWh)", ge=0
    )
    forecast: List[PowerForecastPoint] = Field(
        default_factory=list, description="未来 N 小时预测功率曲线"
    )


# ---------------- 4) 齿轮箱/主轴承早期预警 ---------------- #
class SpectrumBand(BaseModel):
    """振动频谱异常频段。"""
    band_hz: str = Field(..., description="频段，如 120-160Hz")
    amplitude: float = Field(..., description="幅值 (mm/s)")
    baseline: float = Field(..., description="基线幅值 (mm/s)")
    fault_feature: str = Field(..., description="对应故障特征，如 内圈剥落")


class GearboxWarningMetadata(BaseModel):
    context_id: str | None = None
    component: str = Field(..., description="部件：gearbox / main_bearing")
    overall_vibration: float = Field(..., description="总振动烈度 (mm/s)")
    abnormal_bands: List[SpectrumBand] = Field(default_factory=list)
    remaining_useful_days: int = Field(..., description="劣化趋势预测剩余可用天数")
    risk_level: str = Field(..., description="风险等级：high/medium/low")


# ---------------- 5) 多源异构数据孤岛 ---------------- #
class DataSourceAlign(BaseModel):
    source: str = Field(..., description="数据源，如 ERP/SCADA/Weather")
    record_count: int = Field(..., description="记录数")
    align_latency_ms: float = Field(..., description="对齐耗时 (ms)")
    status: str = Field(..., description="对齐状态：aligned/delayed/failed")


class DataSiloMetadata(BaseModel):
    context_id: str | None = None
    total_sources: int = Field(..., description="接入数据源数量")
    total_align_latency_ms: float = Field(..., description="总对齐耗时 (ms)")
    sources: List[DataSourceAlign] = Field(default_factory=list)


# ---------------- 6) 海上天气窗口与交通排程 ---------------- #
class WeatherWindowDay(BaseModel):
    date: str = Field(..., description="日期 YYYY-MM-DD")
    window: str = Field(..., description="适航等级：green/yellow/red")
    wave_height_m: float = Field(..., description="有效波高 (m)")
    wind_speed_ms: float = Field(..., description="风速 (m/s)")
    workable_hours: float = Field(..., description="可作业时长 (h)", ge=0)


class OffshoreLogisticsMetadata(BaseModel):
    context_id: str | None = None
    farm_id: str | None = None
    recommended_vessel: str = Field(..., description="推荐出海船只类型")
    next_workable_date: str | None = Field(None, description="最近适航日期")
    windows: List[WeatherWindowDay] = Field(
        default_factory=list, description="未来 7 天适航窗口图谱"
    )
