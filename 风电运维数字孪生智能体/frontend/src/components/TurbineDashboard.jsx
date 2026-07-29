import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF, ContactShadows, Html } from "@react-three/drei";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

/** 与地图端一致的本地风机模型；R3F 场景内再缩放到合适体量 */
const TURBINE_URL = "/models/turbine.glb";
const MODEL_SCALE = 0.012;

// ---------- Mock 数据 ----------
const MOCK_TURBINE = {
  id: "WT-001",
  name: "1 号风机",
  wind_speed_ms: 11.2,
  rotor_rpm: 12.4,
  power_kw: 3120,
  yaw_deg: 148,
  status: "normal",
};

function buildPower24h(baseKw) {
  const now = Date.now();
  return Array.from({ length: 24 }, (_, i) => {
    const hour = new Date(now - (23 - i) * 3600_000).getHours();
    const wave = Math.sin(i / 3.2) * 280 + Math.cos(i / 5.1) * 160;
    const noise = ((i * 37) % 90) - 45;
    return {
      t: `${String(hour).padStart(2, "0")}:00`,
      kw: Math.max(800, Math.round(baseKw + wave + noise)),
    };
  });
}

function buildVibrationSeries() {
  return Array.from({ length: 36 }, (_, i) => {
    const amp = 0.35 + Math.sin(i / 4) * 0.12 + ((i * 13) % 17) / 100;
    const spike = i === 11 || i === 27;
    return {
      t: i,
      label: `${String(8 + Math.floor(i / 4)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
      amp: spike ? amp + 0.55 : amp,
      anomaly: spike,
    };
  });
}

const MOCK_LOGS = [
  "15:30:22 偏航变桨执行成功",
  "15:28:41 主轴振动监测正常 · RMS 0.42 mm/s",
  "15:25:03 SCADA 心跳同步完成",
  "15:21:17 功率曲线跟踪目标 ±2.1%",
  "15:18:55 叶片结冰传感器自检通过",
  "15:14:22 齿轮箱油温 58.4℃ · 正常区间",
  "15:10:08 无人机巡检航点 WP-03 已确认",
  "15:06:33 偏航制动器松开确认",
];

// ---------- 3D 场景 ----------
function TurbineModel({ spinning = true }) {
  const group = useRef();
  const { scene } = useGLTF(TURBINE_URL);
  const cloned = useMemo(() => scene.clone(true), [scene]);

  // 查找叶片节点并绕轮毂轴旋转（正常机组）
  const bladesRef = useRef(null);
  useEffect(() => {
    bladesRef.current = null;
    cloned.traverse((obj) => {
      if (obj.name === "Blades" || /blade/i.test(obj.name)) {
        bladesRef.current = obj;
      }
    });
  }, [cloned]);

  useFrame((_, delta) => {
    if (spinning && bladesRef.current) {
      bladesRef.current.rotation.z += delta * 1.8;
    }
  });

  return (
    <group ref={group} position={[0, -1.2, 0]} scale={MODEL_SCALE} rotation={[0, Math.PI * 0.15, 0]}>
      <primitive object={cloned} />
    </group>
  );
}

function SceneFallback() {
  return (
    <Html center>
      <div className="rounded border border-cyan-500/40 bg-slate-950/80 px-4 py-2 font-mono text-xs text-cyan-400">
        加载单机三维模型…
      </div>
    </Html>
  );
}

function TurbineScene() {
  return (
    <>
      <color attach="background" args={["#050B14"]} />
      <fog attach="fog" args={["#050B14", 12, 42]} />

      <ambientLight intensity={0.35} />
      <directionalLight
        castShadow
        position={[8, 14, 6]}
        intensity={1.35}
        color="#e2f8ff"
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[-6, 4, -8]} intensity={0.45} color="#22d3ee" />
      <pointLight position={[0, 6, 4]} intensity={0.55} color="#06b6d4" distance={28} />

      <Suspense fallback={<SceneFallback />}>
        <TurbineModel spinning />
      </Suspense>

      <ContactShadows
        position={[0, -1.22, 0]}
        opacity={0.55}
        scale={18}
        blur={2.4}
        far={8}
        color="#022c36"
      />

      {/* 地面网格暗示 HUD 空间 */}
      <gridHelper args={[40, 40, "#0e7490", "#0a1628"]} position={[0, -1.21, 0]} />

      <OrbitControls
        enablePan={false}
        minDistance={4}
        maxDistance={18}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2.05}
        target={[0, 1.4, 0]}
        autoRotate
        autoRotateSpeed={0.35}
      />
    </>
  );
}

useGLTF.preload(TURBINE_URL);

// ---------- HUD 子块 ----------
function HudShell({ side, children }) {
  const border =
    side === "left"
      ? "border-l-4 border-cyan-500"
      : "border-r-4 border-cyan-500";
  return (
    <aside
      className={`pointer-events-auto absolute top-6 bottom-6 z-10 flex w-80 flex-col gap-4 overflow-hidden rounded-xl border border-cyan-500/25 bg-slate-900/40 p-4 shadow-[0_0_40px_-12px_rgba(6,182,212,0.45)] backdrop-blur-md ${border} ${
        side === "left" ? "left-6" : "right-6"
      }`}
    >
      {children}
    </aside>
  );
}

function PanelTitle({ children, sub }) {
  return (
    <div className="mb-2 border-b border-cyan-500/20 pb-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-500/80">
        {sub}
      </div>
      <h3 className="text-sm font-semibold tracking-wide text-gray-200">{children}</h3>
    </div>
  );
}

function MetricTile({ label, value, unit }) {
  return (
    <div className="rounded-lg border border-cyan-500/15 bg-slate-950/50 px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-widest text-gray-500">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5 font-mono">
        <span className="text-2xl font-semibold tabular-nums text-cyan-400">{value}</span>
        <span className="text-xs text-gray-500">{unit}</span>
      </div>
    </div>
  );
}

function chartTooltipStyle() {
  return {
    contentStyle: {
      background: "rgba(2, 12, 22, 0.92)",
      border: "1px solid rgba(6,182,212,0.35)",
      borderRadius: 8,
      fontSize: 11,
      color: "#cbd5e1",
    },
    itemStyle: { color: "#67e8f9" },
    labelStyle: { color: "#94a3b8" },
  };
}

function PowerChart({ data }) {
  const tip = chartTooltipStyle();
  return (
    <div className="min-h-0 flex-1">
      <PanelTitle sub="Telemetry · 24H">功率波动曲线</PanelTitle>
      <div className="h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="powerFill" x1="0" y1="0" x2="0" y2="1">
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
              width={40}
            />
            <Tooltip {...tip} formatter={(v) => [`${v} kW`, "功率"]} />
            <Area
              type="monotone"
              dataKey="kw"
              stroke="#06b6d4"
              strokeWidth={2}
              fill="url(#powerFill)"
              dot={false}
              activeDot={{ r: 3, fill: "#22d3ee" }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function YawGauge({ yaw }) {
  const data = [{ name: "yaw", value: yaw, fill: "#06b6d4" }];
  return (
    <div>
      <PanelTitle sub="Attitude · Yaw">偏航角度仪</PanelTitle>
      <div className="relative mx-auto h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="55%"
            innerRadius="68%"
            outerRadius="100%"
            startAngle={210}
            endAngle={-30}
            data={data}
          >
            <PolarAngleAxis type="number" domain={[0, 360]} tick={false} />
            <RadialBar dataKey="value" cornerRadius={6} background={{ fill: "rgba(15,23,42,0.8)" }} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-4">
          <span className="font-mono text-3xl font-semibold tabular-nums text-cyan-400">
            {yaw.toFixed(0)}°
          </span>
          <span className="text-[10px] uppercase tracking-widest text-gray-500">Yaw Angle</span>
        </div>
      </div>
    </div>
  );
}

function VibrationScatter({ data }) {
  const tip = chartTooltipStyle();
  const normal = data.filter((d) => !d.anomaly);
  const anomaly = data.filter((d) => d.anomaly);
  return (
    <div className="min-h-0 flex-1">
      <PanelTitle sub="CMS · Spindle">主轴振动散点</PanelTitle>
      <div className="h-[160px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="rgba(148,163,184,0.08)" />
            <XAxis
              type="number"
              dataKey="t"
              name="时间"
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="number"
              dataKey="amp"
              name="振幅"
              unit=" mm/s"
              tick={{ fill: "#64748b", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              domain={[0, 1.4]}
              width={36}
            />
            <ZAxis range={[40, 40]} />
            <Tooltip
              {...tip}
              cursor={{ strokeDasharray: "3 3", stroke: "rgba(6,182,212,0.35)" }}
              formatter={(v, name) =>
                name === "振幅" || name === "amp" ? [`${Number(v).toFixed(2)} mm/s`, "振幅"] : v
              }
              labelFormatter={(_, payload) => payload?.[0]?.payload?.label ?? ""}
            />
            <Scatter name="正常" data={normal} fill="#22d3ee" fillOpacity={0.75} />
            <Scatter name="异常" data={anomaly} fill="#ef4444">
              {anomaly.map((_, i) => (
                <Cell key={i} fill="#ef4444" />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex gap-3 text-[10px] text-gray-500">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> 正常
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> 异常超限
        </span>
      </div>
    </div>
  );
}

function LiveLogs({ lines }) {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setOffset((o) => (o + 1) % lines.length), 2800);
    return () => clearInterval(id);
  }, [lines.length]);

  const visible = Array.from({ length: 5 }, (_, i) => lines[(offset + i) % lines.length]);

  return (
    <div className="shrink-0">
      <PanelTitle sub="Event Stream">实时状态日志</PanelTitle>
      <div className="max-h-[120px] space-y-1.5 overflow-hidden font-mono text-[11px]">
        {visible.map((line, i) => (
          <div
            key={`${offset}-${i}`}
            className={`truncate rounded border border-transparent px-2 py-1 ${
              i === 0
                ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                : "text-gray-400"
            }`}
          >
            <span className="mr-2 text-cyan-600">›</span>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- 主组件 ----------
export default function TurbineDashboard({ turbine }) {
  const t = turbine ?? MOCK_TURBINE;
  const powerSeries = useMemo(() => buildPower24h(t.power_kw ?? 3000), [t.power_kw]);
  const vibSeries = useMemo(() => buildVibrationSeries(), []);
  const yaw = t.yaw_deg ?? t.heading_deg ?? MOCK_TURBINE.yaw_deg;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050B14]">
      {/* 底层：3D */}
      <div className="absolute inset-0">
        <Canvas
          shadows
          dpr={[1, 1.75]}
          camera={{ position: [5.5, 3.2, 7.5], fov: 42, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: false }}
        >
          <TurbineScene />
        </Canvas>
      </div>

      {/* 中心顶栏 HUD 标题（不拦截轨道操作：整层 pointer-events-none） */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center pt-5">
        <div className="rounded-full border border-cyan-500/30 bg-slate-950/50 px-5 py-2 backdrop-blur-md">
          <div className="text-center font-mono text-[10px] uppercase tracking-[0.35em] text-cyan-500/80">
            Unit Digital Twin
          </div>
          <div className="text-center text-sm font-semibold tracking-widest text-gray-200">
            {t.name ?? t.id} · <span className="text-cyan-400">{t.id}</span>
          </div>
        </div>
      </div>

      {/* 左侧 HUD */}
      <HudShell side="left">
        <PanelTitle sub="SCADA · Live">核心运行参数</PanelTitle>
        <div className="grid grid-cols-1 gap-2">
          <MetricTile label="实时风速" value={(t.wind_speed_ms ?? 0).toFixed(1)} unit="m/s" />
          <MetricTile label="发电机转速" value={(t.rotor_rpm ?? 0).toFixed(1)} unit="rpm" />
          <MetricTile label="当前功率" value={Math.round(t.power_kw ?? 0).toLocaleString()} unit="kW" />
        </div>
        <PowerChart data={powerSeries} />
        <div className="mt-auto rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
          机组状态 · {t.status === "normal" ? "正常并网运行" : t.status ?? "未知"}
        </div>
      </HudShell>

      {/* 右侧 HUD */}
      <HudShell side="right">
        <YawGauge yaw={yaw} />
        <VibrationScatter data={vibSeries} />
        <LiveLogs lines={MOCK_LOGS} />
      </HudShell>

      {/* 底部准星装饰 */}
      <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 font-mono text-[10px] tracking-widest text-cyan-700">
        ORBIT · DRAG TO INSPECT · SCROLL TO ZOOM
      </div>
    </div>
  );
}
