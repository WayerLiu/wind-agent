"""Farm & farm-scoped turbine endpoints (multi-site management)."""
from fastapi import APIRouter, HTTPException

from app.models.farm import FarmListResponse
from app.models.turbine import TurbineListResponse
from app.services import data_service

router = APIRouter(prefix="/farms", tags=["farms"])


@router.get("", response_model=FarmListResponse, summary="获取风场列表")
def list_farms() -> FarmListResponse:
    """返回全部风场（内蒙古陆上 / 福建近海），含中心坐标与建议镜头。"""
    return data_service.get_farms()


@router.get(
    "/{farm_id}/turbines",
    response_model=TurbineListResponse,
    summary="获取指定风场的风机列表",
)
def list_farm_turbines(farm_id: str) -> TurbineListResponse:
    """返回指定风场内的风机 Mock 数据。farm_id 不存在时 404。"""
    if not data_service.farm_exists(farm_id):
        raise HTTPException(status_code=404, detail=f"风场不存在：{farm_id}")
    return data_service.get_turbines(farm_id)
