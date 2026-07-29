import { useCallback, useEffect, useMemo, useState } from "react";
import DeckGL from "@deck.gl/react";
import { ScenegraphLayer } from "@deck.gl/mesh-layers";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TURBINE_MODEL = "/models/turbine.glb";
/** 与总览端一致的局部场站缩放 */
const TURBINE_SCALE = 0.2;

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

const STATUS_RGB = {
  normal: [34, 197, 94],
  warning: [234, 179, 8],
  offline: [100, 116, 139],
};

const PIE_COLORS = {
  运行: "#22c55e",
  警告: "#eab308",
  离线: "#64748b",
};

/** 无后端数据时的本地阵列 Mock（8 台） */
function buildMockTurbines(centerLat = 41.21, centerLng = 113.11) {
  const specs = [
    "normal",
    "normal",
    "warning",
    "normal",
    "offline",
    "normal",
    "warning",
    "normal",
  ];
  return specs.map((status, i) => {
    const row = Math.floor(i / 4);
    const col = i % 4;
    return {
      id: `WT-${String(i + 1).padStart(3, "0")}`,
      name: `${i + 1} 号风机`,
      status,
      power_kw: status === "offline" ? 0 : status === "warning" ? 1200 + i * 80 : 2800 + i * 90,
      wind_speed_ms: 9.5 + (i % 4) * 0.6,
      rotor_rpm: status === "offline" ? 0 : 11 + (i % 3) * 0.4,
      heading_deg: 145 + (i % 5) * 2,
      coordinate: {
        lat: centerLat + row * 0.0045 - 0.002,
        lng: centerLng + col * 0.0055 - 0.008,
      },
      alarm_message:
        status === "warning"
          ? i === 2
            ? "偏航电机温度过高"
            : "变桨系统桨距角偏差过大"
          : null,
    };
  });
}

function buildPower24h(totalKw) {
  return Array.from({ length: 24 }, (_, i) => {
    const hour = (i + 1) % 24;
    const wave = Math.sin(i / 3.5) * 0.12 + Math.cos(i / 5) * 0.08;
    return {
      t: `${String(hour).padStart(2, "0")}:00`,
      mw: Number(((totalKw / 1000) * (0.82 + wave + (i % 5) * 0.01)).toFixed(2)),
    };
  });
}

function buildWindSeries() {
  return Array.from({ length: 12 }, (_, i) => ({
    t: `${String(8 + i).padStart(2, "0")}:00`,
    speed: Number((8.5 + Math.sin(i / 2.2) * 2.4 + (i % 3) * 0.3).toFixed(1)),
    dir: Math.round((120 + i * 8 + Math.sin(i) * 15) % 360),
  }));
}

const MOCK_ALERTS = [
  { id: 1, time: "15:42:18", level: "critical", text: "WT-003 偏航电机温度过高" },
  { id: 2, time: "15:38:05", level: "warning", text: "WT-004 齿轮箱油温接近限值" },
  { id: 3, time: "15:31:44", level: "info", text: "场站 AVC 指令下发成功" },
  { id: 4, time: "15:22:09", level: "critical", text: "WT-007 主轴振动 RMS 超限" },
  { id: 5, time: "15:15:33", level: "warning", text: "测风塔与机组风速偏差 > 1.5 m/s" },
];

function chartTip() {
  return {
    contentStyle: {
      background: "rgba(2,12,22,0.94)",
      border: "1px solid rgba(6,182,212,0.35)",
      borderRadius: 8,
      fontSize: 11,
      color: "#cbd5e1",
    },
    labelStyle: { color: "#94a3b8" },
  };
}

function HudShell({ side, children }) {
  const edge =
    side === "left" ? "left-6 border-l-4 border-cyan-500" : "right-6 border-r-4 border-cyan-500";
  return (
    <aside
      className={`pointer-events-auto absolute top-6 bottom-6 z-20 flex w-80 flex-col gap-4 overflow-hidden rounded-xl border border-cyan-500/25 bg-slate-900/60 p-4 shadow-[0_0_48px_-14px_rgba(6,182,212,0.5)] backdrop-blur-md ${edge}`}
    >
      {children}
    </aside>
  );
}

function PanelTitle({ sub, children }) {
  return (
    <div className="mb-2 border-b border-cyan-500/20 pb-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-500/80">{sub}</div>
      <h3 className="text-sm font-semibold tracking-wide text-gray-200">{children}</h3>
    </div>
  );
}

function KpiBlock({ label, value, unit }) {
  return (
    <div className="rounded-lg border border-cyan-500/15 bg-slate-950/55 px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-widest text-gray-500">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5 font-mono">
        <span className="text-2xl font-semibold tabular-nums text-cyan-400">{value}</span>
        <span className="text-xs text-gray-500">{unit}</span>
      </div>
    </div>
  );
}

function StatusPie({ data }) {
  const tip = chartTip();
  return (
    <div>
      <PanelTitle sub="Fleet · Health">风机状态分布</PanelTitle>
      <div className="relative h-[150px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={42}
              outerRadius={62}
              paddingAngle={3}
              stroke="rgba(5,11,20,0.8)"
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={PIE_COLORS[entry.name] ?? "#64748b"} />
              ))}
            </Pie>
            <Tooltip {...tip} formatter={(v, n) => [`${v} 台`, n]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-semibold text-gray-100">
            {data.reduce((s, d) => s + d.value, 0)}
          </span>
          <span className="text-[9px] uppercase tracking-widest text-gray-500">机组</span>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-gray-400">
        {data.map((d) => (
          <span key={d.name} className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: PIE_COLORS[d.name] }} />
            {d.name} {d.value}
          </span>
        ))}
      </div>
    </div>
  );
}

function FarmPowerChart({ data }) {
  const tip = chartTip();
  return (
    <div className="min-h-0 flex-1">
      <PanelTitle sub="Generation · 24H">场站出力曲线</PanelTitle>
      <div className="h-[170px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="farmPowerFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.45} />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
            <XAxis
              dataKey="t"
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              interval={5}
            />
            <YAxis
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip {...tip} formatter={(v) => [`${v} MW`, "出力"]} />
            <Area
              type="monotone"
              dataKey="mw"
              stroke="#06b6d4"
              strokeWidth={2}
              fill="url(#farmPowerFill)"
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function WindMetChart({ data }) {
  const tip = chartTip();
  return (
    <div>
      <PanelTitle sub="Met · Mast">风速 / 风向</PanelTitle>
      <div className="h-[150px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke="rgba(148,163,184,0.08)" vertical={false} />
            <XAxis
              dataKey="t"
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              interval={2}
            />
            <YAxis
              yAxisId="speed"
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              width={32}
            />
            <YAxis
              yAxisId="dir"
              orientation="right"
              domain={[0, 360]}
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              width={28}
            />
            <Tooltip
              {...tip}
              formatter={(v, name) =>
                name === "speed" ? [`${v} m/s`, "风速"] : [`${v}°`, "风向"]
              }
            />
            <Line
              yAxisId="speed"
              type="monotone"
              dataKey="speed"
              stroke="#22d3ee"
              strokeWidth={2}
              dot={false}
            />
            <Line
              yAxisId="dir"
              type="monotone"
              dataKey="dir"
              stroke="#2dd4bf"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex gap-3 text-[10px] text-gray-500">
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 bg-cyan-400" /> 风速
        </span>
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 border-t border-dashed border-teal-400" /> 风向
        </span>
      </div>
    </div>
  );
}

function AlertList({ alerts }) {
  return (
    <div className="min-h-0 flex-1 overflow-hidden">
      <PanelTitle sub="SCADA · Alarms">实时告警</PanelTitle>
      <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
        {alerts.map((a) => (
          <div
            key={a.id}
            className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
              a.level === "critical"
                ? "border-red-500/40 bg-red-500/10 text-red-300"
                : a.level === "warning"
                ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
                : "border-cyan-500/20 bg-slate-950/50 text-gray-300"
            }`}
          >
            <div className="mb-0.5 flex items-center justify-between font-mono text-[10px] opacity-80">
              <span>{a.time}</span>
              <span className="uppercase tracking-wider">
                {a.level === "critical" ? "严重" : a.level === "warning" ? "警告" : "信息"}
              </span>
            </div>
            {a.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function DrillToast({ message, onClose }) {
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(onClose, 2800);
    return () => clearTimeout(t);
  }, [message, onClose]);

  if (!message) return null;
  return (
    <div className="pointer-events-none absolute bottom-8 left-1/2 z-30 -translate-x-1/2">
      <div className="rounded-lg border border-cyan-400/50 bg-slate-950/90 px-5 py-3 text-sm text-cyan-100 shadow-[0_0_32px_rgba(6,182,212,0.45)] backdrop-blur-md">
        <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
        {message}
      </div>
    </div>
  );
}

/**
 * 中观：单风电场监控大屏
 * @param {object} props
 * @param {object} [props.farm] 当前风场
 * @param {array}  [props.turbines] 场站风机列表（缺省用 Mock 阵列）
 * @param {(turbine: object) => void} [props.onTurbineClick] 下钻回调（预留路由到单机孪生）
 */
export default function WindFarmDashboard({ farm, turbines: turbinesProp, onTurbineClick }) {
  const center = farm?.center ?? { lat: 41.21, lng: 113.11 };
  const farmName = farm?.name ?? "示范陆上风电场";

  const turbines = useMemo(() => {
    if (turbinesProp?.length) return turbinesProp;
    return buildMockTurbines(center.lat, center.lng);
  }, [turbinesProp, center.lat, center.lng]);

  const [viewState, setViewState] = useState({
    longitude: center.lng,
    latitude: center.lat,
    zoom: 14,
    pitch: 50,
    bearing: -18,
    maxPitch: 60,
    minZoom: 11,
    maxZoom: 17,
  });

  // 切换风场时锁定到局部高精度视角
  useEffect(() => {
    setViewState((v) => ({
      ...v,
      longitude: center.lng,
      latitude: center.lat,
      zoom: farm?.default_zoom ? Math.min(Math.max(farm.default_zoom, 13), 15) : 14,
      pitch: 50,
      bearing: farm?.default_bearing ?? -18,
    }));
  }, [farm?.farm_id, center.lat, center.lng, farm?.default_zoom, farm?.default_bearing]);

  const [toast, setToast] = useState("");
  const clearToast = useCallback(() => setToast(""), []);

  const kpis = useMemo(() => {
    const totalPower = turbines.reduce((s, t) => s + (t.power_kw ?? 0), 0);
    const avgWind =
      turbines.reduce((s, t) => s + (t.wind_speed_ms ?? 0), 0) / Math.max(turbines.length, 1);
    // 今日发电量 Mock：按当前出力估算
    const todayMwh = Number(((totalPower / 1000) * 11.6).toFixed(1));
    return {
      todayMwh,
      totalPowerKw: Math.round(totalPower),
      avgWind: avgWind.toFixed(1),
    };
  }, [turbines]);

  const statusPie = useMemo(() => {
    const counts = { 运行: 0, 警告: 0, 离线: 0 };
    turbines.forEach((t) => {
      if (t.status === "warning") counts["警告"] += 1;
      else if (t.status === "offline") counts["离线"] += 1;
      else counts["运行"] += 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [turbines]);

  const powerCurve = useMemo(() => buildPower24h(kpis.totalPowerKw), [kpis.totalPowerKw]);
  const windSeries = useMemo(() => buildWindSeries(), []);

  const handleTurbineClick = useCallback(
    (turbine) => {
      if (!turbine?.id) return;
      console.log("[WindFarmDashboard] drill-down turbine:", turbine.id, turbine);
      setToast(`即将下钻至单机孪生面板：${turbine.id}`);
      // 延迟触发父级路由，确保 Toast 可见；接口签名保持 (turbine) => void
      window.setTimeout(() => onTurbineClick?.(turbine), 1200);
    },
    [onTurbineClick]
  );

  const layers = useMemo(
    () => [
      new ScenegraphLayer({
        id: "farm-turbines-3d",
        data: turbines,
        scenegraph: TURBINE_MODEL,
        getPosition: (t) => [t.coordinate.lng, t.coordinate.lat, 0],
        getOrientation: (t) => [0, t.heading_deg ?? 0, 90],
        getColor: (t) => {
          const c = STATUS_RGB[t.status] ?? STATUS_RGB.offline;
          return [...c, 230];
        },
        sizeScale: TURBINE_SCALE,
        _lighting: "pbr",
        pickable: true,
        autoHighlight: true,
        highlightColor: [34, 211, 238, 180],
        onClick: (info) => {
          if (info.object) handleTurbineClick(info.object);
        },
      }),
    ],
    [turbines, handleTurbineClick]
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050B14]">
      {/* 底层：局部高精度 3D 地图 */}
      <div className="absolute inset-0">
        <DeckGL
          style={{ width: "100%", height: "100%" }}
          viewState={viewState}
          onViewStateChange={(e) => setViewState(e.viewState)}
          controller={{ maxPitch: 60, minZoom: 11, maxZoom: 17 }}
          layers={layers}
          getTooltip={({ object }) =>
            object && {
              html: `<b>${object.id}</b> · ${object.name ?? ""}<br/><span style="opacity:.7">点击下钻单机孪生</span>`,
              style: {
                backgroundColor: "#0b1220",
                color: "#e2e8f0",
                fontSize: "11px",
                border: "1px solid #22314f",
                borderRadius: "4px",
              },
            }
          }
        >
          <Map
            reuseMaps
            mapStyle={SATELLITE_STYLE}
            attributionControl={false}
            style={{ width: "100%", height: "100%" }}
          />
        </DeckGL>
      </div>

      {/* 顶栏标题 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center pt-5">
        <div className="rounded-full border border-cyan-500/30 bg-slate-950/55 px-6 py-2 backdrop-blur-md">
          <div className="text-center font-mono text-[10px] uppercase tracking-[0.35em] text-cyan-500/80">
            Farm Monitor · Mid-level Twin
          </div>
          <div className="text-center text-sm font-semibold tracking-widest text-gray-200">
            {farmName}
            <span className="ml-2 text-cyan-400">{turbines.length} 台机组</span>
          </div>
        </div>
      </div>

      {/* 左侧看板 */}
      <HudShell side="left">
        <PanelTitle sub="KPI · Today">场站核心指标</PanelTitle>
        <div className="grid gap-2">
          <KpiBlock label="今日发电量" value={kpis.todayMwh} unit="MWh" />
          <KpiBlock
            label="当前总有功"
            value={(kpis.totalPowerKw / 1000).toFixed(2)}
            unit="MW"
          />
          <KpiBlock label="平均风速" value={kpis.avgWind} unit="m/s" />
        </div>
        <StatusPie data={statusPie} />
        <FarmPowerChart data={powerCurve} />
      </HudShell>

      {/* 右侧看板 */}
      <HudShell side="right">
        <WindMetChart data={windSeries} />
        <AlertList alerts={MOCK_ALERTS} />
        <div className="mt-auto rounded border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-[10px] leading-relaxed text-gray-400">
          提示：点击地图中的风机模型可触发下钻，进入微观单机数字孪生。
        </div>
      </HudShell>

      <DrillToast message={toast} onClose={clearToast} />
    </div>
  );
}
