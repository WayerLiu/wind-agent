import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import { useTwin } from "../context/TwinContext";
import Markdown from "./Markdown";
import MessageCards from "./MessageCards";

// 快捷指令 —— 对应 10 大核心痛点
// onlyOffshore=true 的指令仅在近海风场显示。
const QUICK_ACTIONS = [
  { key: "maintenance_manual", icon: "🛠️", label: "查阅维护手册", prompt: "查阅该设备相关的维护手册与标准作业流程。", hint: "RAG 专家知识检索" },
  { key: "scada_rca", icon: "🚨", label: "SCADA 根因分析", prompt: "对当前 SCADA 告警进行根因分析并给出处置建议。", hint: "告警泛滥诊断" },
  { key: "blade_report", icon: "🚁", label: "叶片巡检报告", prompt: "基于最新无人机巡检数据生成叶片缺陷识别报告。", hint: "视觉缺陷识别" },
  { key: "safety_control", icon: "🦺", label: "高空安监管控", prompt: "检查当前高空作业人员的安全合规情况。", hint: "AI 视频行为识别" },
  { key: "pitch_yaw_degradation", icon: "🧭", label: "偏航变桨劣化", prompt: "诊断偏航/变桨系统的劣化趋势。", hint: "劣化评估系数" },
  { key: "power_prediction", icon: "⚡", label: "功率预测弃风", prompt: "预测未来 24 小时功率并给出弃风优化建议。", hint: "功率预测与消纳" },
  { key: "gearbox_warning", icon: "⚙️", label: "齿轮箱预警", prompt: "分析齿轮箱/主轴承振动频谱并预测剩余寿命。", hint: "振动频谱早期预警" },
  { key: "data_silo", icon: "🧩", label: "数据孤岛治理", prompt: "分析跨系统（ERP/SCADA/气象）数据对齐情况。", hint: "多源异构集成" },
  { key: "offshore_logistics", icon: "🚢", label: "海上天气排程", prompt: "评估未来 7 天海上适航窗口并推荐出海船只。", hint: "仅近海风场可用", onlyOffshore: true },
];

let uid = 0;
const nextId = () => ++uid;

export default function CopilotPanel({ farm }) {
  const { focusedDevice } = useTwin();
  const contextId = focusedDevice?.id ?? null;
  const farmId = farm?.farm_id ?? null;
  const isOffshore = farm?.type === "offshore";

  // 按风场类型动态显隐快捷指令（海上天气排程仅近海可用）
  const visibleActions = useMemo(
    () => QUICK_ACTIONS.filter((a) => !a.onlyOffshore || isOffshore),
    [isOffshore]
  );

  const contextLabel = useMemo(() => {
    if (!focusedDevice) return "全场监控";
    if (focusedDevice.type === "turbine") {
      return `关注 ${focusedDevice.data?.name ?? focusedDevice.id}`;
    }
    if (focusedDevice.type === "waypoint") return `巡检节点 ${focusedDevice.id}`;
    return focusedDevice.id;
  }, [focusedDevice]);

  const [messages, setMessages] = useState([
    {
      id: nextId(),
      role: "assistant",
      content:
        "您好，我是 **O&M Agent Copilot**。\n\n点击左侧风机可切换上下文，或使用下方快捷指令快速发起分析。",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, sending]);

  async function dispatch(text, action = null) {
    const body = text.trim();
    if (!body || sending) return;

    const history = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((m) => [...m, { id: nextId(), role: "user", content: body }]);
    setInput("");
    setSending(true);
    try {
      const res = await api.chat(body, contextId, { action, history, farmId });
      setMessages((m) => [
        ...m,
        {
          id: nextId(),
          role: "assistant",
          content: res.text,
          provider: res.provider,
          metadata: res.metadata,
        },
      ]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        {
          id: nextId(),
          role: "assistant",
          content: `⚠ 请求失败：${e.message}`,
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-base-800/60">
      {/* 标题 */}
      <div className="flex items-center gap-2 border-b border-base-600 px-4 py-3">
        <span className="h-2 w-2 rounded-full bg-accent-teal animate-pulse-soft" />
        <h2 className="text-sm font-semibold tracking-wide text-slate-200">
          O&amp;M Agent Copilot
        </h2>
      </div>

      {/* 空间上下文感知 banner */}
      <ContextBanner label={contextLabel} focused={!!focusedDevice} />

      {/* 聚焦设备详情 */}
      <DevicePanel device={focusedDevice} />

      {/* 对话流 */}
      <div ref={scrollRef} className="min-w-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.map((m) => (
          <MessageBubble key={m.id} msg={m} />
        ))}
        {sending && (
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-accent-cyan" />
            智能体分析中…
          </div>
        )}
      </div>

      {/* 快捷指令区（横向滚动，10 项，按风场类型显隐） */}
      <QuickActions actions={visibleActions} disabled={sending} onPick={(a) => dispatch(a.prompt, a.key)} />

      {/* 输入栏 */}
      <div className="border-t border-base-600 p-3">
        <div className="flex items-end gap-2 rounded-lg border border-base-500 bg-base-900/60 p-2 focus-within:border-accent-cyan/60">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                dispatch(input);
              }
            }}
            rows={2}
            placeholder={
              contextId
                ? `就 ${contextId} 提问，例如“为什么功率下降？”`
                : "输入问题，Enter 发送 / Shift+Enter 换行"
            }
            className="flex-1 resize-none bg-transparent text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none"
          />
          <button
            onClick={() => dispatch(input)}
            disabled={sending || !input.trim()}
            className="rounded-md bg-accent-cyan/90 px-3 py-1.5 text-xs font-semibold text-base-900 transition-opacity hover:bg-accent-cyan disabled:opacity-40"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  );
}

function ContextBanner({ label, focused }) {
  return (
    <div className="flex items-center gap-2 border-b border-base-600 bg-base-900/40 px-4 py-2">
      <span className="text-[11px] uppercase tracking-widest text-slate-500">
        当前上下文
      </span>
      <span
        className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold ${
          focused
            ? "bg-accent-cyan/15 text-accent-cyan"
            : "bg-base-600/60 text-slate-300"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            focused ? "bg-accent-cyan animate-pulse-soft" : "bg-slate-500"
          }`}
        />
        {label}
      </span>
    </div>
  );
}

function QuickActions({ actions, onPick, disabled }) {
  return (
    <div className="border-t border-base-600 px-3 pt-2">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-[10px] uppercase tracking-widest text-slate-500">
          快捷指令 · {actions.length} 项
        </span>
        <span className="text-[9px] text-slate-600">← 横向滑动 →</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {actions.map((a) => (
          <button
            key={a.key}
            disabled={disabled}
            onClick={() => onPick(a)}
            title={a.hint}
            className={`group flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs transition-colors disabled:opacity-40 ${
              a.onlyOffshore
                ? "border-accent-teal/50 bg-accent-teal/10 text-accent-teal hover:bg-accent-teal/20"
                : "border-base-500 bg-base-900/60 text-slate-300 hover:border-accent-cyan/60 hover:text-accent-cyan"
            }`}
          >
            <span>{a.icon}</span>
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function DevicePanel({ device }) {
  if (!device) {
    return (
      <div className="border-b border-base-600 px-4 py-2 text-[11px] text-slate-500">
        点击地图上的风机或巡检节点查看实时详情
      </div>
    );
  }

  if (device.type === "turbine") {
    const t = device.data;
    const warning = t.status === "warning";
    return (
      <div className="border-b border-base-600 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-200">
            {t.name} · {t.id}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-[11px] ${
              warning
                ? "bg-status-warning/20 text-status-warning"
                : "bg-status-normal/20 text-status-normal"
            }`}
          >
            {warning ? "告警" : "正常"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <Metric label="实时功率" value={`${Math.round(t.power_kw)} kW`} />
          <Metric label="额定功率" value={`${Math.round(t.rated_power_kw)} kW`} />
          <Metric label="轮毂风速" value={`${t.wind_speed_ms} m/s`} />
          <Metric label="风轮转速" value={`${t.rotor_rpm} rpm`} />
        </div>
        {t.alarm_message && (
          <div className="mt-2 rounded border border-status-warning/40 bg-status-warning/10 px-2 py-1 text-[11px] text-status-warning">
            {t.alarm_message}
          </div>
        )}
      </div>
    );
  }

  const wp = device.data;
  return (
    <div className="border-b border-base-600 px-4 py-3">
      <div className="mb-2 text-sm font-semibold text-slate-200">
        巡检节点 · {device.id}
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <Metric label="经度" value={wp.coordinate.lng.toFixed(4)} />
        <Metric label="纬度" value={wp.coordinate.lat.toFixed(4)} />
        <Metric label="海拔" value={`${wp.altitude_m} m`} />
        <Metric label="时间" value={wp.timestamp?.slice(11, 19) ?? "-"} />
      </div>
    </div>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded bg-base-900/50 px-2 py-1">
      <div className="text-slate-500">{label}</div>
      <div className="font-semibold text-slate-200">{value}</div>
    </div>
  );
}

function MessageBubble({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[88%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
          isUser
            ? "whitespace-pre-wrap bg-accent-cyan/90 text-base-900"
            : msg.error
            ? "border border-status-warning/40 bg-status-warning/10 text-status-warning"
            : "border border-base-500 bg-base-900/60 text-slate-200"
        }`}
      >
        {isUser ? (
          msg.content
        ) : (
          <>
            <Markdown>{msg.content}</Markdown>
            {/* 生成式 UI：根据 metadata 动态渲染业务卡片 */}
            <MessageCards metadata={msg.metadata} />
            {msg.provider && (
              <div className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">
                via {msg.provider}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
