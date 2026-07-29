import { useEffect, useMemo, useState } from "react";
import { TwinProvider } from "./context/TwinContext";
import { useFarmData } from "./hooks/useFarmData";
import DigitalTwinView from "./components/DigitalTwinView";
import CopilotPanel from "./components/CopilotPanel";
import Sidebar from "./components/Sidebar";
import PlaceholderView from "./components/PlaceholderView";
import TurbineDashboard from "./components/TurbineDashboard";
import WindFarmDashboard from "./components/WindFarmDashboard";

function FarmSelector({ farms, farmId, onChange }) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-[11px] uppercase tracking-widest text-slate-500">风场</span>
      <div className="relative">
        <select
          value={farmId ?? ""}
          onChange={(e) => onChange(e.target.value)}
          className="appearance-none rounded-md border border-base-500 bg-base-900/80 py-1 pl-3 pr-8 text-xs text-slate-200 outline-none transition-colors hover:border-accent-cyan/60 focus:border-accent-cyan"
        >
          {farms.map((f) => (
            <option key={f.farm_id} value={f.farm_id} className="bg-base-800">
              {f.name}（{f.type === "offshore" ? "近海" : "陆上"} · {f.turbine_count}台）
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-accent-cyan">
          ▼
        </span>
      </div>
    </label>
  );
}

function TopBar({ farms, farmId, onFarmChange, turbines }) {
  const warning = turbines.filter((t) => t.status === "warning" || t.status === "offline").length;
  const totalPower = Math.round(turbines.reduce((s, t) => s + t.power_kw, 0));
  return (
    <header className="flex shrink-0 items-center gap-4 border-b border-base-600 bg-base-800/80 px-5 py-2.5 backdrop-blur">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-accent-cyan animate-pulse-soft" />
        <h1 className="text-sm font-bold tracking-widest text-slate-100">
          风电运维智能体 · 3D 数字孪生
        </h1>
      </div>

      <div className="ml-2">
        <FarmSelector farms={farms} farmId={farmId} onChange={onFarmChange} />
      </div>

      <div className="ml-auto flex items-center gap-4 text-[11px] text-slate-400">
        <Stat label="风机" value={turbines.length} />
        <Stat label="告警/离线" value={warning} warn={warning > 0} />
        <Stat label="总功率" value={`${totalPower} kW`} />
      </div>
    </header>
  );
}

function Stat({ label, value, warn }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-slate-500">{label}</span>
      <span className={`font-semibold ${warn ? "text-status-warning" : "text-slate-200"}`}>
        {value}
      </span>
    </div>
  );
}

/** 问答 / 诊断：将 Copilot 扩展为居中工作台，不改动面板内部逻辑 */
function AgentWorkspace({ farm, mode }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-base-900">
      <header className="flex shrink-0 items-center gap-3 border-b border-base-600 bg-base-800/80 px-6 py-3 backdrop-blur">
        <span className="h-2 w-2 rounded-full bg-accent-teal animate-pulse-soft" />
        <h1 className="text-sm font-semibold tracking-widest text-slate-100">
          {mode === "诊断" ? "智能诊断工作台" : "智能问答工作台"}
        </h1>
        {farm && (
          <span className="ml-auto text-[11px] text-slate-500">
            当前风场 · {farm.name}
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="mx-auto flex h-full w-full max-w-5xl flex-col border-x border-base-600/60 bg-base-800/40 shadow-[0_0_60px_-30px_rgba(45,212,191,0.2)]">
          <CopilotPanel farm={farm} />
        </div>
      </div>
    </div>
  );
}

function OverviewWorkspace({
  farms,
  farmId,
  setFarmId,
  turbines,
  drones,
  focusFarm,
  loading,
  error,
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <TopBar
        farms={farms}
        farmId={farmId}
        onFarmChange={setFarmId}
        turbines={turbines}
      />

      {error && (
        <div className="shrink-0 bg-status-warning/15 px-5 py-1.5 text-xs text-status-warning">
          数据加载失败：{error}（请确认后端 http://localhost:8000 已启动）
        </div>
      )}

      <section className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {loading && !turbines.length ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500 animate-pulse-soft">
            正在加载 3D 数字孪生场景…
          </div>
        ) : (
          <DigitalTwinView focusFarm={focusFarm} turbines={turbines} drones={drones} />
        )}
      </section>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState("总览");
  const [farmId, setFarmId] = useState(null);
  /** 单场下钻选中的机组（预留：跳转单机孪生时注入） */
  const [selectedTurbine, setSelectedTurbine] = useState(null);
  const { farms, turbines, drones, error, loading } = useFarmData(farmId);

  // 风场列表加载后，默认选中第一个
  useEffect(() => {
    if (!farmId && farms.length) setFarmId(farms[0].farm_id);
  }, [farms, farmId]);

  const focusFarm = useMemo(
    () => farms.find((f) => f.farm_id === farmId) ?? null,
    [farms, farmId]
  );

  const unitTurbine =
    selectedTurbine ?? turbines.find((t) => t.status === "normal") ?? turbines[0];

  let mainContent;
  if (activeTab === "总览") {
    mainContent = (
      <OverviewWorkspace
        farms={farms}
        farmId={farmId}
        setFarmId={setFarmId}
        turbines={turbines}
        drones={drones}
        focusFarm={focusFarm}
        loading={loading}
        error={error}
      />
    );
  } else if (activeTab === "单场监控") {
    mainContent = (
      <WindFarmDashboard
        farm={focusFarm}
        turbines={turbines}
        onTurbineClick={(t) => {
          // 下钻接口：记录机组，并切换到微观单机孪生
          setSelectedTurbine(t);
          setActiveTab("单机孪生");
        }}
      />
    );
  } else if (activeTab === "单机孪生") {
    mainContent = <TurbineDashboard turbine={unitTurbine} />;
  } else if (activeTab === "问答" || activeTab === "诊断") {
    mainContent = <AgentWorkspace farm={focusFarm} mode={activeTab} />;
  } else {
    mainContent = <PlaceholderView title={activeTab} />;
  }

  return (
    <TwinProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-base-900 text-slate-200">
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {mainContent}
        </main>
      </div>
    </TwinProvider>
  );
}
