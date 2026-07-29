/* platform.js — PRD v2：数字孪生视频 / 28 测点 / 场级图表 / 巡检工作台模态 */
const WF = WindFarmData;
const State = {
  view: 'twin',
  role: 'ops',
  calendarDate: new Date(2026, 6, 1),
  selectedTurbineId: '',
  monoTurbineId: '',
  opsDetailId: '',
  activityFilter: 'all',
  conversations: [],
  activeConversationId: null,
  tickTimer: null,
};
const viewNames = {
  twin: '数字孪生',
  'region-twin': '多场站数字孪生',
  'dq-twin': '多场站数字孪生',
  'dq-board': '大区看板',
  'region-daq': '大区看板',
  'region-ops': '区域协同',
  field: '场级管理',
  mono: '单机监控',
  'ops-detail': '测点详情',
  inspection: '智能巡检',
  linkage: '智能体联动',
  assistant: '智能助手',
  predict: '预测维护',
};
const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const refreshIcons = () => { if (window.lucide) window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } }); };
window.extRenderers = window.extRenderers || {};
window.State = State;
window.esc = esc;
window.refreshIcons = refreshIcons;
window.showView = showView;

function showView(view) {
  // region-daq 兼容旧 hash → dq-board
  if (view === 'region-daq') view = 'dq-board';
  const safe = viewNames[view] ? view : 'twin';
  State.view = safe;
  document.querySelectorAll('.platform-view').forEach((el) => {
    const on = el.id === `view-${safe}`;
    el.classList.toggle('hidden', !on);
    if (on) { el.classList.remove('view-fade'); void el.offsetWidth; el.classList.add('view-fade'); }
  });
  document.querySelectorAll('.platform-nav [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === safe));
  if (location.hash !== `#${safe}`) history.replaceState(null, '', `#${safe}`);
  const renderers = Object.assign({
    twin: renderTwin, field: renderField, mono: renderMono, inspection: renderInspection,
    assistant: renderAssistant, predict: renderPredict,
  }, window.extRenderers);
  renderers[safe] && renderers[safe]();
  refreshIcons();
}

function renderFarmSelect() {
  const opts = WF.farms.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
  const el = document.getElementById('farmSelect');
  if (el) { el.innerHTML = opts; el.value = WF.activeFarmId; }
}

function drawLine(canvas, series, opts = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const ratio = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 280;
  const h = canvas.height;
  canvas.width = w * ratio; ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pad = 4;
  const all = series.flatMap((s) => s.data).filter((v) => v != null);
  const min = opts.min ?? Math.min(...all) * 0.9;
  const max = opts.max ?? (Math.max(...all) * 1.08 || 1);
  ctx.strokeStyle = 'rgba(64,158,255,.12)';
  for (let r = 0; r <= 3; r++) { const y = pad + r * (h - pad * 2) / 3; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  series.forEach((s) => {
    const pts = s.data;
    const step = w / Math.max(1, pts.length - 1);
    const yOf = (v) => h - pad - (v - min) / (max - min || 1) * (h - pad * 2);
    if (s.fill) {
      ctx.beginPath();
      let started = false;
      pts.forEach((v, i) => { if (v == null) return; const x = i * step, y = yOf(v); started ? ctx.lineTo(x, y) : ctx.moveTo(x, y); started = true; });
      const lastIdx = pts.reduce((acc, v, i) => (v != null ? i : acc), 0);
      ctx.lineTo(lastIdx * step, h); ctx.lineTo(0, h); ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, s.color + '55'); g.addColorStop(1, 'transparent');
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.beginPath(); ctx.lineWidth = 1.5; ctx.strokeStyle = s.color; if (s.dash) ctx.setLineDash([4, 3]); else ctx.setLineDash([]);
    let moved = false;
    pts.forEach((v, i) => { if (v == null) { moved = false; return; } const x = i * step, y = yOf(v); moved ? ctx.lineTo(x, y) : ctx.moveTo(x, y); moved = true; });
    ctx.stroke(); ctx.setLineDash([]);
  });
}

function bindVideoFallback(videoId, fallbackId) {
  const v = document.getElementById(videoId);
  const fb = document.getElementById(fallbackId);
  if (!v || !fb) return;
  // 默认隐藏 fallback，只在确认加载失败时才显示，避免盖住正在加载的视频
  fb.style.display = 'none';
  v.removeAttribute('data-ok');
  const hide = () => { fb.style.display = 'none'; v.setAttribute('data-ok', '1'); };
  const show = () => { if (v.getAttribute('data-ok') !== '1') fb.style.display = 'grid'; };
  v.addEventListener('loadedmetadata', hide);
  v.addEventListener('loadeddata', hide);
  v.addEventListener('playing', hide);
  v.addEventListener('canplay', hide);
  v.addEventListener('error', show);
  // 主动触发一次加载
  try { v.load(); } catch (e) { /* ignore */ }
  // 给大文件留足 8s 加载窗口，超时且仍未就绪才显示占位
  setTimeout(() => { if (v.readyState < 2) show(); else hide(); }, 8000);
}

/* ============ 数字孪生：中央视频 + 侧栏 + 4 浮层 ============ */
async function applyTwinFleet() {
  const { ok, data } = await Api.twinTurbines();
  if (!ok || !data || !Array.isArray(data.items)) return null;
  data.items.forEach((tw) => {
    const t = WF.getTurbine(tw.id);
    if (t && tw.telemetry) Object.assign(t.telemetry, mapTwinTelemetry(tw.telemetry));
  });
  State.twinFleetLive = data.source || 'local';
  return data.source || 'local';
}
function twinSourceBadge(src) {
  if (src === 'upstream') return '<span class="chip" style="border-color:var(--green);color:var(--green)"><span class="dot normal"></span>数字孪生服务直连</span>';
  if (src === 'local') return '<span class="chip" style="border-color:var(--cyan);color:var(--cyan)"><span class="dot normal"></span>孪生模型接入</span>';
  return '<span class="chip"><span class="dot pending"></span>本地模拟数据</span>';
}
async function renderTwin() {
  const m = WF.metrics();
  const titleEl = document.getElementById('twinFarmTitle');
  if (titleEl) titleEl.textContent = `${WF.name} · 御风枢运营中心`;

  // 左侧概览 / 状态分布 / 气象（视频占满模式下已隐藏，保留容错）
  const ov = document.getElementById('twinOverview');
  if (ov) ov.innerHTML = [
    ['总装机容量', `${m.capacity}`, ' MW', ''],
    ['在运风机', `${m.operational}`, `/${m.total} 台`, 'green'],
    ['实时总功率', `${m.totalPower.toLocaleString()}`, ' kW', ''],
    ['设备可利用率', `${m.availability}`, ' %', ''],
    ['当日发电量', `${WF.generation.day}`, ' 万kWh', ''],
    ['年累计发电', `${WF.generation.year.toLocaleString()}`, ' 万kWh', ''],
    ['损失电量', '8.6', ' 万kWh', 'amber'],
    ['活动预警', `${m.abnormal}`, ' 项', m.abnormal ? 'red' : ''],
    ['待办工单', `${m.anomalies}`, ' 单', m.anomalies ? 'amber' : ''],
  ].map(([l, v, u, t]) => `<div class="stat-row"><span class="lbl">${l}</span><span class="val ${t}">${v}<em>${u}</em></span></div>`).join('');

  const donut = document.getElementById('twinDonut');
  if (donut) {
    const nP = (m.running / m.total * 100), pdP = (m.pending / m.total * 100), abP = (m.abnormal / m.total * 100);
    donut.innerHTML = `<div class="donut" style="--n:${nP};--pd:${pdP};--ab:${abP}"><div class="d-center"><b>${m.total}</b><span>台机组</span></div></div>
      <div class="donut-legend">
        <div class="dl"><span class="dot normal"></span>正常运行<b>${m.running}</b></div>
        <div class="dl"><span class="dot pending"></span>待巡检<b>${m.pending}</b></div>
        <div class="dl"><span class="dot abnormal"></span>故障停机<b>${m.abnormal}</b></div>
        <div class="dl"><span class="dot stopped"></span>维护中<b>${m.stopped}</b></div>
      </div>`;
  }

  const wEl = document.getElementById('twinWeather');
  if (wEl) {
    const wx = WF.weather;
    wEl.innerHTML = [
      ['当前风速', wx.windSpeed, ' m/s'], ['风向', wx.windDir, '°'], ['环境温度', wx.temp, '℃'], ['湿度', wx.humidity, '%'],
    ].map(([l, v, u]) => `<div class="stat-row"><span class="lbl">${l}</span><span class="val">${v}<em>${u}</em></span></div>`).join('');
  }

  // 中央视频（纯视频，无浮层/标题标签）
  bindVideoFallback('twinVideo', 'twinVideoFallback');
  renderTwinAlarms();
  const pc = document.getElementById('powerChart');
  if (pc) drawLine(pc, [{ data: WF.powerCurve(), color: '#00D4FF', fill: true }], { min: 0 });

  applyTwinFleet().then((src) => {
    if (!src) return;
    renderStrip();
    const tag = document.getElementById('twinSourceTag');
    if (tag) tag.innerHTML = twinSourceBadge(src);
  });

  const mo = WF.monthly;
  const ratesEl = document.getElementById('twinRates');
  if (ratesEl) ratesEl.innerHTML = [
    ['巡检完成率', Math.round(mo.completed / mo.planned * 100)], ['故障处理率', mo.faultResolved], ['设备可用率', +m.availability],
  ].map(([l, v]) => `<div class="rate-item"><div class="rt-head"><span>${l}</span><b>${v}%</b></div><div class="rate-bar"><i style="width:${v}%"></i></div></div>`).join('');

  renderStrip();
}

function renderTwinAlarms() {
  const list = WF.alarms();
  const box = document.getElementById('twinAlarms');
  box.innerHTML = list.length ? list.map((a) => `<div class="alarm-item ${a.level}" data-turbine="${a.turbineId}"><span class="a-time">${esc(a.time)}</span><div><span class="a-turb">${a.turbineId}</span> <span class="a-text">${esc(a.text)}</span></div></div>`).join('') : '<div class="empty-hint">当前无活动告警</div>';
  box.querySelectorAll('[data-turbine]').forEach((el) => el.addEventListener('click', () => openMono(el.dataset.turbine)));
}

function renderStrip() {
  const strip = document.getElementById('turbineStrip');
  strip.innerHTML = WF.turbines.map((t) => `<button class="strip-card" data-turbine="${t.id}"><div class="sc-top"><span class="dot ${t.status}"></span>${t.id}</div><div class="sc-pw">${t.telemetry.power}<span class="sc-unit"> kW</span></div></button>`).join('');
  strip.querySelectorAll('[data-turbine]').forEach((el) => el.addEventListener('click', () => openMono(el.dataset.turbine)));
}

/* ============ 场级管理：看板 + 图表 + 日历 + 任务（无孪生实景） ============ */
const statusNames = { pending: '待执行', completed: '已完成', overdue: '已逾期', abnormal: '有异常' };
function renderField() {
  const m = WF.metrics(); const mo = WF.monthly; const g = WF.generation;
  const ex = WF.fieldExtraMetrics ? WF.fieldExtraMetrics() : {};
  document.getElementById('kpiGrid').innerHTML = [
    ['calendar-check', '月度巡检完成率', `${ex.inspectRate ?? Math.round(mo.completed / mo.planned * 100)}%`, `已完成 ${mo.completed}/${mo.planned} 台`, ''],
    ['clipboard-list', '待处理工单', `${ex.pendingOrders ?? m.anomalies}`, `涉及 ${m.abnormal} 台风机`, 'red'],
    ['zap', '本月发电量', `${ex.monthGen ?? g.current}`, `同比 +${g.yearOnYear}%`, 'green'],
    ['shield-check', '设备可用率', `${ex.availability ?? m.availability}%`, `在运 ${m.operational}/${m.total}`, ''],
    ['timer', '平均故障响应', `${ex.avgResponseMin ?? 38}`, '分钟', ''],
    ['users', '人员出勤率', `${ex.attendance ?? 96}%`, '本月', ''],
    ['package', '备件库存预警', `${ex.spareWarn ?? 2}`, '项临界', 'amber'],
    ['shield', '安全天数', `${ex.safeDays ?? 186}`, '天', 'green'],
    ['graduation-cap', '培训完成率', `${ex.trainRate ?? 91}%`, '本季度', ''],
    ['scan-search', '巡检覆盖率', `${ex.inspectCover ?? 87.5}%`, '本月', ''],
    ['check-circle', '隐患整改率', `${ex.hazardFix ?? 94}%`, '闭环', ''],
    ['trending-down', '损失电量', `${ex.lossKwh ?? 8.6}`, '万kWh', 'amber'],
  ].map(([ic, l, v, n, t]) => `<article class="panel kpi-card"><div class="k-lbl"><i data-lucide="${ic}"></i>${l}</div><div class="k-val ${t}">${v}</div><div class="k-note">${n}</div></article>`).join('');

  // 损失电量趋势
  const loss = (ex.lossTrend30) || WF.lossTrend();
  drawLine(document.getElementById('fieldLossChart'), [{ data: loss, color: '#FFA502', fill: true }], { min: 0 });

  // 故障类型柱状
  const types = ex.faultTypes || [];
  const maxC = Math.max(...types.map((t) => t.count), 1);
  document.getElementById('fieldFaultBars').innerHTML = types.map((t) => `
    <div class="bc-col"><span class="bc-val">${t.count}</span>
      <div class="bc-bar" style="height:${Math.round(t.count / maxC * 70)}px"></div>
      <span class="bc-label">${esc(t.name)}</span></div>`).join('');

  renderCalendar();
  renderActivities();
}
function dateKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function renderCalendar() {
  const y = State.calendarDate.getFullYear(), mo = State.calendarDate.getMonth();
  document.getElementById('calendarTitle').textContent = `${y}年${mo + 1}月`;
  const first = new Date(y, mo, 1), start = new Date(y, mo, 1 - first.getDay());
  const weeks = ['日', '一', '二', '三', '四', '五', '六'].map((d) => `<div class="cal-week">${d}</div>`);
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const key = dateKey(d);
    const tasks = WF.schedules.filter((t) => t.date === key);
    const cls = ['cal-day']; if (d.getMonth() !== mo) cls.push('muted'); if (key === WF.today) cls.push('today');
    return `<button class="${cls.join(' ')}" data-date="${key}"><span class="d-num">${d.getDate()}</span><span class="cal-dots">${tasks.map((t) => `<span class="cd ${t.status}"></span>`).join('')}</span></button>`;
  });
  document.getElementById('calendarGrid').innerHTML = [...weeks, ...days].join('');
  document.querySelectorAll('.cal-day').forEach((b) => b.addEventListener('click', () => showSchedule(b.dataset.date, b)));
}
function showSchedule(date, btn) {
  document.querySelectorAll('.cal-day').forEach((d) => d.classList.remove('selected'));
  btn.classList.add('selected');
  const tasks = WF.schedules.filter((t) => t.date === date);
  const detail = document.getElementById('scheduleDetail');
  if (!tasks.length) { detail.className = 'schedule-detail empty'; detail.textContent = `${date} 暂无巡检任务`; return; }
  detail.className = 'schedule-detail';
  detail.innerHTML = tasks.map((t) => `<div class="sched-row"><span><b style="color:var(--cyan)">${esc(t.turbineId)}</b> · ${esc(t.type)}巡检 · ${esc(t.inspector)}</span><span class="chip"><span class="cd ${t.status}"></span>${statusNames[t.status] || t.status}</span></div>`).join('');
}
function renderActivities() {
  const f = State.activityFilter;
  const list = WF.activities.filter((a) => f === 'all' || a.type === f);
  document.getElementById('activityList').innerHTML = list.length ? list.map((a) => `<div class="activity-row ${a.tone === 'danger' ? 'danger' : ''}"><span class="act-time">${esc(a.time)}</span><span class="act-tag ${a.type}">${a.type}</span><span class="act-text"><b class="act-turb">${esc(a.turbineId)}</b> ${esc(a.text)}</span><span class="act-handler">${esc(a.handler)}</span></div>`).join('') : '<div class="empty-hint">暂无记录</div>';
}

/* ============ 单机监控 ============ */
const PARTS = {
  blade: { name: '叶片', keys: [['桨距角', 'pitch', '°'], ['转速', 'rotorRpm', 'rpm']] },
  hub: { name: '轮毂', keys: [['转速', 'rotorRpm', 'rpm'], ['风速', 'windSpeed', 'm/s']] },
  nacelle: { name: '机舱', keys: [['机舱温度', 'nacelleTemp', '℃'], ['偏航角', 'yaw', '°']] },
  gearbox: { name: '齿轮箱', keys: [['油温', 'gearboxOilTemp', '℃'], ['振动', 'vibration', 'mm/s']] },
  generator: { name: '发电机', keys: [['温度', 'generatorTemp', '℃'], ['电压', 'voltage', 'V']] },
  tower: { name: '塔筒', keys: [['偏航角', 'yaw', '°'], ['功率', 'power', 'kW']] },
};
function turbineScene(activePart, spin, status) {
  const cls = (id) => `mt-part${activePart === id ? ' active' : ''}`;
  return `<div class="mono-turbine ${status || ''}" style="--spin:${spin}s">
    <span class="mt-tower ${cls('tower')}" data-part="tower" title="塔筒"></span>
    <span class="mt-nacelle ${cls('nacelle')}" data-part="nacelle" title="机舱"></span>
    <span class="mt-gearbox ${cls('gearbox')}" data-part="gearbox" title="齿轮箱"></span>
    <span class="mt-generator ${cls('generator')}" data-part="generator" title="发电机"></span>
    <span class="mt-hub ${cls('hub')}" data-part="hub" title="轮毂"></span>
    <span class="mt-rotor"><i class="mt-blade"></i><i class="mt-blade"></i><i class="mt-blade"></i></span>
    <span class="mt-hit ${cls('blade')}" data-part="blade" title="叶片"></span>
  </div>`;
}
function openMono(id) { State.monoTurbineId = id; State.selectedTurbineId = id; showView('mono'); }

function mapTwinTelemetry(tw) {
  return {
    power: Math.round(tw.power_kw),
    windSpeed: +(+tw.wind_speed_mps).toFixed(1),
    rotorRpm: +(+tw.rotor_rpm).toFixed(1),
    pitch: +(+tw.pitch_angle_deg).toFixed(1),
    nacelleTemp: +(+tw.ambient_temp_c).toFixed(1),
    gearboxOilTemp: +(+tw.gearbox_oil_temp_c).toFixed(1),
    generatorTemp: +(+tw.generator_temp_c).toFixed(1),
    yaw: Math.round(tw.nacelle_direction_deg),
    voltage: Math.round(tw.voltage_v),
    current: Math.round(tw.current_a),
    vibration: +(+tw.gearbox_vibration_rms).toFixed(2),
  };
}
async function applyTwinTelemetry(t) {
  const { ok, data } = await Api.twinTurbine(t.id);
  if (!ok || !data || !data.telemetry) return null;
  Object.assign(t.telemetry, mapTwinTelemetry(data.telemetry));
  t.telemetry.activePower = t.telemetry.power;
  t.telemetry.activePowerAlias = t.telemetry.power;
  return data.source || 'local';
}
function setMonoSource(src) {
  State.monoTwinLive = !!src;
  const el = document.getElementById('monoStatus');
  if (!el) return;
  const t = WF.getTurbine(State.monoTurbineId);
  let badge;
  if (src === 'upstream') badge = '<span class="chip" style="border-color:var(--green);color:var(--green)"><span class="dot normal"></span>数字孪生服务直连</span>';
  else if (src === 'local') badge = '<span class="chip" style="border-color:var(--cyan);color:var(--cyan)"><span class="dot normal"></span>孪生模型接入</span>';
  else badge = '<span class="chip"><span class="dot pending"></span>本地模拟数据</span>';
  el.innerHTML = `<span class="dot ${t.status}"></span>${WF.statusLabels[t.status]} ${badge}`;
}
async function renderMono() {
  const sel = document.getElementById('monoSelector');
  sel.innerHTML = WF.turbines.map((t) => `<option value="${t.id}">${t.id} · ${esc(t.model)}</option>`).join('');
  if (!State.monoTurbineId) State.monoTurbineId = 'B03';
  if (!WF.getTurbine(State.monoTurbineId)) State.monoTurbineId = WF.turbines[0].id;
  sel.value = State.monoTurbineId;
  const t = WF.getTurbine(State.monoTurbineId); if (!t) return;
  const live = await applyTwinTelemetry(t);
  document.getElementById('monoContext').textContent = `${t.id}号风机 · ${t.model} · ${WF.statusLabels[t.status]}`;
  const spin = Math.max(2.2, 8 - t.telemetry.rotorRpm / 2.5);
  document.getElementById('turbineSvgWrap').innerHTML = turbineScene(null, spin, t.status);
  document.getElementById('partInfo').textContent = '点击部件查看关键参数';
  bindParts(t);
  document.getElementById('monoBasic').innerHTML = [
    ['风机编号', t.id], ['机型', t.model], ['投运日期', t.commissionDate], ['累计运行', `${t.runningHours.toLocaleString()} h`], ['累计发电', `${t.totalGeneration} 万kWh`], ['上次巡检', t.lastInspection],
  ].map(([l, v]) => `<div class="ir"><span>${l}</span><b>${esc(v)}</b></div>`).join('');
  setMonoSource(live);
  renderGauges(t);
  renderMonoPointMatrix(t);
  renderTrendTri(t);
  document.getElementById('faultRows').innerHTML = (t.faults || []).length ? t.faults.map((f) => `<tr><td class="mono">${esc(f.time)}</td><td class="mono">${esc(f.code)}</td><td>${esc(f.desc)}</td><td class="lv-${f.level}">${f.level}</td><td>${esc(f.state)}</td></tr>`).join('') : '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:20px">暂无故障记录</td></tr>';
}
function bindParts(t) {
  const spin = Math.max(2.2, 8 - t.telemetry.rotorRpm / 2.5);
  const wrap = document.getElementById('turbineSvgWrap');
  document.querySelectorAll('.mono-turbine .mt-part').forEach((el) => {
    el.addEventListener('click', () => {
      const key = el.dataset.part; const p = PARTS[key];
      wrap.innerHTML = turbineScene(key, spin, t.status);
      bindParts(t);
      document.getElementById('partInfo').innerHTML = `<h4>${p.name}</h4>${p.keys.map(([l, k, u]) => `<div class="ir"><span>${l}</span><b>${t.telemetry[k]} ${u}</b></div>`).join('')}`;
    });
  });
}
function gTone(k, v) {
  if (k === 'gearboxOilTemp') return v > 72 ? 'crit' : v > 65 ? 'warn' : '';
  if (k === 'generatorTemp') return v > 82 ? 'crit' : v > 75 ? 'warn' : '';
  if (k === 'vibration') return v > 3 ? 'crit' : v > 2 ? 'warn' : '';
  return '';
}
function renderGauges(t) {
  const tm = t.telemetry;
  const items = [
    ['实时功率', 'power', 'kW', 2500], ['风速', 'windSpeed', 'm/s', 20], ['转速', 'rotorRpm', 'rpm', 18], ['桨距角', 'pitch', '°', 90],
    ['机舱温度', 'nacelleTemp', '℃', 60], ['齿轮箱油温', 'gearboxOilTemp', '℃', 90], ['发电机温度', 'generatorTemp', '℃', 100], ['偏航角', 'yaw', '°', 360],
  ];
  document.getElementById('gaugeGrid').innerHTML = items.map(([l, k, u, max]) => {
    const v = tm[k]; const tone = gTone(k, v); const pct = Math.min(100, v / max * 100);
    return `<div class="gauge-card"><div class="g-lbl">${l}</div><div class="g-val ${tone}">${v}<span class="g-unit"> ${u}</span></div><div class="g-bar"><i style="width:${pct}%"></i></div></div>`;
  }).join('');
}
function renderMonoPointMatrix(t) {
  const box = document.getElementById('monoPointMatrix');
  if (!box || !WF.getTelemetryFlat) return;
  const rows = WF.getTelemetryFlat(t.id);
  box.innerHTML = rows.map((r) => {
    const tone = (String(r.label).includes('油温') && Number(r.raw) > 65) ? 'warn' : '';
    const unit = r.isBool ? '' : (r.unit || '');
    return `<div class="point-cell" title="${esc(r.group)} · ${esc(r.source)}">
      <div class="pc-label">${esc(r.label)}</div>
      <div class="pc-val-row"><span class="pc-val ${tone}">${esc(r.value)}<span class="pc-unit">${unit ? ' ' + unit : ''}</span></span>
      <span class="pc-src">${esc(r.source)}</span></div>
    </div>`;
  }).join('');
}
function renderTrendTri(t) {
  const p = WF.trend(7, t.telemetry.power / 100, 4);
  const w = WF.trend(7, t.telemetry.windSpeed, 2);
  const tmp = t.gearboxOilTempTrend
    ? t.gearboxOilTempTrend.slice(-7)
    : WF.trend(7, t.telemetry.gearboxOilTemp, 3);
  document.getElementById('trendPowerLabel').textContent = `${t.telemetry.power} kW`;
  document.getElementById('trendWindLabel').textContent = `${t.telemetry.windSpeed} m/s`;
  document.getElementById('trendTempLabel').textContent = `${t.telemetry.gearboxOilTemp} ℃`;
  drawLine(document.getElementById('trendPower'), [{ data: p, color: '#00D4FF', fill: true }], { min: 0 });
  drawLine(document.getElementById('trendWind'), [{ data: w, color: '#00E676', fill: true }], { min: 0 });
  drawLine(document.getElementById('trendTemp'), [{ data: tmp, color: '#FFA502', fill: true }], { min: 40 });
}

/* ============ 智能巡检 ============ */
function renderInspection() {
  const sel = document.getElementById('turbineSelector');
  sel.innerHTML = WF.turbines.map((t) => `<option value="${t.id}">${t.id} · ${esc(t.model)}</option>`).join('');
  if (!State.selectedTurbineId) State.selectedTurbineId = 'B03';
  sel.value = State.selectedTurbineId;
  const t = WF.getTurbine(State.selectedTurbineId);
  document.getElementById('inspectionContext').textContent = `${t.id}号风机 · ${t.model} · 多模态 AI 辅助巡检`;
  document.getElementById('mlList').innerHTML = WF.mlCapabilities.map((c) => `<div class="ml-row"><span>${c.name}</span><b class="mono" style="color:${c.color}">${c.acc}%</b><div class="ml-bar"><i style="width:${c.acc}%;background:${c.color}"></i></div></div>`).join('');
  bindVideoFallback('helmetVideo', 'helmetVideoFallback');

  const samples = (WF.inspectionAiSamples && WF.inspectionAiSamples()) || [];
  document.getElementById('aiResults').innerHTML = samples.length ? samples.map((d) => `<div class="ai-result">
    <div class="ar-head"><span class="defect">${esc(d.type)}</span><span class="conf">${d.conf}%</span></div>
    <div class="ar-basis">依据 · ${esc(d.basis)} · 机组 ${esc(d.turbine)}</div>
    <div class="sev">严重程度：<b style="color:${d.sev === '严重' ? 'var(--red)' : d.sev === '一般' ? 'var(--amber)' : 'var(--cyan)'}">${esc(d.sev)}</b></div>
    ${d.advice ? `<div class="ar-advice"><i data-lucide="lightbulb" style="width:11px;vertical-align:-1px"></i> 处置建议：${esc(d.advice)}</div>` : ''}
  </div>`).join('') : '<div class="empty-hint">暂无 AI 研判结果</div>';

  const faults = (WF.inspectionFaultSamples && WF.inspectionFaultSamples()) || [];
  document.getElementById('inspectFaults').innerHTML = faults.map((f) => `<div class="alarm-item ${f.level}"><span class="a-time">${esc(f.time)}</span><div><span class="a-turb">${esc(f.code)}</span> <span class="a-text">${esc(f.text)}</span></div></div>`).join('');
}

/* ============ 智能助手：按角色 iframe ============ */
function renderAssistant() {
  const role = State.role || 'ops';
  const map = { ops: 'opsChatFrame', field: 'mgrChatPlaceholder', region: 'regChatPlaceholder', daqu: 'dqChatPlaceholder' };
  const desc = {
    ops: '运维巡检 chatbot · Dify 全屏嵌入',
    field: '场站负责人 chatbot · 占位（搜 mgrChatPlaceholder 填 src）',
    region: '区域运营 chatbot · 占位（搜 regChatPlaceholder 填 src）',
    daqu: '大区运营 chatbot · 占位（搜 dqChatPlaceholder 填 src）',
  };
  const d = document.getElementById('assistantDesc');
  if (d) d.textContent = desc[role] || '';
  Object.values(map).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const show = document.getElementById(map[role] || map.ops);
  if (show) show.style.display = 'flex';
}

/* ============ 预测维护（保留） ============ */
function renderPredict() {
  const sel = document.getElementById('predSelector');
  sel.innerHTML = WF.turbines.map((t) => `<option value="${t.id}">${t.id} · ${esc(t.model)}</option>`).join('');
  if (!State.monoTurbineId) State.monoTurbineId = WF.turbines[0].id;
  sel.value = State.monoTurbineId;
  const t = WF.getTurbine(State.monoTurbineId) || WF.turbines[0];
  const h = t.health;
  const parts = [['齿轮箱', h.gearbox], ['发电机', h.generator], ['叶片', h.blade], ['主轴承', h.mainBearing]];
  document.getElementById('healthGrid').innerHTML = parts.map(([n, v]) => {
    const rc = v < 70 ? 'var(--red)' : v < 85 ? 'var(--amber)' : 'var(--green)';
    return `<article class="panel health-card"><div class="health-ring" style="--v:${v};--rc:${rc}"><b>${v}%</b></div><div class="h-name">${n}健康度</div></article>`;
  }).join('');
  document.getElementById('rulList').innerHTML = parts.map(([n, v]) => `<div class="rul-row"><span>${n}</span><span>剩余寿命 <b>${Math.round(v / 100 * 60)}</b> 个月 · 建议 ${v < 70 ? '尽快检修' : v < 85 ? '3个月内检查' : '正常维护'}</span></div>`).join('');
  const warns = [];
  if (h.gearbox < 70) warns.push({ lv: 'high', text: `${t.id} 齿轮箱健康度偏低，油温与振动趋势上升`, eta: '预计 4-6 周', lvl: '高' });
  if (h.blade < 75) warns.push({ lv: 'high', text: `${t.id} 叶片存在疲劳损伤退化趋势`, eta: '预计 8 周', lvl: '高' });
  if (h.mainBearing < 80) warns.push({ lv: '', text: `${t.id} 主轴承温升缓慢增大`, eta: '预计 12 周', lvl: '中' });
  if (!warns.length) warns.push({ lv: '', text: `${t.id} 各部件健康趋势平稳，无预警`, eta: '—', lvl: '低' });
  document.getElementById('warnList').innerHTML = warns.map((w) => `<div class="warn-item ${w.lv}"><span class="w-lv">${w.lvl}</span><span>${esc(w.text)}</span><span class="w-eta">${w.eta}</span></div>`).join('');
  const hist = WF.trend(7, h.gearbox, 3);
  const last = hist[hist.length - 1];
  const decay = h.gearbox < 75 ? 3 : 0.8;
  const forecast = Array.from({ length: 4 }, (_, i) => +(last - (i + 1) * decay).toFixed(1));
  drawLine(document.getElementById('predChart'), [
    { data: [...hist, null, null, null, null], color: '#00D4FF' },
    { data: [null, null, null, null, null, null, last, ...forecast], color: '#FFA502', dash: true },
  ], { min: 40, max: 100 });
}

function switchFarm(id) { WF.activeFarmId = id; WF.persist(); State.selectedTurbineId = ''; State.monoTurbineId = ''; renderFarmSelect(); showView(State.view); }

function openWorkbench() {
  // 模态 iframe，不新开 tab
  const mask = document.getElementById('workbenchMask');
  const frame = document.getElementById('workbenchFrame');
  if (frame && !frame.src) frame.src = '/static/inspection.html';
  mask.classList.remove('hidden');
  refreshIcons();
}
function closeWorkbench() {
  document.getElementById('workbenchMask').classList.add('hidden');
}

function exportFarm() {
  const btn = document.getElementById('btnFarmExport'); btn.disabled = true;
  fetch('/api/wind-farm/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: WF.name, turbines: WF.turbines.map((t) => ({ id: t.id, model: t.model, status: t.status, anomalies: t.anomalies, lastInspection: t.lastInspection })), schedules: WF.schedules, activities: WF.activities.map((a) => ({ time: a.time, turbineId: a.turbineId, text: a.text, type: a.tone })), generation: { current: WF.generation.current, yearOnYear: WF.generation.yearOnYear } }) })
    .then((r) => { if (!r.ok) throw new Error(); return r.blob(); })
    .then((blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `风电场运维月报_${WF.month}.xlsx`; a.click(); URL.revokeObjectURL(a.href); })
    .catch(() => alert('Excel 导出失败，请确认本地服务已启动。'))
    .finally(() => { btn.disabled = false; });
}

function bindEvents() {
  document.querySelectorAll('.platform-nav [data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
  document.getElementById('farmSelect').addEventListener('change', (e) => switchFarm(e.target.value));
  document.getElementById('prevMonth').addEventListener('click', () => { State.calendarDate.setMonth(State.calendarDate.getMonth() - 1); renderCalendar(); });
  document.getElementById('nextMonth').addEventListener('click', () => { State.calendarDate.setMonth(State.calendarDate.getMonth() + 1); renderCalendar(); });
  document.getElementById('activityFilter').querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    State.activityFilter = b.dataset.f;
    document.getElementById('activityFilter').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    renderActivities();
  }));
  document.getElementById('monoSelector').addEventListener('change', (e) => { State.monoTurbineId = e.target.value; renderMono(); });
  document.getElementById('btnEnterInspect').addEventListener('click', () => { State.selectedTurbineId = State.monoTurbineId; showView('inspection'); });
  const btnDetail = document.getElementById('btnEnterDetail');
  if (btnDetail) btnDetail.addEventListener('click', () => { State.opsDetailId = State.monoTurbineId; showView('ops-detail'); });
  document.getElementById('turbineSelector').addEventListener('change', (e) => { State.selectedTurbineId = e.target.value; renderInspection(); });
  document.getElementById('btnOpenWorkbench').addEventListener('click', openWorkbench);
  document.getElementById('wbClose').addEventListener('click', closeWorkbench);
  document.getElementById('workbenchMask').addEventListener('click', (e) => { if (e.target.id === 'workbenchMask') closeWorkbench(); });
  document.getElementById('predSelector').addEventListener('change', (e) => { State.monoTurbineId = e.target.value; renderPredict(); });
  document.getElementById('petAvatar').addEventListener('click', () => showView('assistant'));
  document.getElementById('btnFarmExport').addEventListener('click', exportFarm);
  document.getElementById('btnImportFarm').addEventListener('click', () => document.getElementById('importModal').classList.remove('hidden'));
  document.getElementById('importClose').addEventListener('click', () => document.getElementById('importModal').classList.add('hidden'));
  document.getElementById('impSubmit').addEventListener('click', () => {
    const name = document.getElementById('impName').value.trim(); if (!name) { alert('请填写风场名称'); return; }
    WF.importFarm({ name, location: document.getElementById('impLoc').value.trim(), capacity: +document.getElementById('impCap').value, count: +document.getElementById('impCount').value, model: document.getElementById('impModel').value });
    document.getElementById('importModal').classList.add('hidden');
    renderFarmSelect(); showView('twin');
  });
  const photo = document.getElementById('inspectPhoto');
  if (photo) photo.addEventListener('change', () => alert('已上传现场照片，AI 正在分析…（演示）'));
}

function startClock() {
  const tick = () => {
    const d = new Date();
    document.getElementById('topbarClock').textContent = d.toLocaleTimeString('zh-CN', { hour12: false });
    const tc = document.getElementById('twinClock');
    if (tc) tc.textContent = `${WF.today} ${d.toLocaleTimeString('zh-CN', { hour12: false })}`;
  };
  tick(); setInterval(tick, 1000);
}

function init() {
  document.getElementById('sidebarUpdated').textContent = `数据更新于 ${WF.updatedAt}`;
  renderFarmSelect(); bindEvents(); startClock();
  if (window.PlatformExt && window.PlatformExt.init) window.PlatformExt.init();
  State.tickTimer = setInterval(async () => {
    WF.tick();
    if (State.view === 'twin') renderStrip();
    else if (State.view === 'mono') {
      const t = WF.getTurbine(State.monoTurbineId);
      if (State.monoTwinLive) await applyTwinTelemetry(t);
      renderGauges(t);
      renderMonoPointMatrix(t);
    }
  }, 4000);
  const hash = location.hash.slice(1);
  const initial = viewNames[hash] ? (hash === 'region-daq' ? 'dq-board' : hash) : 'twin';
  showView(initial);
  refreshIcons();
}
document.addEventListener('DOMContentLoaded', init);

window.renderField = renderField;
window.renderAssistant = renderAssistant;
window.openMono = openMono;
window.drawLine = drawLine;
