/* platform-ext.js — PRD v2：角色切换 / 导航过滤 / 4 浮层 / 区域·大区·测点详情渲染 */
(function () {
  const WF = window.WindFarmData;
  const $ = (id) => document.getElementById(id);

  const ROLES = {
    daqu:   { name: '大区·张总',   desc: '华南大区 · 战略风控',   color: 'var(--blue)',   defaultView: 'dq-board' },
    region: { name: '区域·李经理', desc: '华润电力深圳公司 · 检修协同', color: 'var(--purple)', defaultView: 'region-ops' },
    field:  { name: '场长·王站',   desc: '北部湾风电场 · 现场',   color: 'var(--green)',  defaultView: 'field' },
    ops:    { name: '运维·赵工',   desc: 'L3 风机检修专家',      color: 'var(--amber)',  defaultView: 'twin' },
  };
  // §七 导航可见
  const NAV = {
    ops:    ['twin', 'mono', 'ops-detail', 'inspection', 'assistant', 'predict'],
    field:  ['twin', 'field', 'inspection', 'assistant', 'predict'],
    region: ['region-twin', 'region-ops', 'assistant'],
    daqu:   ['dq-twin', 'dq-board', 'assistant'],
  };
  State.role = State.role || 'ops';

  function applyRoleColor(key) {
    document.documentElement.style.setProperty('--role-color', ROLES[key].color);
  }
  function renderRoleChip() {
    const r = ROLES[State.role];
    $('roleChipName').textContent = r.name;
    $('roleChipDesc').textContent = r.desc;
    const av = document.querySelector('#roleChip .role-avatar');
    if (av) av.style.background = r.color;
    document.querySelectorAll('#roleMenu .role-item').forEach((el) => el.classList.toggle('active', el.dataset.role === State.role));
  }
  function applyNavFilter() {
    const vis = NAV[State.role];
    document.querySelectorAll('.platform-nav [data-view]').forEach((b) => {
      b.style.display = vis.includes(b.dataset.view) ? '' : 'none';
    });
  }
  function setRole(key, opts) {
    if (!ROLES[key]) return;
    State.role = key;
    applyRoleColor(key);
    renderRoleChip();
    applyNavFilter();
    if (window.Assistant && window.Assistant.onRole) window.Assistant.onRole(key);
    if (!opts || !opts.keepView) showView(ROLES[key].defaultView);
    $('roleSwitcher').classList.remove('open');
  }
  window.PlatformExt = { setRole };

  function bindRoleSwitcher() {
    const sw = $('roleSwitcher'); if (!sw) return;
    $('roleChip').addEventListener('click', (e) => { e.stopPropagation(); sw.classList.toggle('open'); });
    document.addEventListener('click', () => sw.classList.remove('open'));
    $('roleMenu').addEventListener('click', (e) => e.stopPropagation());
    document.querySelectorAll('#roleMenu .role-item').forEach((el) => {
      el.addEventListener('click', () => setRole(el.dataset.role));
    });
  }

  // —— 4 浮层（SCADA / 无人机 / 安全帽 / 气象），无风机点位 ——
  function renderOverlays() {
    const box = $('twinOverlays'); if (!box) return;
    if (box.dataset.built) {
      // 保持已有浮层可见状态
      return;
    }
    const b03 = WF.getTurbine('B03');
    if (!b03) return;
    box.dataset.built = '1';
    const trend = (WF.getTrend && WF.getTrend('B03', 'gearboxOilTemp')) || [52, 71];
    const max = Math.max(...trend), min = Math.min(...trend);
    const spark = trend.map((v) => `<i style="height:${6 + (v - min) / (max - min + .1) * 16}px"></i>`).join('');
    const overlays = [
      { x: 6, y: 12, color: 'var(--cyan)', icon: 'activity', title: 'SCADA 时序', body:
        `<div class="ov-big">71.4<span class="u"> ℃</span></div><div class="ov-desc">B03 齿轮箱油温近4h 52→71℃，斜率 +0.8℃/h</div><div class="ov-spark">${spark}</div><div class="ov-src">来源 · SCADA</div>` },
      { x: 68, y: 12, color: 'var(--red)', icon: 'plane', title: '无人机巡检', body:
        `<div class="ov-yolo"><span class="ybox" style="top:32%;left:38%;width:34%;height:30%"></span><span class="ylabel" style="top:32%;left:38%">漏油 94%</span></div><div class="ov-desc">齿轮箱观察窗检出渗油痕迹</div><div class="ov-src">来源 · 无人机 YOLO</div>` },
      { x: 6, y: 58, color: 'var(--amber)', icon: 'mic', title: '安全帽音频', body:
        `<div class="ov-wave">${Array.from({ length: 18 }, (_, i) => `<i style="animation-delay:${i * 0.06}s"></i>`).join('')}</div><div class="ov-desc">现场语音："齿轮箱侧最近噪声偏大"</div><div class="ov-src">来源 · 智能安全帽</div>` },
      { x: 68, y: 58, color: 'var(--blue)', icon: 'cloud', title: '气象预报', body:
        `<div class="ov-big">7<span class="u"> 级阵风</span></div><div class="ov-desc">明晨阵风 7 级，建议消缺窗口 2h</div><div class="ov-src">来源 · 气象服务</div>` },
    ];
    box.innerHTML = overlays.map((o, i) => `
      <div class="twin-overlay show" data-ov="${i}" style="left:${o.x}%;top:${o.y}%;--ov-color:${o.color}">
        <h5><i data-lucide="${o.icon}"></i>${o.title}</h5>${o.body}
      </div>`).join('');
    refreshIcons();
  }
  window.PlatformExt.renderOverlays = renderOverlays;
  window.PlatformExt.decorateHero = renderOverlays;

  function kpiCard(icon, label, num, unit, sub, cls) {
    return `<article class="ext-kpi ${cls || ''}"><div class="k-top"><i data-lucide="${icon}"></i>${label}</div>
      <div class="k-num">${num}${unit ? `<span class="u">${unit}</span>` : ''}</div><div class="k-sub">${sub || ''}</div></article>`;
  }
  function sparkPath(data, w, h) {
    const max = Math.max(...data), min = Math.min(...data);
    const sx = w / Math.max(1, data.length - 1);
    const sy = (v) => h - 4 - (v - min) / (max - min + .01) * (h - 8);
    const pts = data.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`);
    return { line: 'M' + pts.join(' L'), area: `M0,${h} L` + pts.join(' L') + ` L${w},${h} Z` };
  }
  function miniLineSvg(data, gradId) {
    const p = sparkPath(data, 320, 72);
    return `<svg class="mini-line" viewBox="0 0 320 72" preserveAspectRatio="none">
      <defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00D4FF" stop-opacity=".45"/><stop offset="1" stop-color="#00D4FF" stop-opacity="0"/></linearGradient></defs>
      <path class="ml-area" style="fill:url(#${gradId})" d="${p.area}"/><path class="ml-stroke" d="${p.line}"/></svg>`;
  }
  function barHtml(items, unit) {
    const max = Math.max(...items.map((i) => i.value), 1);
    return items.map((i) => `
      <div class="bc-col"><span class="bc-val">${i.value}${unit || ''}</span>
        <div class="bc-bar" style="height:${Math.round(i.value / max * 70)}px"></div>
        <span class="bc-label">${esc(i.name)}</span></div>`).join('');
  }
  function statBadge(s) {
    const label = (WF.statusLabels && WF.statusLabels[s]) || s;
    return `<span class="stat-badge ${s}"><span class="sb-dot"></span>${label}</span>`;
  }

  // —— 大区看板 ≥15 ——
  function renderDqBoard() {
    const dq = WF.dqMetrics();
    $('daqKpi').innerHTML = [
      kpiCard('plug-zap', '大区装机容量', dq.capacityGw, ' GW', `${dq.stationCount} 场站 · ${dq.companyCount} 区域公司`),
      kpiCard('building-2', '在运场站 / 公司', `${dq.stationCount}/${dq.companyCount}`, '', '华南大区'),
      kpiCard('battery-charging', '今日发电量', dq.dayGen, ' 万kWh', '<span class="up">▲ 同比 +6.2%</span>'),
      kpiCard('calendar', '月度发电量', (dq.monthGen / 10000).toFixed(2), ' 亿kWh', '本月累计'),
      kpiCard('pencil', '待填指标', '—', '', dq.placeholderMetric),
      kpiCard('trending-down', '损失电量', dq.lossKwh, ' 万kWh', '<span class="down">含 B03 事件</span>', 'abnormal'),
      kpiCard('bell-ring', '告警 / 重大风险', `${dq.alarmTotal} / ${dq.majorRisk}`, '', '跨区域汇聚'),
      kpiCard('briefcase', '在建并购项目', dq.investProjects, ' 项', '全省投资'),
      kpiCard('shield', '安全运行天数', dq.safeDays, ' 天', '大区累计'),
      kpiCard('graduation-cap', '培训完成率', dq.trainRate, ' %', '本季度'),
      kpiCard('leaf', '碳减排量', (dq.carbonTon / 10000).toFixed(1), ' 万吨', '累计'),
      kpiCard('truck', '跨区域调拨', dq.crossTransfer, ' 次', '本月'),
    ].join('');

    $('dqCompanies').innerHTML = dq.companies.map((c) => `<span>${esc(c)}</span>`).join('');
    $('daqGenChart').innerHTML = miniLineSvg(dq.genTrend30, 'dqGenGrad') + '<div class="src-note">近30天大区发电（万kWh）</div>';
    $('daqAvailChart').innerHTML = miniLineSvg(dq.availTrend30, 'dqAvailGrad') + '<div class="src-note">近30天可利用率（%）</div>';
    $('daqCapBars').innerHTML = barHtml(dq.companyCapacity);
    $('daqRank').innerHTML = `<table class="rv-table"><thead><tr><th>#</th><th>区域公司</th><th>可利用率</th></tr></thead><tbody>${
      dq.companyRank.map((r, i) => `<tr><td><span class="rt-rank">${i + 1}</span></td><td>${esc(r.name)}</td><td class="rt-mono">${r.avail}%</td></tr>`).join('')
    }</tbody></table>`;

    // 8 家区域公司详细表格
    const riskColor = { '低': 'var(--green)', '中': 'var(--amber)', '高': 'var(--red)' };
    // 8 家区域公司详细表格（含利用小时/损失电量/可发电量利用率/长停/限功率/故障缺陷/两个细则）
    const compRows = (dq.companyTable || []).map((c, i) => {
      const twoRulesColor = c.twoRules === '优秀' ? 'var(--green)' : c.twoRules === '达标' ? 'var(--cyan)' : c.twoRules === '合格' ? 'var(--amber)' : 'var(--red)';
      return `<tr>
      <td><span class="rt-rank">${i + 1}</span></td>
      <td style="text-align:left;white-space:nowrap">${esc(c.name)}</td>
      <td class="rt-mono">${c.capacity}</td>
      <td class="rt-mono">${c.stations}</td>
      <td class="rt-mono">${c.dayGen}</td>
      <td class="rt-mono">${c.monthGen.toLocaleString()}</td>
      <td class="rt-mono">${c.avail}%</td>
      <td class="rt-mono">${c.utilHours}</td>
      <td class="rt-mono">${c.loss}</td>
      <td class="rt-mono">${c.genAvail}%</td>
      <td class="rt-mono">${c.longStop}</td>
      <td class="rt-mono">${c.limitPower}</td>
      <td class="rt-mono">${c.faults}/${c.defects}</td>
      <td class="rt-mono">${c.alarms}</td>
      <td><span style="color:${twoRulesColor};font-weight:600;font-size:8px">${esc(c.twoRules)}</span></td>
      <td><span class="stock-tag ${c.risk === '低' ? 'ok' : c.risk === '中' ? 'warn' : 'low'}" style="border:1px solid ${riskColor[c.risk]};color:${riskColor[c.risk]}">${c.risk}</span></td>
    </tr>`;
    }).join('');
    const compTable = `<table class="rv-table dq-comp-table"><thead><tr>
      <th>#</th><th style="text-align:left">区域公司</th><th>装机<br>(MW)</th><th>场站</th><th>日发电<br>(万kWh)</th><th>月发电<br>(万kWh)</th><th>可利用率</th><th>利用<br>小时</th><th>损失<br>电量<br>(万kWh)</th><th>可发电量<br>利用率</th><th>长停<br>次数</th><th>限功率<br>风机</th><th>故障/<br>缺陷</th><th>告警</th><th>两个细则<br>考核</th><th>风险</th>
    </tr></thead><tbody>${compRows}</tbody></table>`;
    // 追加到 dqRisk 之后（dqRisk 容器存在，先放风险表，再追加公司表）
    $('daqRisk').innerHTML = `<table class="rv-table"><thead><tr><th>#</th><th>机组</th><th>区域</th><th>机型</th><th>风险指数</th><th>状态</th></tr></thead><tbody>${
      WF.top10Risk().map((r, i) => `<tr><td><span class="rt-rank">${i + 1}</span></td><td>${esc(r.id)}</td><td>${esc(r.region)}</td><td>${esc(r.model)}</td>
        <td><div style="display:flex;align-items:center;gap:6px"><div class="risk-bar"><i style="width:${r.risk}%"></i></div><b class="rt-mono">${r.risk}</b></div></td>
        <td>${statBadge(r.status)}</td></tr>`).join('')
    }</tbody></table>
    <h4 style="margin-top:12px"><i data-lucide="building-2"></i>华南大区 · 8 家区域公司运营对标<span class="h4-src">装机/发电/利用小时/损失电量/可发电量利用率/长停/限功率/故障缺陷/两个细则</span></h4>
    <div class="scrolly" style="max-height:280px;overflow:auto">${compTable}</div>`;
    refreshIcons();
  }

  // —— 区域协同 ≥15 ——
  function renderRegionOps() {
    const rm = WF.regionMetrics();
    $('regKpi').innerHTML = [
      kpiCard('plug', '装机容量', rm.capacityMw, ' MW', `${rm.stationOnline}/${rm.stationTotal} 场站在运`),
      kpiCard('building-2', '在运场站', rm.stationOnline, ` /${rm.stationTotal}`, rm.stations.join(' · ')),
      kpiCard('battery-charging', '今日发电量', rm.dayGen, ' 万kWh', '<span class="up">▲</span>'),
      kpiCard('calendar', '月度发电量', rm.monthGen, ' 万kWh', '区域累计'),
      kpiCard('shield-check', '累计可利用率', rm.availability, ' %', '优于基线'),
      kpiCard('trending-down', '损失电量', rm.lossKwh, ' 万kWh', '<span class="down">待消缺</span>', 'abnormal'),
      kpiCard('bell-ring', '告警待/已', `${rm.alarmPending}/${rm.alarmDone}`, '', '本周'),
      kpiCard('clipboard-list', '工单待/完/超时', `${rm.orderPending}/${rm.orderDone}/${rm.orderOverdue}`, '', '本月'),
      kpiCard('wrench', '检修在场/计划/完成', `${rm.repairOnsite}/${rm.repairPlan}/${rm.repairDone}`, '', '未来7天'),
      kpiCard('users', '人员在场/请假', `${rm.crewOnsite}/${rm.crewLeave}`, '', '今日排班'),
      kpiCard('shield', '安全天数', rm.safeDays, ' 天', '区域累计'),
      kpiCard('graduation-cap', '培训完成率', rm.trainRate, ' %', '本季度'),
      kpiCard('truck', '跨场站调拨', rm.transferCount, ' 次', '本月'),
      kpiCard('package', '备件预警', rm.spare.filter((s) => s.qty <= s.threshold).length, ' 项', '临界/不足'),
      kpiCard('list', '场站列表', rm.stations.length, ' 个', rm.stations.join('/')),
    ].join('');

    $('regLossChart').innerHTML = miniLineSvg(rm.lossTrend30, 'regLossGrad');
    $('regAvailChart').innerHTML = miniLineSvg(rm.availTrend30, 'regAvailGrad');
    $('regGenBars').innerHTML = barHtml(rm.stationGen);
    $('regSpareBars').innerHTML = barHtml(rm.stationSpare);

    $('regExtra').innerHTML = `<table class="rv-table"><tbody>
      <tr><td>告警</td><td class="rt-mono">待处理 ${rm.alarmPending} · 已处理 ${rm.alarmDone}</td></tr>
      <tr><td>工单</td><td class="rt-mono">待 ${rm.orderPending} · 完 ${rm.orderDone} · 超时 ${rm.orderOverdue}</td></tr>
      <tr><td>检修</td><td class="rt-mono">在场 ${rm.repairOnsite} · 计划 ${rm.repairPlan} · 完成 ${rm.repairDone}</td></tr>
      <tr><td>备件关键件</td><td class="rt-mono">${rm.spare.map((s) => `${s.name} ${s.qty}/${s.threshold}`).join(' · ')}</td></tr>
    </tbody></table>`;

    $('regCrew').innerHTML = WF.crewRoster().map((c) => `<div class="crew-item"><span class="ci-av">${esc(c.name[0])}</span><div class="ci-body"><b>${esc(c.name)} · ${esc(c.role)}</b><span>机组 ${esc(c.turbine)}</span></div><span class="ci-shift">${esc(c.shift)}</span></div>`).join('');
    $('regStock').innerHTML = `<table class="rv-table"><thead><tr><th>备件</th><th>库位</th><th>库存</th><th>状态</th></tr></thead><tbody>${
      WF.spareStock().map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.station)}</td><td class="rt-mono">${s.qty}</td><td><span class="stock-tag ${s.status}">${s.status === 'ok' ? '充足' : s.status === 'warn' ? '临界' : '不足'}</span></td></tr>`).join('')
    }</tbody></table>`;
    refreshIcons();
  }

  // —— 测点详情：28 项 + 24h 小折线 ——
  function sparkInline(data) {
    const w = 96, h = 22;
    const max = Math.max(...data), min = Math.min(...data);
    const sx = w / Math.max(1, data.length - 1);
    const sy = (v) => h - 2 - (v - min) / (max - min + .01) * (h - 4);
    const d = data.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
    return `<svg class="od-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="#00D4FF" stroke-width="1.2" points="${d}"/></svg>`;
  }
  function renderOpsDetail() {
    const sel = $('opsDetailSelector');
    sel.innerHTML = WF.turbines.map((t) => `<option value="${t.id}">${t.id} · ${esc(t.model)}</option>`).join('');
    if (!State.opsDetailId) State.opsDetailId = State.monoTurbineId || 'B03';
    if (!WF.getTurbine(State.opsDetailId)) State.opsDetailId = WF.turbines[0].id;
    sel.value = State.opsDetailId;
    const t = WF.getTurbine(State.opsDetailId);
    $('opsDetailContext').textContent = `${t.id}号 · ${t.model} · ${WF.statusLabels[t.status]} · 28 项近24h时序`;
    const rows = WF.getTelemetryFlat(t.id);
    $('opsDetailRows').innerHTML = rows.map((r) => {
      const series = WF.getTrend24h(t.id, r.key);
      const unit = r.isBool ? '' : (r.unit ? ' ' + r.unit : '');
      return `<tr>
        <td>${esc(r.group)}</td>
        <td>${esc(r.label)}</td>
        <td class="od-val">${esc(r.value)}${unit}</td>
        <td>${sparkInline(series)}</td>
        <td class="od-src">${esc(r.source)}</td>
      </tr>`;
    }).join('');
  }

  function renderEmptyTwin() { /* HTML 静态占位，无需渲染 */ }

  window.extRenderers['dq-board'] = renderDqBoard;
  window.extRenderers['region-daq'] = renderDqBoard;
  window.extRenderers['region-ops'] = renderRegionOps;
  window.extRenderers['ops-detail'] = renderOpsDetail;
  window.extRenderers['region-twin'] = renderEmptyTwin;
  window.extRenderers['dq-twin'] = renderEmptyTwin;

  window.PlatformExt.init = function () {
    bindRoleSwitcher();
    applyRoleColor(State.role);
    renderRoleChip();
    applyNavFilter();
    $('opsDetailSelector') && $('opsDetailSelector').addEventListener('change', (e) => { State.opsDetailId = e.target.value; renderOpsDetail(); });
    if (window.Assistant && window.Assistant.onRole) window.Assistant.onRole(State.role);
  };
})();
