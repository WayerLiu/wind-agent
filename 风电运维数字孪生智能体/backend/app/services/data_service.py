"""Mock data source for wind farms, turbines and drone trajectories.

In production this would be backed by a SCADA historian / time-series DB.
Here we return deterministic mock data suitable for driving the digital twin UI.

多场站：数据按 farm_id 组织，支持两个风场：
    - onshore_01  内蒙古陆上风电场（陆地坐标）
    - offshore_01 福建近海风电场（海面坐标）
"""
from typing import Dict, List

from app.models.drone import (
    DroneTrajectoriesResponse,
    DroneTrajectory,
    SafeFlightZone,
    TrajectoryPoint,
    WeatherObservation,
)
from app.models.farm import Farm, FarmListResponse, FarmType
from app.models.turbine import (
    GeoCoordinate,
    Turbine,
    TurbineListResponse,
    TurbineStatus,
)

# ------------------------------------------------------------------ #
# 风场基准坐标
# ------------------------------------------------------------------ #
# 内蒙古乌兰察布一带陆上风电场（陆地）
_ONSHORE_LAT, _ONSHORE_LNG = 41.2000, 113.1000
# 福建平潭外海近海风电场（海面）
_OFFSHORE_LAT, _OFFSHORE_LNG = 25.5000, 119.9000


# ------------------------------------------------------------------ #
# 风机 Mock 数据（按风场组织）
# ------------------------------------------------------------------ #
def _onshore_turbines() -> List[Turbine]:
    base_lat, base_lng, fid = _ONSHORE_LAT, _ONSHORE_LNG, "onshore_01"
    specs = [
        ("normal", 3120.0, 11.2, 12.4, 150, None),
        ("warning", 1450.0, 10.8, 9.1, 155, "变桨系统桨距角偏差过大，疑似变桨异常"),
        ("normal", 2980.0, 10.5, 12.1, 148, None),
        ("warning", 0.0, 12.0, 0.0, 152, "齿轮箱油温高，机组已触发保护停机"),
        ("normal", 3260.0, 11.9, 12.6, 151, None),
        ("normal", 3040.0, 11.0, 12.2, 149, None),
    ]
    turbines = []
    for i, (status, power, ws, rpm, heading, alarm) in enumerate(specs):
        turbines.append(
            Turbine(
                id=f"WT-{i + 1:03d}",
                farm_id=fid,
                name=f"{i + 1} 号风机",
                coordinate=GeoCoordinate(
                    lat=base_lat + 0.010 * (i % 3),
                    lng=base_lng + 0.014 * (i // 3) + 0.006 * (i % 3),
                ),
                status=TurbineStatus(status),
                power_kw=power,
                rated_power_kw=3300.0,
                wind_speed_ms=ws,
                rotor_rpm=rpm,
                heading_deg=float(heading),
                alarm_message=alarm,
            )
        )
    return turbines


def _offshore_turbines() -> List[Turbine]:
    base_lat, base_lng, fid = _OFFSHORE_LAT, _OFFSHORE_LNG, "offshore_01"
    specs = [
        ("normal", 5800.0, 13.4, 10.8, 95, None),
        ("normal", 6020.0, 13.9, 11.1, 98, None),
        ("warning", 3200.0, 12.5, 7.4, 92, "叶片结冰预警，输出功率显著下降"),
        ("normal", 5960.0, 13.6, 10.9, 96, None),
        ("offline", 0.0, 14.1, 0.0, 90, "海缆通信中断，机组失联"),
    ]
    turbines = []
    for i, (status, power, ws, rpm, heading, alarm) in enumerate(specs):
        turbines.append(
            Turbine(
                id=f"OWT-{i + 1:03d}",
                farm_id=fid,
                name=f"海上 {i + 1} 号风机",
                coordinate=GeoCoordinate(
                    lat=base_lat + 0.012 * (i % 3),
                    lng=base_lng + 0.018 * (i // 3) + 0.008 * (i % 3),
                ),
                status=TurbineStatus(status),
                power_kw=power,
                rated_power_kw=6500.0,
                wind_speed_ms=ws,
                rotor_rpm=rpm,
                heading_deg=float(heading),
                alarm_message=alarm,
            )
        )
    return turbines


# farm_id -> turbines
_TURBINES_BY_FARM: Dict[str, List[Turbine]] = {
    "onshore_01": _onshore_turbines(),
    "offshore_01": _offshore_turbines(),
}


# ------------------------------------------------------------------ #
# 风场清单
# ------------------------------------------------------------------ #
def _build_farms() -> List[Farm]:
    return [
        Farm(
            farm_id="onshore_01",
            name="内蒙古陆上风电场",
            type=FarmType.ONSHORE,
            center=GeoCoordinate(lat=_ONSHORE_LAT + 0.01, lng=_ONSHORE_LNG + 0.01),
            turbine_count=len(_TURBINES_BY_FARM["onshore_01"]),
            total_capacity_mw=round(
                sum(t.rated_power_kw for t in _TURBINES_BY_FARM["onshore_01"]) / 1000, 1
            ),
            default_zoom=12.2,
            default_pitch=60,
            default_bearing=-20,
        ),
        Farm(
            farm_id="offshore_01",
            name="福建近海风电场",
            type=FarmType.OFFSHORE,
            center=GeoCoordinate(lat=_OFFSHORE_LAT + 0.012, lng=_OFFSHORE_LNG + 0.012),
            turbine_count=len(_TURBINES_BY_FARM["offshore_01"]),
            total_capacity_mw=round(
                sum(t.rated_power_kw for t in _TURBINES_BY_FARM["offshore_01"]) / 1000, 1
            ),
            default_zoom=11.8,
            default_pitch=60,
            default_bearing=30,
        ),
    ]


_FARMS = _build_farms()


# ------------------------------------------------------------------ #
# 公开查询 API
# ------------------------------------------------------------------ #
def get_farms() -> FarmListResponse:
    return FarmListResponse(total=len(_FARMS), farms=_FARMS)


def farm_exists(farm_id: str) -> bool:
    return farm_id in _TURBINES_BY_FARM


def get_turbines(farm_id: str) -> TurbineListResponse:
    """返回指定风场的风机列表。未知 farm_id 返回空列表。"""
    turbines = _TURBINES_BY_FARM.get(farm_id, [])
    return TurbineListResponse(farm_id=farm_id, total=len(turbines), turbines=turbines)


def get_drone_trajectories(farm_id: str = "onshore_01") -> DroneTrajectoriesResponse:
    """按风场返回无人机巡检轨迹（沿该风场风机排布）。"""
    turbines = _TURBINES_BY_FARM.get(farm_id, [])
    if not turbines:
        return DroneTrajectoriesResponse(trajectories=[], safe_flight_zones=[])

    # 航迹沿该风场前若干台风机布点
    coords = [t.coordinate for t in turbines[:5]]
    path = [
        TrajectoryPoint(
            seq=i,
            coordinate=c,
            altitude_m=120.0 + 5.0 * i,
            timestamp=f"2026-07-26T08:{10 + i * 2:02d}:00Z",
        )
        for i, c in enumerate(coords)
    ]

    weather = [
        WeatherObservation(
            coordinate=coords[0],
            altitude_m=120.0,
            wind_speed_ms=turbines[0].wind_speed_ms,
            wind_direction_deg=135.0,
            temperature_c=27.5,
            humidity_pct=78.0,
        ),
        WeatherObservation(
            coordinate=coords[-1],
            altitude_m=130.0,
            wind_speed_ms=turbines[min(3, len(turbines) - 1)].wind_speed_ms,
            wind_direction_deg=142.0,
            temperature_c=27.1,
            humidity_pct=80.0,
        ),
    ]

    lats = [c.lat for c in coords]
    lngs = [c.lng for c in coords]
    pad = 0.01
    safe_zone = SafeFlightZone(
        id=f"SZ-{farm_id}",
        name=f"{farm_id} 核心巡检安全区",
        polygon=[
            GeoCoordinate(lat=min(lats) - pad, lng=min(lngs) - pad),
            GeoCoordinate(lat=min(lats) - pad, lng=max(lngs) + pad),
            GeoCoordinate(lat=max(lats) + pad, lng=max(lngs) + pad),
            GeoCoordinate(lat=max(lats) + pad, lng=min(lngs) - pad),
        ],
        max_altitude_m=150.0,
        min_altitude_m=30.0,
    )

    trajectory = DroneTrajectory(
        drone_id=f"UAV-{farm_id[:3].upper()}-01",
        mission_name=f"{farm_id} 例行巡检 2026-07-26",
        path=path,
        weather_observations=weather,
    )

    return DroneTrajectoriesResponse(
        trajectories=[trajectory],
        safe_flight_zones=[safe_zone],
    )
