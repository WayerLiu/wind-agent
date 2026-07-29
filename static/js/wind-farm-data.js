/* V3 风电场多模态智慧运营 - 数据层（PRD v2：28 项测点）。
   所有展示数字从本数据推导；实时值由定时器小幅波动模拟。 */

const STATUS_LABELS = { normal: '正常运行', pending: '待巡检', abnormal: '异常告警', stopped: '停机维护' };
const STATUS_COLORS = { normal: '#00E676', pending: '#FFA502', abnormal: '#FF4757', stopped: '#8492A6' };

function makeTurbine(index, opt) {
  const id = `B${String(index + 1).padStart(2, '0')}`;
  const status = opt.status || 'normal';
  const spinning = status === 'normal' || status === 'pending';
  const isB03 = id === 'B03';
  const basePower = isB03
    ? 1450 + Math.random() * 400
    : spinning ? 1400 + Math.random() * 700 : status === 'abnormal' ? 600 + Math.random() * 300 : 0;
  const wind = spinning ? 6.5 + Math.random() * 4 : 3 + Math.random() * 2;
  const windDir = Math.round(150 + Math.random() * 80);
  const rotorRpm = spinning ? +(9 + Math.random() * 4).toFixed(1) : 0;
  const power = Math.round(basePower);
  const gearboxOil = isB03 ? 71.4 : +(52 + Math.random() * 8 + (status === 'abnormal' ? 12 : 0)).toFixed(1);
  const highWindStop = 0;
  const isGenerating = spinning && status !== 'stopped' ? 1 : 0;
  const isStandby = status === 'pending' ? 1 : 0;
  const isFaultStop = status === 'abnormal' || status === 'stopped' ? 1 : 0;
  return {
    id,
    name: `${id}号风机`,
    model: opt.model,
    status,
    region: opt.region || '北部湾区域',
    anomalies: opt.anomalies || 0,
    x: opt.x, y: opt.y,
    commissionDate: opt.commissionDate || '2021-06-18',
    runningHours: 24800 + index * 640,
    totalGeneration: (3200 + index * 210).toFixed(0),
    lastInspection: opt.lastInspection || '2026-07-18',
    telemetry: {
      power,
      windSpeed: +wind.toFixed(1),
      rotorRpm,
      pitch: spinning ? +(1 + Math.random() * 4).toFixed(1) : 88,
      nacelleTemp: +(28 + Math.random() * 8 + (status === 'abnormal' ? 6 : 0)).toFixed(1),
      gearboxOilTemp: gearboxOil,
      generatorTemp: +(60 + Math.random() * 10 + (status === 'abnormal' ? 10 : 0)).toFixed(1),
      yaw: windDir,
      voltage: +(690 + Math.random() * 8).toFixed(0),
      current: Math.round(power / 1.2),
      vibration: +(1.2 + Math.random() * 0.8 + (status === 'abnormal' ? 2.4 : 0)).toFixed(2),
      // 气象
      windDir,
      ambientTemp: +(-2 + Math.random() * 8).toFixed(1),
      // 机械
      genRpm: spinning ? Math.round(1500 + rotorRpm * 20) : 0,
      pitchAngle: spinning ? +(1 + Math.random() * 4).toFixed(1) : 88,
      yawAngle: windDir,
      // 电气
      activePower: power,
      activePowerAlias: power,
      reactivePower: -(80 + Math.round(Math.random() * 60)),
      gridFreq: +(49.95 + Math.random() * 0.1).toFixed(2),
      powerFactor: +(0.92 + Math.random() * 0.06).toFixed(3),
      lineCurrent: Math.round(power / 1.2),
      gridVoltage: +(690 + Math.random() * 8).toFixed(0),
      // 设定回读
      activePowerSetpoint: Math.round(power * 0.99),
      reactivePowerSetpoint: -120,
      // 遥控遥调
      activePowerDispatch: Math.round(power * 0.99),
      reactivePowerDispatch: -120,
      remoteStopCmd: status === 'stopped' ? 1 : 0,
      remoteStartCmd: 0,
      // 状态
      highWindStop,
      remoteStartFb: spinning ? 1 : 0,
      remoteStopFb: status === 'stopped' ? 1 : 0,
      isGenerating,
      isStandby,
      isFaultStop,
      // 电量
      gridFeedKwh: Math.round(8200 + index * 310 + Math.random() * 200),
    },
    health: opt.health || { gearbox: 92, generator: 95, blade: 90, mainBearing: 94 },
    faults: opt.faults || [],
    gearboxOilTempTrend: opt.gearboxOilTempTrend || null,
  };
}

function buildDefaultTurbines() {
  const models = ['明阳 MY2.0-121', '金风 GW150-2.5MW', '远景 EN-156/3.0'];
  const list = [];
  for (let i = 0; i < 24; i++) {
    const col = i % 6;
    const row = Math.floor(i / 6);
    const x = 18 + col * 13 + (Math.random() * 2);
    const y = 22 + row * 18 + (Math.random() * 2);
    const model = models[i % 3];
    if (i === 1) {
      list.push(makeTurbine(i, { model, x, y, status: 'pending', lastInspection: '2026-07-05' }));
    } else if (i === 2) {
      list.push(makeTurbine(i, {
        model: '明阳 MY2.0-121', x: 52, y: 26, status: 'abnormal', anomalies: 2,
        health: { gearbox: 58, generator: 86, blade: 84, mainBearing: 80 },
        gearboxOilTempTrend: [52.3, 54.1, 55.8, 58.2, 60.6, 63.4, 66.1, 68.7, 70.2, 71.4],
        faults: [
          { time: '2026-07-27 14:08', code: 'GB-OT-021', desc: '齿轮箱油温高（71℃↑0.8/h）伴随振动上升', level: '严重', state: '处理中' },
          { time: '2026-06-30 10:15', code: 'GB-OL-008', desc: '齿轮箱观察窗轻微渗油', level: '一般', state: '已闭环' },
        ],
      }));
    } else if (i === 5) {
      list.push(makeTurbine(i, {
        model, x, y, status: 'abnormal', anomalies: 1,
        health: { gearbox: 71, generator: 88, blade: 85, mainBearing: 82 },
        faults: [{ time: '2026-05-12 14:30', code: 'GB-OL-008', desc: '齿轮箱观察窗渗油', level: '一般', state: '处理中' }],
      }));
    } else if (i === 7) {
      list.push(makeTurbine(i, { model: '金风 GW150-2.5MW', x, y }));
    } else if (i === 8) {
      list.push(makeTurbine(i, {
        model: '金风 GW150-2.5MW', x, y, status: 'abnormal', anomalies: 1,
        health: { gearbox: 90, generator: 82, blade: 68, mainBearing: 91 },
        faults: [{ time: '2026-07-25 15:10', code: 'BL-CR-014', desc: '3号叶片前缘疑似裂纹', level: '严重', state: '待复核' }],
      }));
    } else if (i === 9) {
      list.push(makeTurbine(i, {
        model: '金风 GW150-2.5MW', x, y, status: 'stopped',
        health: { gearbox: 88, generator: 90, blade: 87, mainBearing: 72 },
        faults: [{ time: '2026-07-24 08:40', code: 'MB-MT-003', desc: '主轴承定检，计划性停机维护', level: '一般', state: '维护中' }],
      }));
    } else if (i === 10) {
      list.push(makeTurbine(i, {
        model, x, y, status: 'abnormal', anomalies: 1,
        health: { gearbox: 88, generator: 90, blade: 86, mainBearing: 84 },
        faults: [{ time: '2026-07-20 09:30', code: 'TW-BT-006', desc: '塔筒法兰螺栓力矩偏低', level: '一般', state: '处理中' }],
      }));
    } else {
      list.push(makeTurbine(i, { model, x, y }));
    }
  }
  return list;
}

const DEFAULT_FARM = {
  id: 'farm-beibuwan',
  name: '华润北部湾海上风电场',
  short: '北部湾',
  capacity: 48,
  location: '广西·北部湾',
  turbines: buildDefaultTurbines(),
  schedules: [
    { date: '2026-07-27', turbineId: 'B04', type: '月度', inspector: '张工', status: 'pending' },
    { date: '2026-07-28', turbineId: 'B02', type: '专项', inspector: '张工', status: 'pending' },
    { date: '2026-07-29', turbineId: 'B08', type: '季度', inspector: '李工', status: 'pending' },
    { date: '2026-07-25', turbineId: 'B09', type: '故障', inspector: '李工', status: 'abnormal' },
    { date: '2026-07-24', turbineId: 'B10', type: '维护', inspector: '王工', status: 'completed' },
    { date: '2026-07-22', turbineId: 'B03', type: '月度', inspector: '王工', status: 'completed' },
    { date: '2026-07-31', turbineId: 'B07', type: '月度', inspector: '张工', status: 'pending' },
    { date: '2026-08-03', turbineId: 'B01', type: '半年度', inspector: '张工', status: 'pending' },
  ],
  activities: [
    { time: '14:08', turbineId: 'B03', type: '故障', text: '齿轮箱油温高告警（71℃↑0.8/h），AI 研判故障概率 82%，建议当日消缺', tone: 'danger', handler: '系统' },
    { time: '10:42', turbineId: 'B01', type: '巡检', text: '月度巡检完成，109 项检查全部通过', tone: 'success', handler: '王工' },
    { time: '09:18', turbineId: 'B06', type: '故障', text: '齿轮箱观察窗渗油，AI 研判为密封老化', tone: 'danger', handler: '李工' },
    { time: '昨天 15:10', turbineId: 'B09', type: '故障', text: '安全帽回传叶片照片，AI 识别疑似前缘裂纹', tone: 'danger', handler: '李工' },
    { time: '昨天 11:22', turbineId: 'B10', type: '维护', text: '主轴承定检停机，预计 48 小时恢复', tone: 'warning', handler: '王工' },
    { time: '07-24 09:12', turbineId: 'B02', type: '巡检', text: '月度巡检任务临期提醒已发送', tone: 'warning', handler: '系统' },
  ],
  generation: { current: 2860, day: 78.4, year: 18620, yearOnYear: 8.5 },
  monthly: { planned: 24, completed: 14, faultResolved: 82, availability: 91.7 },
  weather: { windSpeed: 7.8, windDir: 135, temp: 29, humidity: 68 },
};

const WindFarmData = {
  user: '张工',
  month: '2026-07',
  today: '2026-07-27',
  updatedAt: '10:42',
  statusLabels: STATUS_LABELS,
  statusColors: STATUS_COLORS,
  farms: [DEFAULT_FARM],
  activeFarmId: DEFAULT_FARM.id,
};

Object.defineProperty(WindFarmData, 'farm', { get() { return WindFarmData.farms.find((f) => f.id === WindFarmData.activeFarmId) || WindFarmData.farms[0]; } });
Object.defineProperty(WindFarmData, 'name', { get() { return WindFarmData.farm.name; } });
Object.defineProperty(WindFarmData, 'turbines', { get() { return WindFarmData.farm.turbines; } });
Object.defineProperty(WindFarmData, 'schedules', { get() { return WindFarmData.farm.schedules; } });
Object.defineProperty(WindFarmData, 'activities', { get() { return WindFarmData.farm.activities; } });
Object.defineProperty(WindFarmData, 'generation', { get() { return WindFarmData.farm.generation; } });
Object.defineProperty(WindFarmData, 'monthly', { get() { return WindFarmData.farm.monthly; } });
Object.defineProperty(WindFarmData, 'weather', { get() { return WindFarmData.farm.weather; } });

WindFarmData.getTurbine = (id) => WindFarmData.turbines.find((t) => t.id === id);

WindFarmData.metrics = () => {
  const turbines = WindFarmData.turbines;
  const total = turbines.length;
  const operational = turbines.filter((t) => t.status !== 'stopped').length;
  const running = turbines.filter((t) => t.status === 'normal').length;
  const pending = turbines.filter((t) => t.status === 'pending').length;
  const abnormal = turbines.filter((t) => t.status === 'abnormal').length;
  const stopped = turbines.filter((t) => t.status === 'stopped').length;
  const anomalies = turbines.reduce((sum, t) => sum + (t.anomalies || 0), 0);
  const totalPower = turbines.reduce((sum, t) => sum + t.telemetry.power, 0);
  return {
    total, operational, running, pending, abnormal, stopped, anomalies,
    availability: (operational / total * 100).toFixed(1),
    totalPower,
    capacity: WindFarmData.farm.capacity,
  };
};

WindFarmData.alarms = () => {
  const list = [];
  WindFarmData.turbines.filter((t) => t.status === 'abnormal').forEach((t) => {
    (t.faults || []).filter((f) => f.state !== '已闭环').forEach((f) => {
      list.push({ time: f.time.slice(5), turbineId: t.id, text: f.desc, level: f.level === '严重' ? 'high' : 'mid' });
    });
  });
  const stopped = WindFarmData.turbines.find((t) => t.status === 'stopped');
  if (stopped) list.push({ time: '07-24 08:40', turbineId: stopped.id, text: '计划性停机维护中', level: 'low' });
  return list.slice(0, 6);
};

WindFarmData.powerCurve = () => Array.from({ length: 24 }, (_, h) => {
  const base = 18 + 12 * Math.sin((h - 6) / 24 * Math.PI * 2);
  return Math.max(4, +(base + Math.random() * 3).toFixed(1));
});

WindFarmData.trend = (days, base, amp) => Array.from({ length: days }, (_, i) => +(base + amp * Math.sin(i / 2) + (Math.random() - 0.5) * amp * 0.6).toFixed(1));

WindFarmData.tick = () => {
  WindFarmData.turbines.forEach((t) => {
    if (t.status === 'stopped') return;
    const dr = (v, d, min, max) => Math.min(max, Math.max(min, +(v + (Math.random() - 0.5) * d).toFixed(1)));
    const tm = t.telemetry;
    tm.windSpeed = dr(tm.windSpeed, 0.6, 3, 14);
    if (t.id === 'B03') {
      tm.power = Math.round(Math.min(1850, Math.max(1450, tm.power + (Math.random() - 0.5) * 80)));
      tm.gearboxOilTemp = dr(tm.gearboxOilTemp, 0.3, 68, 74);
    } else {
      tm.power = Math.round(Math.min(2500, Math.max(0, tm.power + (Math.random() - 0.5) * 120)));
      tm.gearboxOilTemp = dr(tm.gearboxOilTemp, 0.5, 45, 82);
    }
    tm.rotorRpm = t.status === 'normal' ? dr(tm.rotorRpm, 0.4, 6, 15) : tm.rotorRpm;
    tm.generatorTemp = dr(tm.generatorTemp, 0.5, 50, 92);
    tm.nacelleTemp = dr(tm.nacelleTemp, 0.4, 22, 48);
    tm.current = Math.round(tm.power / 1.2);
    tm.activePower = tm.power;
    tm.activePowerAlias = tm.power;
    tm.genRpm = t.status !== 'stopped' ? Math.round(1500 + tm.rotorRpm * 20) : 0;
    tm.pitchAngle = tm.pitch;
    tm.yawAngle = tm.yaw;
    tm.ambientTemp = dr(tm.ambientTemp, 0.3, -6, 12);
    tm.reactivePower = dr(tm.reactivePower, 6, -200, -40);
    tm.lineCurrent = tm.current;
    tm.gridVoltage = tm.voltage;
    tm.gridFreq = +(49.95 + Math.random() * 0.1).toFixed(2);
    tm.powerFactor = +(0.92 + Math.random() * 0.06).toFixed(3);
    tm.activePowerSetpoint = Math.round(tm.power * 0.99);
    tm.activePowerDispatch = Math.round(tm.power * 0.99);
    tm.gridFeedKwh = Math.round(tm.gridFeedKwh + Math.random() * 2);
    tm.isGenerating = t.status === 'normal' || t.status === 'pending' ? 1 : 0;
    tm.isStandby = t.status === 'pending' ? 1 : 0;
    tm.isFaultStop = t.status === 'abnormal' || t.status === 'stopped' ? 1 : 0;
  });
};

WindFarmData.cases = [
  {
    title: '齿轮箱油温偏高处理', tag: '齿轮箱', level: '严重',
    phenomenon: '齿轮箱油温持续高于 75℃，伴随振动值上升。',
    cause: '润滑油劣化、冷却系统效率下降或轴承磨损。',
    steps: ['降功率运行观察油温变化', '检查冷却风扇/水泵与散热器', '取样检测油品并按需换油', '振动频谱分析定位轴承状态'],
    prevent: '按周期取样检测油品，定期清洁散热器，监控振动趋势。',
  },
  {
    title: '叶片前缘裂纹处置', tag: '叶片', level: '严重',
    phenomenon: '叶片前缘出现纵向裂纹，长度超过 30mm。',
    cause: '雨蚀、雷击或长期交变载荷导致复合材料疲劳。',
    steps: ['停机并锁定叶轮', '无人机/安全帽近景复核裂纹范围', '评估是否需现场胶补或返修', '记录并纳入重点跟踪'],
    prevent: '加装前缘防护膜，雷雨季后专项排查。',
  },
  {
    title: '塔筒连接螺栓松动', tag: '塔筒', level: '一般',
    phenomenon: '例检发现塔筒法兰连接螺栓力矩不达标。',
    cause: '交变载荷导致预紧力衰减。',
    steps: ['使用力矩扳手复核标记线', '按标准力矩重新紧固', '补涂防松标记并登记'],
    prevent: '投运首年加密力矩复核，建立螺栓力矩台账。',
  },
];

WindFarmData.mlCapabilities = [
  { name: '漏油/渗油', acc: 94, color: '#00D4FF' },
  { name: '螺栓松动/锈蚀', acc: 91, color: '#409EFF' },
  { name: '涂层脱落/锈蚀', acc: 88, color: '#00E676' },
  { name: '裂纹/破损', acc: 86, color: '#FFA502' },
  { name: '异响(音频)', acc: 79, color: '#B37FEB' },
  { name: '温度异常(红外)', acc: 92, color: '#FF7875' },
];

WindFarmData.quickQuestions = [
  '齿轮箱油温正常范围是多少？',
  'B06 风机近期有什么故障？',
  '螺栓力矩标准是什么？',
  '漏油一般怎么处理？',
];

WindFarmData.persist = () => {
  try { localStorage.setItem('cr-wind-farm-v3b', JSON.stringify({ farms: WindFarmData.farms, activeFarmId: WindFarmData.activeFarmId })); } catch (e) { /* ignore */ }
};
WindFarmData.sync = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('cr-wind-farm-v3b') || 'null');
    if (saved && Array.isArray(saved.farms) && saved.farms.length) {
      WindFarmData.farms = saved.farms;
      WindFarmData.activeFarmId = saved.activeFarmId || saved.farms[0].id;
    }
  } catch (e) { localStorage.removeItem('cr-wind-farm-v3b'); }
};

WindFarmData.importFarm = (cfg) => {
  const count = Math.max(1, Math.min(30, cfg.count || 10));
  const turbines = Array.from({ length: count }, (_, i) => makeTurbine(i, {
    model: cfg.model || '明阳 MY2.0-121',
    x: 16 + (i % 5) * 17 + Math.random() * 4,
    y: 24 + Math.floor(i / 5) * 20 + Math.random() * 4,
  }));
  const farm = {
    id: `farm-${Date.now().toString(36)}`,
    name: cfg.name, short: cfg.name.slice(0, 4), capacity: cfg.capacity || count * 2,
    location: cfg.location || '—',
    turbines,
    schedules: [], activities: [],
    generation: { current: count * 120, day: count * 3, year: count * 800, yearOnYear: 5 },
    monthly: { planned: count, completed: 0, faultResolved: 100, availability: 100 },
    weather: { windSpeed: 7, windDir: 120, temp: 26, humidity: 65 },
  };
  WindFarmData.farms.push(farm);
  WindFarmData.activeFarmId = farm.id;
  WindFarmData.persist();
  return farm;
};

WindFarmData.sync();

// 挂载到 window，供 data-ext.js / platform-ext.js 通过 window.WindFarmData 引用
// （const 全局变量不会自动挂到 window，需显式赋值）
window.WindFarmData = WindFarmData;
window.STATUS_LABELS = STATUS_LABELS;
window.STATUS_COLORS = STATUS_COLORS;
