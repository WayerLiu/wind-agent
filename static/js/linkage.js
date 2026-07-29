/* linkage.js — S2 智能体联动动画页。五层金字塔节点依次亮 + A2A 连线流动 + 决策弹窗。
   3 号机齿轮箱预警：L1 感知 → L2 上传 → L3 研判 → L4 决策执行（5 子节点）。自动循环 ~11s。 */
(function () {
  const $ = (id) => document.getElementById(id);

  // 节点定义（%坐标，金字塔从底 L1 到顶）。L4 展开为 5 个横排子节点。
  const NODES = [
    { id: 'l1', tier: 'L1 · 感知层', name: '风机传感/SCADA', x: 50, y: 84, color: 'var(--amber)', icon: 'radio-tower' },
    { id: 'l2', tier: 'L2 · 边缘层', name: '场站边缘网关', x: 50, y: 64, color: 'var(--cyan)', icon: 'router' },
    { id: 'l3', tier: 'L3 · 智能体', name: 'L3 风机检修专家', x: 50, y: 44, color: 'var(--blue)', icon: 'brain-circuit' },
    { id: 'l4a', tier: 'L4', name: '健康评估', x: 12, y: 20, color: 'var(--green)', icon: 'heart-pulse' },
    { id: 'l4b', tier: 'L4', name: '检修排程', x: 31, y: 16, color: 'var(--green)', icon: 'calendar-check' },
    { id: 'l4c', tier: 'L4', name: '协同调度', x: 50, y: 14, color: 'var(--green)', icon: 'git-branch' },
    { id: 'l4d', tier: 'L4', name: '工单生成', x: 69, y: 16, color: 'var(--green)', icon: 'clipboard-list' },
    { id: 'l4e', tier: 'L4', name: '备件调度', x: 88, y: 20, color: 'var(--green)', icon: 'package' },
  ];
  const EDGES = [
    ['l1', 'l2'], ['l2', 'l3'],
    ['l3', 'l4a'], ['l3', 'l4b'], ['l3', 'l4c'], ['l3', 'l4d'], ['l3', 'l4e'],
  ];
  // 弹窗决策文字
  const POPUPS = {
    l1: { title: '感知触发', tag: 'SCADA', text: 'B03 齿轮箱油温 71℃↑0.8/h，振动上升，触发预警。' },
    l2: { title: '边缘上传', tag: '边缘网关', text: '多模态数据（时序+音频+图像）压缩上传至区域智能体。' },
    l3: { title: 'L3 研判', tag: 'RAG', text: '调出 5 个历史相似案例，研判故障概率 82%，建议当日消缺。' },
    l4a: { title: '健康评估', tag: '决策', text: '齿轮箱健康分 58，剩余寿命预警，列为最高优先级。' },
    l4b: { title: '检修排程', tag: '决策', text: '插入今日 08:00-16:00 登机作业窗口，避开 7 级阵风。' },
    l4c: { title: '协同调度', tag: 'A2A', text: '通知区域智能体协调邻场停机计划，减少损失电量。' },
    l4d: { title: '工单生成', tag: '决策', text: '自动生成消缺工单 WO-B03-0728，附作业指导书。' },
    l4e: { title: '备件调度', tag: 'A2A', text: '北部湾库齿轮箱油泵×1 预留，滤芯不足自动跨库调拨。' },
  };
  // 触发时序（ms）
  const SEQ = [
    { t: 0, alert: true },
    { t: 300, node: 'l1', popup: 'l1', edge: null },
    { t: 1500, node: 'l2', popup: 'l2', edge: ['l1', 'l2'] },
    { t: 3000, node: 'l3', popup: 'l3', edge: ['l2', 'l3'] },
    { t: 4600, node: 'l4a', popup: 'l4a', edge: ['l3', 'l4a'] },
    { t: 5200, node: 'l4b', popup: 'l4b', edge: ['l3', 'l4b'] },
    { t: 5800, node: 'l4c', popup: 'l4c', edge: ['l3', 'l4c'] },
    { t: 6400, node: 'l4d', popup: 'l4d', edge: ['l3', 'l4d'] },
    { t: 7000, node: 'l4e', popup: 'l4e', edge: ['l3', 'l4e'] },
  ];
  const STEPS = ['感知', '上传', 'L3 研判', 'L4 决策执行'];

  let timers = [];
  let built = false;

  function build() {
    const stage = $('linkageStage'); if (!stage) return;
    // 连线 SVG（用节点百分比坐标，viewBox 0-100）
    const svg = $('lkCanvas');
    svg.setAttribute('viewBox', '0 0 100 100');
    const nodeById = Object.fromEntries(NODES.map((n) => [n.id, n]));
    svg.innerHTML = EDGES.map(([a, b]) => {
      const na = nodeById[a], nb = nodeById[b];
      return `<line class="lk-edge" data-edge="${a}-${b}" x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}"/>`;
    }).join('');
    // 节点 + 弹窗
    stage.querySelectorAll('.lk-node,.lk-popup,.lk-alert-icon,.lk-timeline').forEach((el) => el.remove());
    NODES.forEach((n) => {
      const el = document.createElement('div');
      el.className = 'lk-node'; el.id = `node-${n.id}`;
      el.style.left = `${n.x}%`; el.style.top = `${n.y}%`; el.style.setProperty('--lk-color', n.color);
      el.innerHTML = `<div class="ln-badge"><i data-lucide="${n.icon}"></i></div><div class="ln-tier">${n.tier}</div><div class="ln-name">${n.name}</div>`;
      stage.appendChild(el);
      const p = POPUPS[n.id];
      if (p) {
        const pop = document.createElement('div');
        pop.className = 'lk-popup'; pop.id = `pop-${n.id}`;
        pop.style.left = `${n.x}%`; pop.style.top = `${n.y}%`; pop.style.setProperty('--lk-color', n.color);
        pop.innerHTML = `<h6><i data-lucide="sparkles"></i>${p.title}</h6><p>${p.text}</p><span class="lk-tag">${p.tag}</span>`;
        stage.appendChild(pop);
      }
    });
    // 预警图标（挂 L1 上方）
    const alert = document.createElement('div');
    alert.className = 'lk-alert-icon'; alert.id = 'lkAlert';
    alert.style.left = '50%'; alert.style.top = '78%';
    alert.innerHTML = '<i data-lucide="alert-triangle"></i>';
    stage.appendChild(alert);
    // 时间轴
    const tl = document.createElement('div');
    tl.className = 'lk-timeline'; tl.id = 'lkTimeline';
    tl.innerHTML = STEPS.map((s, i) => `<span class="lt-label">${s}</span><div class="lt-step" data-step="${i}"></div>`).join('');
    stage.appendChild(tl);
    built = true;
    if (window.lucide) window.lucide.createIcons();
  }

  function reset() {
    timers.forEach(clearTimeout); timers = [];
    document.querySelectorAll('#linkageStage .lk-node').forEach((el) => el.classList.remove('lit'));
    document.querySelectorAll('#linkageStage .lk-popup').forEach((el) => el.classList.remove('show'));
    document.querySelectorAll('#lkCanvas .lk-edge').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('#lkTimeline .lt-step').forEach((el) => el.classList.remove('done'));
    const a = $('lkAlert'); if (a) a.classList.remove('show');
  }

  const stepOfNode = (id) => id === 'l1' ? 0 : id === 'l2' ? 1 : id === 'l3' ? 2 : 3;

  function play() {
    reset();
    SEQ.forEach((s) => {
      timers.push(setTimeout(() => {
        if (s.alert) { const a = $('lkAlert'); if (a) a.classList.add('show'); }
        if (s.edge) { const e = document.querySelector(`[data-edge="${s.edge[0]}-${s.edge[1]}"]`); if (e) e.classList.add('active'); }
        if (s.node) {
          const n = $(`node-${s.node}`); if (n) n.classList.add('lit');
          const st = document.querySelector(`#lkTimeline .lt-step[data-step="${stepOfNode(s.node)}"]`); if (st) st.classList.add('done');
        }
        if (s.popup) { timers.push(setTimeout(() => { const p = $(`pop-${s.popup}`); if (p) p.classList.add('show'); }, 200)); }
      }, s.t));
    });
    // 循环
    timers.push(setTimeout(() => { if (State.view === 'linkage') play(); }, 11000));
  }

  function render() {
    if (!built) build();
    play();
  }

  window.extRenderers['linkage'] = render;
  document.addEventListener('DOMContentLoaded', () => {
    const btn = $('lkReplay'); if (btn) btn.addEventListener('click', () => { if (!built) build(); play(); });
  });
})();