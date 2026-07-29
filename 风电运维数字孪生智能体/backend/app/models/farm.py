"""Pydantic models for wind farms (multi-site management)."""
from enum import Enum
from typing import List

from pydantic import BaseModel, Field

from app.models.turbine import GeoCoordinate


class FarmType(str, Enum):
    ONSHORE = "onshore"     # 陆上
    OFFSHORE = "offshore"   # 近海/海上


class Farm(BaseModel):
    farm_id: str = Field(..., description="风场 ID，例如 onshore_01")
    name: str = Field(..., description="风场名称")
    type: FarmType = Field(..., description="风场类型：陆上 / 近海")
    center: GeoCoordinate = Field(..., description="风场中心坐标（用于地图 FlyTo）")
    turbine_count: int = Field(..., description="风机数量")
    total_capacity_mw: float = Field(..., description="装机容量 (MW)")
    # 建议的默认镜头，用于前端 FlyTo 时的纵深感
    default_zoom: float = Field(12.5, description="建议缩放级别")
    default_pitch: float = Field(60, description="建议俯仰角")
    default_bearing: float = Field(-20, description="建议方位角")


class FarmListResponse(BaseModel):
    total: int = Field(..., description="风场总数")
    farms: List[Farm]
