/* assistant-ext.js — PRD v2：助手页按角色切换 iframe，运维用 Dify chat URL */
(function () {
  const WF = window.WindFarmData;
  const QUICK = {
    daqu: ['全省今日损失电量多少？', '哪些机组风险最高？', 'B03 事件对大区对标的影响？', '本月可利用率对标结果？'],
    region: ['本区域备件缺口有哪些？', 'B03 检修如何排程？', '跨场站可调拨哪些备件？', '本周人员如何排班？'],
    field: ['B03 现在什么情况？', '今日待办工单有哪些？', '本场可利用率多少？', '登机作业需要哪些准备？'],
    ops: ['齿轮箱油温正常范围是多少？', 'B03 风机近期有什么故障？', '螺栓力矩标准是什么？', '漏油一般怎么处理？'],
  };

  function onRole(role) {
    if (WF && QUICK[role]) WF.quickQuestions = QUICK[role].slice();
    if (window.State && State.view === 'assistant' && typeof window.renderAssistant === 'function') {
      window.renderAssistant();
    }
  }

  // 保留 chat 兜底（若别处调用）；主界面已改为 iframe
  async function chat(query) {
    const { ok, data } = await Api.assistantMessage({ message: query, turbineId: (window.State && State.selectedTurbineId) || undefined });
    return ok ? data.reply : (data && data.error) || '助手暂时不可用，请稍后再试。';
  }

  window.Assistant = { chat, onRole };
})();
