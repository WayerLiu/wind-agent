/* dify-config.js — 御风枢 Dify 接入配置（本地兜底版）。
   本机未部署 Dify、3 个角色 app 尚待建，故 enabled=false，助手页回退 assistant_service.py 预设知识库。
   接入方式：把 baseUrl 指向可达的 Dify（内网穿透/SSH 转发/tunnel），填入各角色 apiKey，并把 enabled 置 true。 */
window.DIFY = {
  enabled: false,          // true 时 assistant.js 走真实 Dify /v1/chat-messages
  fallback: true,          // Dify 不可用时回退本地预设回答
  baseUrl: 'http://127.0.0.1/v1', // 示例：改为你的 Dify 地址（含 /v1）
  // 角色 → Dify app 映射（apiKey 待填，运维为已有 L3 专家）
  apps: {
    daqu:  { name: '大区战略驾驶舱', apiKey: '' },                        // 待建
    region:{ name: '区域检修协同',   apiKey: '' },                        // 待建
    field: { name: '场长驾驶舱',     apiKey: '' },                        // 待建
    ops:   { name: 'L3 风机检修专家', apiKey: 'app-rmCOAME8r7oxic2b0LHW1ZS1' }, // 已有
  },
};
