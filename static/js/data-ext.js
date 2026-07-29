/* data-ext.js — PRD v2：28 项测点（6 类）+ 区域/大区聚合 + 近 24h 时序。 */
(function () {
  const WF = window.WindFarmData;
  if (!WF) return;

  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const dirText = (deg) => DIRS[Math.round((deg % 360) / 22.5) % 16];

  const BOOL_KEYS = new Set([
    'remoteStopCmd', 'remoteStartCmd', 'remoteStartFb', 'remoteStopFb',
    'highWindStop', 'isGenerating', 'isStandby', 'isFaultStop',
  ]);

  function fmtBool(v, key) {
    if (key === 'remoteStopFb') return v ? '已停/在停' : '未停';
    if (key === 'highWindStop') return v ? '是' : '否';
    return v ? '是' : '否';
  }

  WF.getTelemetryPoint = (turbineId, key) => {
    const t = WF.getTurbine(turbineId);
    if (!t) return undefined;
    return t.telemetry[key];
  };
  WF.getTelemetry = WF.getTelemetryPoint;

  // 28 项按 6 类分组（气象/机械/电气/设定回读/遥控遥调/状态+电量）
  WF.getTelemetryGroup = (turbineId) => {
    const t = WF.getTurbine(turbineId);
    if (!t) return [];
    const tm = t.telemetry;
    const row = (label, key, unit, source, extra) => {
      const raw = tm[key];
      const isBool = BOOL_KEYS.has(key);
      return {
        key, label, unit: unit || '', source: source || 'SCADA',
        value: isBool ? fmtBool(raw, key) : raw,
        raw,
        extra: extra || '',
        isBool,
      };
    };
    return [
      { group: '气象', icon: 'cloud', rows: [
        row('风速', 'windSpeed', 'm/s', 'SCADA'),
        row('风向', 'windDir', '°', 'SCADA', dirText(tm.windDir)),
        row('机外气温', 'ambientTemp', '℃', '气象'),
      ] },
      { group: '机械', icon: 'settings', rows: [
        row('叶轮转速', 'rotorRpm', 'rpm', 'SCADA'),
        row('发电机转速', 'genRpm', 'rpm', 'SCADA'),
        row('桨距角', 'pitchAngle', '°', 'SCADA'),
        row('机舱方位/偏航角', 'yawAngle', '°', 'SCADA', dirText(tm.yawAngle)),
        row('齿轮箱振动', 'vibration', 'mm/s', 'SCADA'),
      ] },
      { group: '电气', icon: 'zap', rows: [
        row('有功功率', 'activePower', 'kW', 'SCADA'),
        row('有功功率别名', 'activePowerAlias', 'kW', 'SCADA'),
        row('无功功率', 'reactivePower', 'kVar', 'SCADA'),
        row('并网频率', 'gridFreq', 'Hz', 'SCADA'),
        row('功率因数', 'powerFactor', '', 'SCADA'),
        row('线电流', 'lineCurrent', 'A', 'SCADA'),
        row('电网电压', 'gridVoltage', 'V', 'SCADA'),
      ] },
      { group: '设定回读', icon: 'sliders', rows: [
        row('有功设定回读', 'activePowerSetpoint', 'kW', 'SCADA'),
        row('无功设定回读', 'reactivePowerSetpoint', 'kVar', 'SCADA'),
      ] },
      { group: '遥控遥调', icon: 'radio', rows: [
        row('有功设定下发(YT)', 'activePowerDispatch', 'kW', '调度指令'),
        row('无功设定下发', 'reactivePowerDispatch', 'kVar', '调度指令'),
        row('远程停机命令', 'remoteStopCmd', '', '调度指令'),
        row('远程启动命令', 'remoteStartCmd', '', '调度指令'),
      ] },
      { group: '状态 / 电量', icon: 'activity', rows: [
        row('大风停机(金风 IoList)', 'highWindStop', '', 'SCADA'),
        row('远程启动状态反馈', 'remoteStartFb', '', 'SCADA'),
        row('远程停机状态', 'remoteStopFb', '', 'SCADA'),
        row('发电中', 'isGenerating', '', 'SCADA'),
        row('待机/静止', 'isStandby', '', 'SCADA'),
        row('停机/故障停机', 'isFaultStop', '', 'SCADA'),
        row('上网电量', 'gridFeedKwh', 'kWh', 'SCADA'),
      ] },
    ];
  };

  // 扁平 28 项列表
  WF.getTelemetryFlat = (turbineId) => {
    const groups = WF.getTelemetryGroup(turbineId);
    return groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.group })));
  };

  // 近 4h 短趋势（浮层等）
  WF.getTrend = (turbineId, key) => {
    const t = WF.getTurbine(turbineId);
    if (key === 'gearboxOilTemp' && t && t.gearboxOilTempTrend) return t.gearboxOilTempTrend.slice();
    const base = t ? (t.telemetry[key] || 0) : 0;
    if (typeof base !== 'number') return Array.from({ length: 10 }, () => 0);
    return Array.from({ length: 10 }, (_, i) => +(base * (0.9 + 0.1 * Math.sin(i / 2)) + (Math.random() - 0.5) * Math.max(0.5, Math.abs(base) * 0.05)).toFixed(2));
  };

  // 近 24h 时序（24 点，平滑 + 噪声）
  WF.getTrend24h = (turbineId, key) => {
    const t = WF.getTurbine(turbineId);
    if (!t) return Array.from({ length: 24 }, () => 0);
    if (key === 'gearboxOilTemp' && t.id === 'B03' && t.gearboxOilTempTrend) {
      const src = t.gearboxOilTempTrend;
      return Array.from({ length: 24 }, (_, i) => {
        const idx = Math.min(src.length - 1, Math.floor(i / 24 * src.length));
        const v = src[idx] + (Math.random() - 0.5) * 0.4;
        return +v.toFixed(2);
      });
    }
    const raw = t.telemetry[key];
    if (BOOL_KEYS.has(key)) {
      const v = raw ? 1 : 0;
      return Array.from({ length: 24 }, () => v);
    }
    const base = typeof raw === 'number' ? raw : 0;
    return Array.from({ length: 24 }, (_, i) => {
      const wave = Math.sin(i / 24 * Math.PI * 2) * 0.06 + Math.sin(i / 3) * 0.03;
      const noise = (Math.random() - 0.5) * 0.04;
      return +(base * (1 + wave + noise)).toFixed(2);
    });
  };

  WF.turbineMetrics = (turbineId) => {
    const t = WF.getTurbine(turbineId);
    if (!t) return null;
    return { id: t.id, model: t.model, status: t.status, power: t.telemetry.power, health: t.health, region: t.region };
  };

  // —— 场级扩展指标（≥12 种）——
  WF.fieldExtraMetrics = () => {
    const m = WF.metrics();
    const g = WF.generation;
    const mo = WF.monthly;
    return {
      inspectRate: Math.round(mo.completed / mo.planned * 100),
      pendingOrders: m.anomalies,
      monthGen: g.current,
      availability: +m.availability,
      avgResponseMin: 38,
      attendance: 96.2,
      spareWarn: 2,
      safeDays: 186,
      trainRate: 91,
      inspectCover: 87.5,
      hazardFix: 94.0,
      lossKwh: 8.6,
      faultTypes: [
        { name: '齿轮箱', count: 4 },
        { name: '叶片', count: 2 },
        { name: '主轴承', count: 1 },
        { name: '电气', count: 3 },
        { name: '塔筒', count: 1 },
      ],
      lossTrend30: Array.from({ length: 30 }, (_, i) => +(4 + 2.2 * Math.sin(i / 4) + (i > 25 ? (i - 25) * 1.2 : 0) + Math.random()).toFixed(1)),
    };
  };

  // —— 区域聚合（≥15 种）—— 以华润电力深圳公司为例
  WF.regionMetrics = (regionKey) => {
    const m = WF.metrics();
    return {
      key: regionKey || 'shenzhen',
      capacityMw: 196,
      stationOnline: 3,
      stationTotal: 3,
      stations: ['深圳大鹏湾', '深圳前海湾', '深圳盐田'],
      dayGen: 142.8,
      monthGen: 3260,
      availability: 97.2,
      lossKwh: 12.4,
      alarmPending: m.abnormal + 1,
      alarmDone: 8,
      orderPending: 4,
      orderDone: 22,
      orderOverdue: 0,
      repairOnsite: 2,
      repairPlan: 4,
      repairDone: 7,
      spare: [
        { name: '齿轮箱油泵', qty: 4, threshold: 2 },
        { name: '变桨轴承', qty: 3, threshold: 2 },
        { name: '叶片前缘膜', qty: 6, threshold: 4 },
        { name: '主轴承', qty: 2, threshold: 2 },
      ],
      crewOnsite: 14,
      crewLeave: 1,
      safeDays: 218,
      trainRate: 92.5,
      transferCount: 5,
      lossTrend30: Array.from({ length: 30 }, (_, i) => +(6 + 2.5 * Math.sin(i / 5) + (i > 26 ? (i - 26) * 1.5 : 0) + Math.random()).toFixed(1)),
      availTrend30: Array.from({ length: 30 }, (_, i) => +(96.8 + Math.sin(i / 4) * 1.0 + (Math.random() - 0.5) * 0.3).toFixed(2)),
      stationGen: [
        { name: '大鹏湾', value: 68.2 },
        { name: '前海湾', value: 48.6 },
        { name: '盐田', value: 26.0 },
      ],
      stationSpare: [
        { name: '大鹏湾', value: 12 },
        { name: '前海湾', value: 8 },
        { name: '盐田', value: 6 },
      ],
    };
  };

  // —— 大区聚合（≥15 种）——
  WF.dqMetrics = () => ({
    capacityGw: 1.28,
    stationCount: 42,
    companyCount: 8,
    companies: [
      '华润电力深圳公司', '华润电力广西公司', '华润电力广东新能源公司',
      '华润电力郴州公司', '华润电力云南公司', '华润电力广州公司',
      '华润电力贵州公司', '华润电力云浮公司',
    ],
    dayGen: 3420,
    monthGen: 98600,
    placeholderMetric: '含 B03 齿轮箱事件',
    lossKwh: 126.4,
    alarmTotal: 38,
    majorRisk: 4,
    companyRank: [
      { name: '广东新能源', avail: 97.8 },
      { name: '深圳公司', avail: 97.2 },
      { name: '广西公司', avail: 96.8 },
      { name: '广州公司', avail: 96.1 },
      { name: '郴州公司', avail: 95.4 },
      { name: '云浮公司', avail: 94.9 },
      { name: '云南公司', avail: 94.2 },
      { name: '贵州公司', avail: 93.6 },
    ],
    investProjects: 11,
    safeDays: 312,
    trainRate: 90.4,
    carbonTon: 186420,
    crossTransfer: 15,
    genTrend30: Array.from({ length: 30 }, (_, i) => +(2800 + 400 * Math.sin(i / 5) + Math.random() * 80).toFixed(0)),
    availTrend30: Array.from({ length: 30 }, (_, i) => +(96 + Math.sin(i / 4) * 0.8 + (Math.random() - 0.5) * 0.3).toFixed(2)),
    companyCapacity: [
      { name: '广东新能源', value: 280 },
      { name: '广西', value: 220 },
      { name: '深圳', value: 180 },
      { name: '广州', value: 160 },
      { name: '郴州', value: 120 },
      { name: '云南', value: 110 },
      { name: '贵州', value: 100 },
      { name: '云浮', value: 90 },
    ],
    // 8 家区域公司详细表格数据
    companyTable: [
      { name: '华润电力深圳公司',     short: '深圳',     capacity: 180, stations: 6, dayGen: 486, monthGen: 13920, avail: 97.2, alarms: 4, loss: 16.8, utilHours: 178, genAvail: 95.8, longStop: 1, limitPower: 2, faults: 3, defects: 8,  twoRules: '优秀', risk: '中' },
      { name: '华润电力广西公司',     short: '广西',     capacity: 220, stations: 7, dayGen: 592, monthGen: 16980, avail: 96.8, alarms: 5, loss: 21.4, utilHours: 175, genAvail: 95.2, longStop: 1, limitPower: 3, faults: 4, defects: 10, twoRules: '达标', risk: '中' },
      { name: '华润电力广东新能源公司', short: '广东新能源', capacity: 280, stations: 8, dayGen: 758, monthGen: 21760, avail: 97.8, alarms: 3, loss: 14.2, utilHours: 182, genAvail: 96.5, longStop: 0, limitPower: 1, faults: 2, defects: 6,  twoRules: '优秀', risk: '低' },
      { name: '华润电力郴州公司',     short: '郴州',     capacity: 120, stations: 5, dayGen: 324, monthGen:  9280, avail: 95.4, alarms: 6, loss: 22.6, utilHours: 166, genAvail: 92.8, longStop: 2, limitPower: 4, faults: 6, defects: 14, twoRules: '合格', risk: '中' },
      { name: '华润电力云南公司',     short: '云南',     capacity: 110, stations: 4, dayGen: 296, monthGen:  8460, avail: 94.2, alarms: 7, loss: 28.1, utilHours: 157, genAvail: 90.3, longStop: 4, limitPower: 6, faults: 8, defects: 18, twoRules: '合格', risk: '高' },
      { name: '华润电力广州公司',     short: '广州',     capacity: 160, stations: 6, dayGen: 432, monthGen: 12360, avail: 96.1, alarms: 5, loss: 19.3, utilHours: 171, genAvail: 94.1, longStop: 2, limitPower: 3, faults: 5, defects: 12, twoRules: '达标', risk: '中' },
      { name: '华润电力贵州公司',     short: '贵州',     capacity: 100, stations: 3, dayGen: 268, monthGen:  7680, avail: 93.6, alarms: 6, loss: 25.2, utilHours: 153, genAvail: 89.2, longStop: 5, limitPower: 7, faults: 9, defects: 20, twoRules: '待改进', risk: '高' },
      { name: '华润电力云浮公司',     short: '云浮',     capacity:  90, stations: 3, dayGen: 242, monthGen:  6920, avail: 94.9, alarms: 4, loss: 18.8, utilHours: 162, genAvail: 91.6, longStop: 3, limitPower: 4, faults: 5, defects: 11, twoRules: '达标', risk: '中' },
    ],
  });

  // 兼容旧调用名
  WF.regionMetricsDaq = WF.dqMetrics;

  WF.top10Risk = (regionKey) => {
    const regions = ['北部湾', '粤东', '珠江口', '雷州', '阳江', '广西', '云南', '贵州'];
    const rows = WF.turbines.map((t) => ({
      id: t.id,
      region: t.region || regions[0],
      model: t.model,
      risk: 100 - Math.min(t.health.gearbox, t.health.generator, t.health.blade, t.health.mainBearing),
      status: t.status,
    }));
    const extra = [
      { id: 'YD-07', region: '粤东', model: '金风 GW155-3.0', risk: 34, status: 'pending' },
      { id: 'ZJ-12', region: '珠江口', model: '明阳 MySE3.0-135', risk: 29, status: 'normal' },
      { id: 'LZ-03', region: '雷州', model: '远景 EN-156/3.0', risk: 26, status: 'normal' },
      { id: 'YJ-19', region: '阳江', model: '明阳 MySE5.5-155', risk: 22, status: 'normal' },
      { id: 'YN-04', region: '云南', model: '金风 GW150-2.5', risk: 20, status: 'normal' },
      { id: 'GZ-08', region: '贵州', model: '远景 EN-141/2.5', risk: 18, status: 'normal' },
    ];
    return [...rows, ...extra].sort((a, b) => b.risk - a.risk).slice(0, 10);
  };

  WF.lossTrend = () => Array.from({ length: 30 }, (_, i) => +(6 + 3 * Math.sin(i / 5) + (i > 26 ? (i - 26) * 2.5 : 0) + Math.random()).toFixed(1));

  WF.spareStock = () => [
    { name: '齿轮箱油泵', code: 'GB-PUMP-02', station: '北部湾库', qty: 3, min: 2, status: 'ok' },
    { name: '齿轮箱滤芯', code: 'GB-FILT-11', station: '北部湾库', qty: 1, min: 4, status: 'low' },
    { name: '偏航电机', code: 'YAW-MTR-05', station: '粤东中心库', qty: 6, min: 3, status: 'ok' },
    { name: '变桨轴承', code: 'PIT-BRG-08', station: '珠江口库', qty: 2, min: 2, status: 'warn' },
    { name: '主轴承', code: 'MB-BRG-01', station: '区域总库', qty: 4, min: 2, status: 'ok' },
  ];

  WF.repairSchedule = () => [
    { station: '北部湾', task: 'B03 齿轮箱消缺', start: 0, span: 3, level: 'high' },
    { station: '北部湾', task: 'B06 密封更换', start: 2, span: 2, level: 'mid' },
    { station: '钦州湾', task: '偏航校准', start: 1, span: 2, level: 'mid' },
    { station: '防城港', task: '定检', start: 4, span: 3, level: 'low' },
  ];

  WF.crewRoster = () => [
    { name: '王工', role: '登机作业', turbine: 'B03', shift: '08:00-16:00' },
    { name: '李工', role: '地面配合', turbine: 'B03', shift: '08:00-16:00' },
    { name: '张工', role: '巡检', turbine: 'B02', shift: '09:00-17:00' },
    { name: '赵工', role: '备件调拨', turbine: '—', shift: '全天值守' },
  ];

  // 巡检页固定示例（不依赖当前机）
  WF.inspectionAiSamples = () => [
    { turbine: 'B03', type: '3 号机齿轮箱油温异常', conf: 82, basis: 'YOLOv8 漏油检测 + 语音语义抽取「齿轮箱侧最近噪声偏大」', sev: '严重',
      advice: '建议当日消缺：取样检测油品、振动频谱分析定位轴承状态，必要时降功率运行' },
    { turbine: 'B08', type: '8 号机叶片前缘疑似裂纹', conf: 65, basis: '安全帽图像识别 · 需现场近景复核', sev: '一般',
      advice: '停机锁定叶轮，无人机近景复核裂纹范围，评估是否需现场胶补或返修' },
    { turbine: 'B11', type: '11 号机塔筒螺栓松动', conf: 78, basis: '无人机巡检 + 力矩扳手复核', sev: '一般',
      advice: '按标准力矩重新紧固，补涂防松标记并登记，纳入螺栓力矩台账' },
    { turbine: 'B06', type: '6 号机齿轮箱观察窗渗油', conf: 71, basis: '红外热成像 + 安全帽图像', sev: '一般',
      advice: '清洁观察窗油迹后持续观察 24h，若再渗则更换密封圈' },
    { turbine: 'B09', type: '9 号机主轴承温升趋势', conf: 58, basis: 'SCADA 时序分析 · 温升斜率 +0.4℃/h', sev: '提示',
      advice: '加强监控，安排下次定检时取样润滑脂检测' },
  ];

  WF.inspectionFaultSamples = () => [
    { time: '07-29 14:08', code: 'GB-OT-021', text: 'B03 齿轮箱油温高（71℃↑0.8/h），AI 研判故障概率 82%', level: 'high' },
    { time: '07-28 09:22', code: 'GB-OL-008', text: 'B06 齿轮箱观察窗渗油，AI 研判为密封老化', level: 'mid' },
    { time: '07-27 15:10', code: 'BL-CR-014', text: 'B09 叶片前缘疑似裂纹，安全帽回传照片 AI 识别', level: 'high' },
    { time: '07-26 10:42', code: 'TW-BT-006', text: 'B11 塔筒法兰螺栓力矩偏低', level: 'mid' },
    { time: '07-25 08:40', code: 'MB-MT-003', text: 'B10 主轴承定检停机维护', level: 'mid' },
    { time: '07-22 16:30', code: 'GB-VB-015', text: 'B03 齿轮箱振动值上升至 3.2mm/s', level: 'high' },
    { time: '06-30 10:15', code: 'GB-OL-008', text: 'B03 齿轮箱观察窗轻微渗油（已闭环）', level: 'low' },
    { time: '06-18 11:05', code: 'YW-YS-012', text: 'B05 偏航电机异响，已更换偏航滑靴', level: 'low' },
  ];
})();
