// 轻量 API 客户端。开发时走 vite 代理 (/api)，
// 部署分离时可通过 VITE_API_BASE_URL 指定后端基地址。
const BASE = import.meta.env.VITE_API_BASE_URL || "";

async function getJSON(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return res.json();
}

async function postJSON(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
  return res.json();
}

export const api = {
  getFarms: () => getJSON("/api/farms"),
  getFarmTurbines: (farmId) => getJSON(`/api/farms/${farmId}/turbines`),
  getDroneTrajectories: (farmId) =>
    getJSON(`/api/drones/trajectories?farm_id=${encodeURIComponent(farmId)}`),
  // 返回归一化后的 Agent 消息：{ text, sender, provider, metadata }
  // metadata 内含结构化业务数据（scada_rca / blade_report / rag_citations），
  // 供前端生成式 UI 动态渲染业务卡片。
  chat: async (message, contextId, { action = null, history = [], farmId = null } = {}) => {
    const res = await postJSON("/api/agent/chat", {
      message,
      context_id: contextId ?? null,
      farm_id: farmId ?? null,
      action,
      history,
    });
    return {
      text: res.reply,
      sender: "assistant",
      provider: res.provider,
      metadata: res.metadata ?? {},
    };
  },
};
