"""Pydantic models for drone inspection trajectories."""
from typing import List

from pydantic import BaseModel, Field

from app.models.turbine import GeoCoordinate


class TrajectoryPoint(BaseModel):
    """一个巡检航迹点。"""
    seq: int = Field(..., description="航迹点序号")
    coordinate: GeoCoordinate = Field(..., description="经纬度坐标")
    altitude_m: float = Field(..., description="海拔高度 (m)", ge=0)
    timestamp: str = Field(..., description="ISO-8601 时间戳")


class WeatherObservation(BaseModel):
    """气象观测点位。"""
    coordinate: GeoCoordinate
    altitude_m: float = Field(..., ge=0)
    wind_speed_ms: float = Field(..., description="风速 (m/s)", ge=0)
    wind_direction_deg: float = Field(..., description="风向 (度)", ge=0, le=360)
    temperature_c: float = Field(..., description="温度 (℃)")
    humidity_pct: float = Field(..., description="相对湿度 (%)", ge=0, le=100)


class SafeFlightZone(BaseModel):
    """安全飞行区域叠加信息（多边形围栏）。"""
    id: str
    name: str
    polygon: List[GeoCoordinate] = Field(..., description="围栏多边形顶点，按顺序闭合")
    max_altitude_m: float = Field(..., description="限高 (m)", gt=0)
    min_altitude_m: float = Field(0, description="限低 (m)", ge=0)


class DroneTrajectory(BaseModel):
    drone_id: str = Field(..., description="无人机编号")
    mission_name: str = Field(..., description="巡检任务名称")
    path: List[TrajectoryPoint] = Field(..., description="飞行轨迹")
    weather_observations: List[WeatherObservation] = Field(
        default_factory=list, description="气象观测点位"
    )


class DroneTrajectoriesResponse(BaseModel):
    trajectories: List[DroneTrajectory]
    safe_flight_zones: List[SafeFlightZone] = Field(
        default_factory=list, description="安全飞行区域叠加信息"
    )
