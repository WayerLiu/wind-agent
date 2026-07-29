import { useEffect, useMemo, useRef, useState } from "react";
import DeckGL from "@deck.gl/react";
import { FlyToInterpolator } from "@deck.gl/core";
import { ScenegraphLayer } from "@deck.gl/mesh-layers";
import { PathLayer, PolygonLayer, ScatterplotLayer } from "@deck.gl/layers";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTwin } from "../context/TwinContext";

// --- 真实 GIS 底图：ESRI World Imagery 卫星影像（免 token，陆/海皆真实）---
const SATELLITE_STYLE = {
  version: 8,
  sources: {
    "esri-sat": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "© Esri World Imagery",
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#0a1420" } },
    { id: "esri-sat", type: "raster", source: "esri-sat" },
  ],
};

// --- 3D 模型：放在前端 public/models/ 下本地加载，避免公网 GLTF 的 CORS 问题 ---
const TURBINE_MODEL = "/models/turbine.glb";
const DRONE_MODEL = "/models/drone.glb";

// ScenegraphLayer 缩放（按你已调好的比例保留；无人机可单独微调）
const TURBINE_SCALE = 0.2;
const DRONE_SCALE = 5;

/** 完整巡检回路时长 (ms)，越小飞得越快 */
const DRONE_LOOP_MS = 45000;

// 状态 -> RGB（deck.gl 用数组色）
const STATUS_RGB = {
  normal: [34, 197, 94],
  warning: [239, 68, 68],
  offline: [100, 116, 139],
};

const DEFAULT_VIEW = {
  longitude: 113.11,
  latitude: 41.21,
  zoom: 12,
  pitch: 60,
  bearing: -20,
  maxPitch: 60,
  minZoom: 3,
};

/** 两经纬度点之间的大致平面距离（米，用于航迹插值权重） */
function haversineM(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 航向角（度）：从 from 指向 to */
function bearingDeg(from, to) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const φ1 = toRad(from.lat);
  const φ2 = toRad(to.lat);
  const Δλ = toRad(to.lng - from.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * 沿航迹按进度 t∈[0,1] 采样位置与朝向。
 * 返回 { lng, lat, alt, bearing, progress, segIndex }
 */
function samplePath(path, t) {
  if (!path?.length) return null;
  if (path.length === 1) {
    const p = path[0];
    return {
      lng: p.coordinate.lng,
      lat: p.coordinate.lat,
      alt: p.altitude_m ?? 120,
      bearing: 0,
      progress: 0,
      segIndex: 0,
    };
  }

  const pts = path.map((p) => ({
    lng: p.coordinate.lng,
    lat: p.coordinate.lat,
    alt: p.altitude_m ?? 120,
  }));

  const segLens = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.max(haversineM(pts[i], pts[i + 1]), 1);
    segLens.push(d);
    total += d;
  }

  let remain = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (remain <= len || i === segLens.length - 1) {
      const u = Math.min(1, remain / len);
      const a = pts[i];
      const b = pts[i + 1];
      return {
        lng: a.lng + (b.lng - a.lng) * u,
        lat: a.lat + (b.lat - a.lat) * u,
        alt: a.alt + (b.alt - a.alt) * u,
        bearing: bearingDeg(a, b),
        progress: Math.max(0, Math.min(1, t)),
        segIndex: i,
      };
    }
    remain -= len;
  }
  const last = pts[pts.length - 1];
  return {
    lng: last.lng,
    lat: last.lat,
    alt: last.alt,
    bearing: 0,
    progress: 1,
    segIndex: pts.length - 2,
  };
}

/** 已飞过的航迹折线（含当前插值点），用于高亮尾迹 */
function flownPathCoords(path, sample) {
  if (!path?.length || !sample) return [];
  const coords = [];
  for (let i = 0; i <= sample.segIndex; i++) {
    const p = path[i];
    coords.push([p.coordinate.lng, p.coordinate.lat, p.altitude_m ?? 120]);
  }
  coords.push([sample.lng, sample.lat, sample.alt]);
  return coords;
}

export default function DigitalTwinView({ focusFarm, turbines, drones }) {
  const { focusedDevice, focusDevice } = useTwin();
  const [viewState, setViewState] = useState(DEFAULT_VIEW);
  const [layerToggles, setLayerToggles] = useState({
    trajectory: true,
    weather: true,
    safeZone: true,
  });
  // 动画时钟：仅驱动无人机航迹插值（约 20fps 足够）；叶片靠 DeckGL `_animate` 推进
  const [animMs, setAnimMs] = useState(0);
  const rafRef = useRef(0);
  const lastEmitRef = useRef(0);

  useEffect(() => {
    const tick = (t) => {
      if (t - lastEmitRef.current >= 50) {
        lastEmitRef.current = t;
        setAnimMs(t);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  // 切换风场：FlyTo 平滑飞到该场站中心 + 建议镜头
  useEffect(() => {
    if (!focusFarm?.center) return;
    setViewState((v) => ({
      ...v,
      longitude: focusFarm.center.lng,
      latitude: focusFarm.center.lat,
      zoom: focusFarm.default_zoom ?? 12,
      pitch: focusFarm.default_pitch ?? 60,
      bearing: focusFarm.default_bearing ?? -20,
      transitionDuration: 2200,
      transitionInterpolator: new FlyToInterpolator({ speed: 1.4 }),
    }));
  }, [focusFarm?.farm_id]);

  // ---- 派生数据 ----
  const spinningTurbines = useMemo(
    () => (turbines ?? []).filter((t) => t.status === "normal"),
    [turbines]
  );
  const staticTurbines = useMemo(
    () => (turbines ?? []).filter((t) => t.status !== "normal"),
    [turbines]
  );

  const waypoints = useMemo(() => {
    const pts = [];
    (drones.trajectories ?? []).forEach((tr) =>
      tr.path.forEach((p) => pts.push({ ...p, drone_id: tr.drone_id, mission_name: tr.mission_name }))
    );
    return pts;
  }, [drones]);

  const weatherPoints = useMemo(() => {
    const pts = [];
    (drones.trajectories ?? []).forEach((tr) =>
      (tr.weather_observations ?? []).forEach((w) => pts.push(w))
    );
    return pts;
  }, [drones]);

  // 沿航迹插值的「在飞」无人机（每条任务一架）
  const activeDrones = useMemo(() => {
    const progress = (animMs % DRONE_LOOP_MS) / DRONE_LOOP_MS;
    return (drones.trajectories ?? [])
      .map((tr) => {
        const sample = samplePath(tr.path, progress);
        if (!sample) return null;
        return {
          id: tr.drone_id,
          drone_id: tr.drone_id,
          mission_name: tr.mission_name,
          name: tr.mission_name,
          ...sample,
          flown: flownPathCoords(tr.path, sample),
          planned: tr.path.map((p) => [
            p.coordinate.lng,
            p.coordinate.lat,
            p.altitude_m ?? 120,
          ]),
        };
      })
      .filter(Boolean);
  }, [drones, animMs]);

  const turbineColor = (t) => {
    const focused = focusedDevice?.id === t.id;
    const c = STATUS_RGB[t.status] ?? STATUS_RGB.offline;
    return focused ? [c[0], c[1], c[2], 255] : [...c, 220];
  };

  // ---- deck.gl 图层 ----
  const layers = useMemo(() => {
    const ls = [];

    // 安全飞行区域（多边形）
    if (layerToggles.safeZone) {
      ls.push(
        new PolygonLayer({
          id: "safe-zone",
          data: drones.safe_flight_zones ?? [],
          getPolygon: (z) => z.polygon.map((p) => [p.lng, p.lat]),
          getFillColor: [34, 211, 238, 22],
          getLineColor: [34, 211, 238, 180],
          getLineWidth: 12,
          lineWidthMinPixels: 1.5,
          stroked: true,
          filled: true,
          pickable: false,
        })
      );
    }

    // 风速气象图层（散点热力感）
    if (layerToggles.weather) {
      ls.push(
        new ScatterplotLayer({
          id: "weather",
          data: weatherPoints,
          getPosition: (w) => [w.coordinate.lng, w.coordinate.lat],
          getRadius: (w) => 400 + w.wind_speed_ms * 60,
          getFillColor: (w) => {
            const s = w.wind_speed_ms;
            if (s >= 14) return [239, 68, 68, 70];
            if (s >= 11) return [234, 179, 8, 70];
            return [45, 212, 191, 70];
          },
          radiusUnits: "meters",
          stroked: false,
          pickable: false,
        })
      );
    }

    // 无人机巡检：计划航线 + 已飞尾迹 + 航点 + 在飞机体
    if (layerToggles.trajectory) {
      // 计划航线（淡青）
      ls.push(
        new PathLayer({
          id: "trajectory-planned",
          data: activeDrones,
          getPath: (d) => d.planned,
          getColor: [34, 211, 238, 90],
          getWidth: 4,
          widthMinPixels: 1.5,
          capRounded: true,
          jointRounded: true,
          pickable: false,
        })
      );

      // 已飞尾迹（亮青）
      ls.push(
        new PathLayer({
          id: "trajectory-flown",
          data: activeDrones,
          getPath: (d) => d.flown,
          getColor: [34, 211, 238, 230],
          getWidth: 8,
          widthMinPixels: 2.5,
          capRounded: true,
          jointRounded: true,
          pickable: false,
          updateTriggers: { getPath: [animMs] },
        })
      );

      // 航点标记（替代「每个点放一整架无人机」——更清晰且性能更好）
      ls.push(
        new ScatterplotLayer({
          id: "waypoints",
          data: waypoints,
          getPosition: (d) => [d.coordinate.lng, d.coordinate.lat, d.altitude_m ?? 120],
          getRadius: 18,
          radiusUnits: "meters",
          radiusMinPixels: 4,
          radiusMaxPixels: 10,
          getFillColor: [165, 243, 252, 220],
          getLineColor: [34, 211, 238, 255],
          lineWidthMinPixels: 1,
          stroked: true,
          pickable: true,
          onClick: (info) =>
            info.object &&
            focusDevice({
              type: "waypoint",
              id: `${info.object.drone_id}-WP${info.object.seq}`,
              data: info.object,
            }),
        })
      );

      // 在飞无人机（单架沿航迹运动；sizeMinPixels 保证远距仍可见）
      ls.push(
        new ScenegraphLayer({
          id: "drones-flying",
          data: activeDrones,
          scenegraph: DRONE_MODEL,
          getPosition: (d) => [d.lng, d.lat, d.alt],
          // [pitch, yaw, roll]；yaw 取航向，roll=90 使机身相对地图坐标系立起
          getOrientation: (d) => [0, -d.bearing, 90],
          sizeScale: DRONE_SCALE,
          sizeMinPixels: 28,
          sizeMaxPixels: 96,
          _lighting: "pbr",
          pickable: true,
          updateTriggers: {
            getPosition: [animMs],
            getOrientation: [animMs],
          },
          onClick: (info) =>
            info.object &&
            focusDevice({
              type: "drone",
              id: info.object.drone_id,
              data: info.object,
            }),
        })
      );
    }

    // 正常风机：播放 GLB 内置叶片动画 Blades|BladesAction.001
    if (spinningTurbines.length) {
      ls.push(
        new ScenegraphLayer({
          id: "turbines-spinning",
          data: spinningTurbines,
          scenegraph: TURBINE_MODEL,
          getPosition: (t) => [t.coordinate.lng, t.coordinate.lat, 0],
          getOrientation: (t) => [0, t.heading_deg ?? 0, 90],
          getColor: turbineColor,
          sizeScale: TURBINE_SCALE,
          _lighting: "pbr",
          _animations: {
            "*": { playing: true, speed: 1.25 },
          },
          pickable: true,
          updateTriggers: { getColor: [focusedDevice?.id] },
          onClick: (info) =>
            info.object &&
            focusDevice({ type: "turbine", id: info.object.id, data: info.object }),
        })
      );
    }

    // 告警 / 离线风机：叶片静止
    if (staticTurbines.length) {
      ls.push(
        new ScenegraphLayer({
          id: "turbines-static",
          data: staticTurbines,
          scenegraph: TURBINE_MODEL,
          getPosition: (t) => [t.coordinate.lng, t.coordinate.lat, 0],
          getOrientation: (t) => [0, t.heading_deg ?? 0, 90],
          getColor: turbineColor,
          sizeScale: TURBINE_SCALE,
          _lighting: "pbr",
          _animations: {
            "*": { playing: false, speed: 0 },
          },
          pickable: true,
          updateTriggers: { getColor: [focusedDevice?.id] },
          onClick: (info) =>
            info.object &&
            focusDevice({ type: "turbine", id: info.object.id, data: info.object }),
        })
      );
    }

    return ls;
  }, [
    turbines,
    drones,
    waypoints,
    weatherPoints,
    layerToggles,
    focusedDevice,
    focusDevice,
    spinningTurbines,
    staticTurbines,
    activeDrones,
    animMs,
  ]);

  const missionHint = activeDrones[0];

  return (
    <div className="absolute inset-0 overflow-hidden">
      <DeckGL
        style={{ width: "100%", height: "100%" }}
        viewState={viewState}
        onViewStateChange={(e) => setViewState(e.viewState)}
        controller={{ maxPitch: 60, minZoom: 3 }}
        layers={layers}
        // 驱动 ScenegraphLayer GLTF 叶片动画时间线
        _animate
        getTooltip={({ object }) => {
          if (!object) return null;
          if (object.mission_name || object.drone_id) {
            return {
              html: `<b>${object.drone_id ?? object.id}</b> · ${object.mission_name ?? "巡检中"}`,
              style: tooltipStyle,
            };
          }
          if (object.id) {
            return {
              html: `<b>${object.id}</b> · ${object.name ?? ""}`,
              style: tooltipStyle,
            };
          }
          return null;
        }}
        onClick={(info) => {
          if (!info.object) focusDevice(null);
        }}
      >
        <Map
          reuseMaps
          mapStyle={SATELLITE_STYLE}
          attributionControl={true}
          style={{ width: "100%", height: "100%" }}
        />
      </DeckGL>

      <LayerToggles state={layerToggles} setState={setLayerToggles} />
      <Legend farm={focusFarm} mission={missionHint} />
    </div>
  );
}

const tooltipStyle = {
  backgroundColor: "#0b1220",
  color: "#e2e8f0",
  fontSize: "11px",
  border: "1px solid #22314f",
  borderRadius: "4px",
};

function LayerToggles({ state, setState }) {
  const items = [
    { key: "trajectory", label: "巡检轨迹" },
    { key: "weather", label: "风速气象" },
    { key: "safeZone", label: "安全飞行区" },
  ];
  return (
    <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 rounded-lg border border-base-500 bg-base-800/80 p-2 backdrop-blur">
      <span className="px-1 text-[10px] uppercase tracking-widest text-slate-400">图层</span>
      {items.map((it) => {
        const on = state[it.key];
        return (
          <button
            key={it.key}
            onClick={() => setState((s) => ({ ...s, [it.key]: !s[it.key] }))}
            className={`flex items-center gap-2 rounded px-2 py-1 text-xs transition-colors ${
              on ? "bg-accent-cyan/15 text-accent-cyan" : "text-slate-500 hover:text-slate-300"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-accent-cyan" : "bg-slate-600"}`} />
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

function Legend({ farm, mission }) {
  const rows = [
    { c: "#22c55e", t: "风机正常（叶片旋转）" },
    { c: "#ef4444", t: "风机告警（静止）" },
    { c: "#64748b", t: "风机离线（静止）" },
    { c: "#22d3ee", t: "巡检航线 / 无人机" },
  ];
  return (
    <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1 rounded-lg border border-base-500 bg-base-800/80 p-2 text-[11px] backdrop-blur">
      {farm && (
        <div className="mb-1 border-b border-base-600 pb-1 text-slate-300">
          {farm.name} · {farm.type === "offshore" ? "近海" : "陆上"}
        </div>
      )}
      {mission && (
        <div className="mb-1 border-b border-base-600 pb-1 text-accent-cyan">
          巡检中 · {mission.drone_id}
          <span className="ml-1 text-slate-500">
            {Math.round((mission.progress ?? 0) * 100)}%
          </span>
        </div>
      )}
      {rows.map((r) => (
        <div key={r.t} className="flex items-center gap-2 text-slate-300">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.c }} />
          {r.t}
        </div>
      ))}
    </div>
  );
}
