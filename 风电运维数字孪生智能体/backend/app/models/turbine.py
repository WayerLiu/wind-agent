"""Pydantic models for wind turbine domain objects."""
from enum import Enum
from typing import List

from pydantic import BaseModel, Field


class TurbineStatus(str, Enum):
    NORMAL = "normal"       # 正常
    WARNING = "warning"     # 告警
    OFFLINE = "offline"     # 离线


class GeoCoordinate(BaseModel):
    """WGS-84 经纬度坐标。"""
    lat: float = Field(..., description="纬度", ge=-90, le=90)
    lng: float = Field(..., description="经度", ge=-180, le=180)


class Turbine(BaseModel):
    id: str = Field(..., description="风机编号，例如 WT-001")
    farm_id: str = Field(..., description="所属风场 ID，例如 onshore_01")
    name: str = Field(..., description="风机名称")
    coordinate: GeoCoordinate = Field(..., description="经纬度坐标")
    status: TurbineStatus = Field(..., description="当前状态")
    power_kw: float = Field(..., description="实时功率 (kW)", ge=0)
    rated_power_kw: float = Field(..., description="额定功率 (kW)", gt=0)
    wind_speed_ms: float = Field(..., description="轮毂风速 (m/s)", ge=0)
    rotor_rpm: float = Field(..., description="风轮转速 (rpm)", ge=0)
    heading_deg: float = Field(0, description="机舱朝向 (度)，用于 3D 模型偏航", ge=0, le=360)
    alarm_message: str | None = Field(None, description="告警信息（若有）")


class TurbineListResponse(BaseModel):
    farm_id: str = Field(..., description="风场 ID")
    total: int = Field(..., description="风机总数")
    turbines: List[Turbine]
