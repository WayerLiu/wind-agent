"""Drone inspection endpoints."""
from fastapi import APIRouter

from app.models.drone import DroneTrajectoriesResponse
from app.services import data_service

router = APIRouter(prefix="/drones", tags=["drones"])


@router.get(
    "/trajectories",
    response_model=DroneTrajectoriesResponse,
    summary="获取无人机巡检飞行轨迹",
)
def get_trajectories(farm_id: str = "onshore_01") -> DroneTrajectoriesResponse:
    """返回指定风场的无人机巡检模拟飞行轨迹，含气象观测点位与安全飞行区域叠加。"""
    return data_service.get_drone_trajectories(farm_id)
