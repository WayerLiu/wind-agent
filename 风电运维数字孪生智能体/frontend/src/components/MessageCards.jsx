import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// ════════════════════════════════════════════════════════════════════
// 生成式 UI 业务卡片（10 大痛点）
// 统一工业风：半透明深色底 + 霓虹边框 + backdrop-blur 毛玻璃 + 状态色。
// ════════════════════════════════════════════════════════════════════

const PRIORITY_STYLE = {
  high: "bg-status-warning/15 text-status-warning border-status-warning/40",
  medium: "bg-amber-400/15 text-amber-300 border-amber-400/40",
  low: "bg-status-normal/15 text-status-normal border-status-normal/40",
};
const PRIORITY_LABEL = { high: "高", medium: "中", low: "低" };

const ACCENTS = {
  cyan: {
    ring: "border-accent-cyan/40 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)]",
    title: "text-accent-cyan",
    hex: "#22d3ee",
  },
  orange: {
    ring: "border-orange-400/40 shadow-[0_0_18px_-6px_rgba(251,146,60,0.5)]",
    title: "text-orange-300",
    hex: "#fb923c",
  },
  red: {
    ring: "border-status-warning/50 shadow-[0_0_18px_-6px_rgba(239,68,68,0.6)]",
    title: "text-status-warning",
    hex: "#ef4444",
  },
  green: {
    ring: "border-status-normal/40 shadow-[0_0_18px_-6px_rgba(34,197,94,0.5)]",
    title: "text-status-normal",
    hex: "#22c55e",
  },
};

function CardShell({ accent = "cyan", title, icon, children }) {
  const a = ACCENTS[accent] ?? ACCENTS.cyan;
  return (
    <div className={`mt-2 rounded-lg border ${a.ring} bg-base-800/50 p-3 backdrop-blur-md`}>
      <div className={`mb-2 flex items-center gap-1.5 text-xs font-bold ${a.title}`}>
        <span>{icon}</span>
        {title}
      </div>
      {children}
    </div>
  );
}

// 图表统一深色 tooltip
const darkTooltip = {
  contentStyle: {
    background: "#0b1220",
    border: "1px solid #22314f",
    borderRadius: 6,
    fontSize: 11,
  },
  labelStyle: { color: "#94a3b8" },
  itemStyle: { color: "#e2e8f0" },
};

function logStub(tag, payload) {
  // eslint-disable-next-line no-console
  console.log(tag, payload);
}

// ═══════════════════ 1) SCADA 根因分析卡 ═══════════════════
export function ScadaRcaCard({ data }) {
  if (!data) return null;
  const raw = data.raw_alarm_count ?? 0;
  const agg = data.aggregated_alarm_count ?? 0;
  const ratio = raw > 0 ? Math.round((1 - agg / raw) * 100) : 0;
  return (
    <CardShell accent="orange" icon="🚨" title="SCADA 根因分析">
      <div className="mb-3 flex items-center justify-between rounded-md bg-base-900/60 px-3 py-2">
        <Convergence label="原始告警" value={raw} tone="warn" />
        <div className="flex flex-col items-center px-2 text-orange-300">
          <span className="text-lg leading-none">→</span>
          <span className="mt-0.5 text-[10px]">降噪 {ratio}%</span>
        </div>
        <Convergence label="收敛根因" value={agg} tone="ok" />
      </div>
      <Field label="核心故障现象" value={data.core_phenomenon} />
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider text-slate-500">判定根因</span>
        <span className="text-xs font-semibold text-orange-300">{data.root_cause}</span>
        {typeof data.confidence === "number" && (
          <span className="ml-auto rounded bg-orange-400/15 px-1.5 py-0.5 text-[10px] text-orange-300">
            置信度 {data.confidence.toFixed(2)}
          </span>
        )}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500">建议排查点</div>
      <ul className="mt-1 space-y-1">
        {(data.suspect_points ?? []).map((s, i) => (
          <li key={i} className="flex items-center gap-2 rounded-md border border-base-600 bg-base-900/50 px-2 py-1.5">
            <PriorityBadge p={s.priority} />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200">{s.component}</div>
              <div className="truncate text-[11px] text-slate-400">{s.action}</div>
            </div>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}

function Convergence({ label, value, tone }) {
  const color = tone === "warn" ? "text-status-warning" : "text-status-normal";
  return (
    <div className="flex flex-col items-center">
      <span className={`text-2xl font-bold leading-none ${color}`}>{value}</span>
      <span className="mt-0.5 text-[10px] text-slate-500">{label}（条）</span>
    </div>
  );
}
function Field({ label, value }) {
  return (
    <div className="mb-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 text-xs text-slate-200">{value}</div>
    </div>
  );
}
function PriorityBadge({ p }) {
  return (
    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PRIORITY_STYLE[p] ?? PRIORITY_STYLE.low}`}>
      {PRIORITY_LABEL[p] ?? p}
    </span>
  );
}

// ═══════════════════ 2) 叶片巡检报告卡 ═══════════════════
const LEVEL_COLOR = { 1: "text-status-normal", 2: "text-status-normal", 3: "text-status-warning", 4: "text-status-warning", 5: "text-status-warning" };
export function BladeReportCard({ data }) {
  if (!data) return null;
  const defects = data.defects ?? [];
  function createWorkOrder() {
    const severe = defects.filter((d) => d.level >= 3);
    logStub("[工单] 一键生成维修工单", { context_id: data.context_id, defects: severe.map((d) => `${d.defect_id}:${d.defect_type}(L${d.level})`) });
    alert(`已为 ${severe.length} 处严重缺陷生成维修工单（详见控制台）`);
  }
  return (
    <CardShell accent="cyan" icon="🚁" title="叶片巡检报告">
      <div className="mb-2 flex items-center gap-3 text-[11px] text-slate-400">
        <span>分析图像 <b className="text-slate-200">{data.image_count}</b> 张</span>
        <span>缺陷 <b className="text-slate-200">{defects.length}</b> 处</span>
        <span className="text-status-warning">严重 <b>{defects.filter((d) => d.level >= 3).length}</b> 处</span>
      </div>
      <div className="overflow-x-auto rounded border border-base-600">
        <table className="w-full border-collapse text-[11px]">
          <thead className="bg-base-700/80 text-accent-cyan">
            <tr>{["编号", "叶片", "位置", "类型", "尺寸", "级别", "置信度"].map((h) => <th key={h} className="px-2 py-1 text-left font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {defects.map((d) => {
              const severe = d.level >= 3;
              return (
                <tr key={d.defect_id} className={severe ? "border-l-2 border-status-warning bg-status-warning/10" : "hover:bg-base-700/40"}>
                  <td className="px-2 py-1 text-slate-300">{d.defect_id}</td>
                  <td className="px-2 py-1 text-slate-300">{d.blade}</td>
                  <td className="px-2 py-1 text-slate-400">{d.position_m}m</td>
                  <td className="px-2 py-1 text-slate-200">{d.defect_type}</td>
                  <td className="px-2 py-1 text-slate-400">{d.size_desc}</td>
                  <td className={`px-2 py-1 font-bold ${LEVEL_COLOR[d.level] ?? ""}`}>L{d.level}{severe && <span className="ml-1">⚠</span>}</td>
                  <td className="px-2 py-1 text-right text-slate-400">{(d.confidence ?? 0).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ActionButton onClick={createWorkOrder} accent="cyan">🛠️ 一键生成维修工单</ActionButton>
    </CardShell>
  );
}

// ═══════════════════ 3) RAG 引用来源卡（可折叠）═══════════════════
export function RagCitationCard({ data }) {
  const [open, setOpen] = useState(false);
  const citations = data ?? [];
  if (!citations.length) return null;
  return (
    <CardShell accent="cyan" icon="📖" title="专家知识库引用">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between rounded-md bg-base-900/50 px-2 py-1.5 text-[11px] text-slate-300 hover:bg-base-900/80">
        <span>共 <b className="text-accent-cyan">{citations.length}</b> 条参考资料</span>
        <span className={`transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5">
          {citations.map((c, i) => (
            <li key={i} className="rounded-md border border-base-600 bg-base-900/50 px-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-200">{c.title}</span>
                <ScoreBar score={c.score} />
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-500">
                <span className="rounded bg-base-700/70 px-1 py-0.5">§ {c.section}</span>
                <span className="truncate">{c.source}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </CardShell>
  );
}
function ScoreBar({ score = 0 }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-base-700">
        <span className="block h-full bg-accent-cyan" style={{ width: `${Math.round(score * 100)}%` }} />
      </span>
      <span className="text-[10px] tabular-nums text-accent-cyan">{score.toFixed(2)}</span>
    </span>
  );
}

// ═══════════════════ 4) 高空作业安监卡 ═══════════════════
export function SafetyVisionCard({ data }) {
  if (!data) return null;
  const violations = data.violations ?? [];
  const top = violations[0];
  function intercept(v) {
    logStub("[安监] 紧急拦截工单", { violation_id: v?.violation_id, person: v?.person_id, content: v?.content });
    alert(`已对 ${v?.person_id}（${v?.content}）下发紧急拦截工单`);
  }
  return (
    <CardShell accent="red" icon="🦺" title="高空作业安监管控">
      <div className="mb-2 flex items-center gap-3 text-[11px] text-slate-400">
        <span>在监 <b className="text-slate-200">{data.monitored_workers}</b> 人</span>
        <span className="text-status-warning">违规 <b>{data.violation_count}</b> 起</span>
      </div>
      <div className="flex gap-3">
        {/* 左：占位监控图 + AI 红框 */}
        <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded border border-base-600 bg-gradient-to-br from-base-700 to-base-900">
          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-600">CAM · LIVE</div>
          {/* AI 识别红框（呼吸） */}
          <div className="absolute left-9 top-5 h-14 w-12 animate-pulse-soft rounded-sm border-2 border-status-warning">
            <span className="absolute -top-4 left-0 whitespace-nowrap bg-status-warning px-1 text-[9px] font-bold text-base-900">
              {top?.content ?? "违规"}
            </span>
          </div>
          <span className="absolute right-1 top-1 flex items-center gap-1 rounded bg-black/50 px-1 text-[9px] text-status-warning">
            <span className="h-1 w-1 animate-pulse rounded-full bg-status-warning" />REC
          </span>
        </div>
        {/* 右：违规详情 */}
        <div className="min-w-0 flex-1 space-y-1">
          {violations.map((v) => (
            <div key={v.violation_id} className="rounded border border-base-600 bg-base-900/50 px-2 py-1">
              <div className="flex items-center justify-between">
                <span className="truncate text-xs font-semibold text-slate-200">{v.content}</span>
                <PriorityBadge p={v.severity} />
              </div>
              <div className="text-[10px] text-slate-500">
                {v.person_id} · {v.altitude_m}m · ({v.location.lat.toFixed(3)}, {v.location.lng.toFixed(3)})
              </div>
            </div>
          ))}
        </div>
      </div>
      <ActionButton onClick={() => intercept(top)} accent="red">⛔ 紧急拦截工单</ActionButton>
    </CardShell>
  );
}

// ═══════════════════ 5) 劣化趋势图卡（偏航/变桨 & 齿轮箱共用）═══════════════════
export function DegradationChartCard({ data }) {
  if (!data) return null;
  // 兼容两类载荷：pitch_yaw_degradation（series）与 gearbox_warning（abnormal_bands）
  const isGearbox = Array.isArray(data.abnormal_bands);
  return isGearbox ? <GearboxCard data={data} /> : <PitchYawCard data={data} />;
}

function PitchYawCard({ data }) {
  const series = (data.series ?? []).map((p) => ({ t: p.t, value: p.value }));
  // 异常点：偏差 > 阈值高亮为红色散点
  const threshold = 3.0;
  const abnormal = series.filter((p) => p.value > threshold);
  const worsening = data.trend === "worsening";
  return (
    <CardShell accent={worsening ? "orange" : "cyan"} icon="🧭" title={`${(data.subsystem || "yaw").toUpperCase()} 劣化诊断`}>
      <div className="mb-2 flex items-center gap-2 text-[11px]">
        <span className="text-slate-400">劣化系数</span>
        <span className="font-bold text-orange-300">{(data.degradation_index ?? 0).toFixed(2)}</span>
        <span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] ${worsening ? "bg-status-warning/15 text-status-warning" : "bg-status-normal/15 text-status-normal"}`}>
          {worsening ? "持续劣化" : "稳定"}
        </span>
      </div>
      <div className="h-36 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="t" tick={{ fontSize: 9, fill: "#64748b" }} />
            <YAxis tick={{ fontSize: 9, fill: "#64748b" }} unit="°" />
            <Tooltip {...darkTooltip} />
            <ReferenceLine y={threshold} stroke="#ef4444" strokeDasharray="4 3" label={{ value: "阈值", fill: "#ef4444", fontSize: 9 }} />
            <Line type="monotone" dataKey="value" stroke="#22d3ee" strokeWidth={2} dot={{ r: 2, fill: "#22d3ee" }} />
            {/* 异常高亮散点 */}
            <Scatter data={abnormal} dataKey="value" fill="#ef4444" shape="circle" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 text-[11px] text-slate-400">{data.recommendation}</div>
    </CardShell>
  );
}

function GearboxCard({ data }) {
  const bands = data.abnormal_bands ?? [];
  const chart = bands.map((b) => ({ band: b.band_hz, 幅值: b.amplitude, 基线: b.baseline }));
  const high = data.risk_level === "high";
  return (
    <CardShell accent={high ? "red" : "orange"} icon="⚙️" title="齿轮箱/主轴承预警">
      <div className="mb-2 flex items-center gap-3 text-[11px]">
        <span className="text-slate-400">总振动 <b className="text-slate-200">{data.overall_vibration} mm/s</b></span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] ${high ? "bg-status-warning/15 text-status-warning" : "bg-amber-400/15 text-amber-300"}`}>
          风险 {data.risk_level}
        </span>
        <span className="ml-auto text-slate-400">剩余 <b className="text-status-warning">{data.remaining_useful_days}</b> 天</span>
      </div>
      <div className="h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="band" tick={{ fontSize: 8, fill: "#64748b" }} />
            <YAxis tick={{ fontSize: 9, fill: "#64748b" }} />
            <Tooltip {...darkTooltip} />
            <Line type="monotone" dataKey="基线" stroke="#475569" strokeWidth={1.5} dot={false} />
            <Line type="monotone" dataKey="幅值" stroke="#ef4444" strokeWidth={2} dot={{ r: 3, fill: "#ef4444" }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {bands.map((b, i) => (
          <li key={i} className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="rounded bg-base-700/70 px-1 py-0.5 text-slate-300">{b.band_hz}</span>
            <span className="truncate">{b.fault_feature}</span>
            <span className="ml-auto text-status-warning">×{(b.amplitude / b.baseline).toFixed(1)}</span>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}

// ═══════════════════ 6) 功率预测优化卡 ═══════════════════
export function PowerOptimizationCard({ data }) {
  if (!data) return null;
  const forecast = (data.forecast ?? []).map((p) => ({
    hour: p.hour,
    预测: p.predicted_kw,
    可发: p.available_kw,
    弃风: Math.max(0, p.available_kw - p.predicted_kw),
  }));
  function dispatch() {
    logStub("[调度] 弃风优化下发", { recovery_kwh: data.curtailment_recovery_kwh });
    alert(`已下发弃风优化调度，预计挽回 ${Math.round(data.curtailment_recovery_kwh)} kWh`);
  }
  return (
    <CardShell accent="green" icon="⚡" title="功率预测与弃风优化">
      <div className="mb-2 flex items-center gap-3 text-[11px]">
        <span className="text-slate-400">气象评分 <b className="text-status-normal">{data.weather_score}</b></span>
        <span className="ml-auto text-slate-400">可挽回 <b className="text-accent-cyan">{Math.round(data.curtailment_recovery_kwh)}</b> kWh</span>
      </div>
      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={forecast} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="gCurtail" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.5} />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.05} />
              </linearGradient>
              <linearGradient id="gPred" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22c55e" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#22c55e" stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="hour" tick={{ fontSize: 8, fill: "#64748b" }} interval={3} />
            <YAxis tick={{ fontSize: 9, fill: "#64748b" }} />
            <Tooltip {...darkTooltip} />
            {/* 可发（上界）与预测（下界），二者间阴影即挽回的弃风电量 */}
            <Area type="monotone" dataKey="可发" stroke="#f59e0b" strokeWidth={1} fill="url(#gCurtail)" />
            <Area type="monotone" dataKey="预测" stroke="#22c55e" strokeWidth={2} fill="url(#gPred)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500">
        <Legend2 c="#22c55e" t="预测出力" />
        <Legend2 c="#f59e0b" t="理论可发（阴影=弃风）" />
      </div>
      <ActionButton onClick={dispatch} accent="green">📉 下发弃风优化调度</ActionButton>
    </CardShell>
  );
}
function Legend2({ c, t }) {
  return <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{t}</span>;
}

// ═══════════════════ 7) 多源数据孤岛卡 ═══════════════════
export function DataSiloCard({ data }) {
  if (!data) return null;
  const sources = data.sources ?? [];
  const max = Math.max(...sources.map((s) => s.align_latency_ms), 1);
  const statusColor = { aligned: "text-status-normal", delayed: "text-amber-300", failed: "text-status-warning" };
  return (
    <CardShell accent="cyan" icon="🧩" title="多源异构数据孤岛治理">
      <div className="mb-2 text-[11px] text-slate-400">
        接入 <b className="text-slate-200">{data.total_sources}</b> 源 · 总对齐耗时 <b className="text-accent-cyan">{Math.round(data.total_align_latency_ms)}</b> ms
      </div>
      <ul className="space-y-1.5">
        {sources.map((s, i) => (
          <li key={i} className="text-[11px]">
            <div className="mb-0.5 flex items-center justify-between">
              <span className="text-slate-300">{s.source}<span className="ml-1 text-[10px] text-slate-500">({s.record_count})</span></span>
              <span className={statusColor[s.status] ?? "text-slate-400"}>{s.align_latency_ms}ms · {s.status}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-base-700">
              <div className={`h-full ${s.status === "delayed" ? "bg-amber-400" : s.status === "failed" ? "bg-status-warning" : "bg-accent-cyan"}`}
                   style={{ width: `${(s.align_latency_ms / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}

// ═══════════════════ 8) 海上天气窗口卡 ═══════════════════
const WINDOW_STYLE = {
  green: { bg: "bg-status-normal/80", label: "适航", text: "text-status-normal" },
  yellow: { bg: "bg-amber-400/80", label: "受限", text: "text-amber-300" },
  red: { bg: "bg-status-warning/80", label: "禁航", text: "text-status-warning" },
};
export function OffshoreWindowCard({ data }) {
  // 陆上风场时后端返回 null
  if (!data) {
    return (
      <CardShell accent="cyan" icon="🚢" title="海上天气窗口与交通排程">
        <div className="rounded border border-base-600 bg-base-900/50 px-2 py-2 text-[11px] text-slate-400">
          ⚠️ 当前为陆上风场，海上物流排程不适用。请切换到近海风场后再试。
        </div>
      </CardShell>
    );
  }
  const windows = data.windows ?? [];
  function dispatchVessel() {
    logStub("[排程] 一键派船", { farm_id: data.farm_id, date: data.next_workable_date, vessel: data.recommended_vessel });
    alert(`已按最近适航日期 ${data.next_workable_date ?? "-"} 派遣：${data.recommended_vessel}`);
  }
  return (
    <CardShell accent="cyan" icon="🚢" title="海上天气窗口与交通排程">
      {/* 甘特/热力图谱 */}
      <div className="mb-2 grid grid-cols-7 gap-1">
        {windows.map((w) => {
          const st = WINDOW_STYLE[w.window] ?? WINDOW_STYLE.red;
          return (
            <div key={w.date} className="flex flex-col items-center" title={`${w.date} 波高${w.wave_height_m}m 风${w.wind_speed_ms}m/s`}>
              <div className={`h-10 w-full rounded ${st.bg} flex items-end justify-center pb-0.5 text-[9px] font-bold text-base-900`}>
                {w.workable_hours > 0 ? `${w.workable_hours}h` : "—"}
              </div>
              <span className="mt-0.5 text-[9px] text-slate-500">{w.date.slice(5)}</span>
            </div>
          );
        })}
      </div>
      <div className="mb-2 flex items-center gap-3 text-[10px] text-slate-500">
        {Object.entries(WINDOW_STYLE).map(([k, v]) => (
          <span key={k} className="flex items-center gap-1"><span className={`h-2 w-2 rounded ${v.bg}`} />{v.label}</span>
        ))}
      </div>
      <div className="space-y-1 text-[11px] text-slate-400">
        <div>最近适航：<span className="font-semibold text-status-normal">{data.next_workable_date ?? "7 天内无窗口"}</span></div>
        <div>推荐船只：<span className="text-slate-300">{data.recommended_vessel}</span></div>
      </div>
      <ActionButton onClick={dispatchVessel} accent="cyan">⚓ 一键派船</ActionButton>
    </CardShell>
  );
}

// ═══════════════════ 通用交互按钮 ═══════════════════
function ActionButton({ onClick, accent = "cyan", children }) {
  const styles = {
    cyan: "border-accent-cyan/50 bg-accent-cyan/10 text-accent-cyan hover:bg-accent-cyan/20",
    red: "border-status-warning/50 bg-status-warning/10 text-status-warning hover:bg-status-warning/20",
    green: "border-status-normal/50 bg-status-normal/10 text-status-normal hover:bg-status-normal/20",
  };
  return (
    <button onClick={onClick} className={`mt-3 w-full rounded-md border py-1.5 text-xs font-semibold transition-colors ${styles[accent] ?? styles.cyan}`}>
      {children}
    </button>
  );
}

// ═══════════════════ 统一分发器 ═══════════════════
// 按 metadata 出现的键渲染对应卡片（可多卡共存）。
export default function MessageCards({ metadata }) {
  if (!metadata) return null;
  return (
    <>
      {metadata.scada_rca && <ScadaRcaCard data={metadata.scada_rca} />}
      {metadata.blade_report && <BladeReportCard data={metadata.blade_report} />}
      {metadata.rag_citations && <RagCitationCard data={metadata.rag_citations} />}
      {metadata.safety_control && <SafetyVisionCard data={metadata.safety_control} />}
      {metadata.pitch_yaw_degradation && <DegradationChartCard data={metadata.pitch_yaw_degradation} />}
      {metadata.gearbox_warning && <DegradationChartCard data={metadata.gearbox_warning} />}
      {metadata.power_prediction && <PowerOptimizationCard data={metadata.power_prediction} />}
      {metadata.data_silo && <DataSiloCard data={metadata.data_silo} />}
      {/* 海上物流：键存在即渲染（值可能为 null，卡片内部处理陆上提示） */}
      {"offshore_logistics" in metadata && <OffshoreWindowCard data={metadata.offshore_logistics} />}
    </>
  );
}
