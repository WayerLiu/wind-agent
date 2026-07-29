import {
  LayoutDashboard,
  Boxes,
  Stethoscope,
  Briefcase,
  MessageSquare,
  ShieldCheck,
  BookOpen,
  Wind,
  Cpu,
  Monitor,
} from "lucide-react";

/** 主导航菜单：id 与 App activeTab 对齐 */
export const NAV_ITEMS = [
  { id: "总览", label: "总览", icon: LayoutDashboard },
  { id: "单场监控", label: "单场监控", icon: Monitor },
  { id: "单机孪生", label: "单机孪生", icon: Cpu },
  { id: "模型库", label: "模型库", icon: Boxes },
  { id: "诊断", label: "诊断", icon: Stethoscope },
  { id: "案例", label: "案例", icon: Briefcase },
  { id: "问答", label: "问答", icon: MessageSquare },
  { id: "审核", label: "审核", icon: ShieldCheck },
  { id: "知识库", label: "知识库", icon: BookOpen },
];

export default function Sidebar({ activeTab, setActiveTab }) {
  return (
    <aside className="flex h-screen w-[240px] shrink-0 flex-col border-r border-base-600 bg-base-800 text-slate-200">
      {/* Logo */}
      <div className="flex items-start gap-3 border-b border-base-600 px-4 py-5">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent-cyan/30 bg-accent-cyan/10">
          <Wind className="h-5 w-5 text-accent-cyan" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-sm font-semibold tracking-wide text-slate-100">
            风电智能诊断中枢
          </div>
          <div className="mt-0.5 text-[10px] uppercase tracking-widest text-slate-500">
            WindPower Agent
          </div>
        </div>
      </div>

      {/* 菜单 */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex w-full items-center gap-3 rounded-md border-l-2 px-3 py-2.5 text-left text-sm transition-colors ${
                active
                  ? "border-accent-teal bg-accent-teal/20 text-accent-teal"
                  : "border-transparent text-slate-400 hover:bg-base-700/80 hover:text-slate-200"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? "text-accent-teal" : "text-slate-500"}`}
                strokeWidth={1.75}
              />
              <span className="font-medium tracking-wide">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-base-600 px-4 py-3 text-[10px] text-slate-600">
        O&amp;M Digital Twin · v0.1
      </div>
    </aside>
  );
}
