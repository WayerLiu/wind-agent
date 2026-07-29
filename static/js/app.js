// app.js - 页面状态、任务包导航与巡检主流程
const Embedded = (() => {
  const params = new URLSearchParams(window.location.search);
  return {
    active: params.get('embedded') === '1',
    turbine: params.get('turbine') || '',
    model: params.get('model') || '',
  };
})();

const State = {
  template: null,
  task: null,
  currentPage: 'home',
  activePackageId: null,
  capabilities: null,
};

// 嵌入到风电场平台 iframe 时，向父窗口同步巡检结果。
function notifyParent(extra = {}) {
  if (!Embedded.active || !State.task || window.parent === window) return;
  const abnormals = State.task.itemList.filter((item) => item.status === '异常').length;
  window.parent.postMessage({
    type: 'inspection-updated',
    turbineId: State.task.fanNo,
    anomalies: abnormals,
    inspectDate: State.task.inspectDate,
    status: State.task.status,
    ...extra,
  }, window.location.origin);
}

function showPage(name) {
  document.querySelectorAll('.page').forEach((element) => element.classList.add('hidden'));
  const page = document.getElementById(`page-${name}`);
  if (page) page.classList.remove('hidden');
  State.currentPage = name;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setTaskBadge(text) {
  const badge = document.getElementById('taskBadge');
  badge.textContent = text || '';
  badge.classList.toggle('hidden', !text);
}

function currentItem() {
  if (!State.task) return null;
  return State.task.itemList[State.task.currentItemIndex];
}

function activePackage() {
  if (!State.task) return null;
  return State.task.taskPackages.find((entry) => entry.packageId === State.activePackageId) || null;
}

function itemMap() {
  return new Map(State.task.itemList.map((item) => [item.itemId, item]));
}

function packageSummary(taskPackage) {
  const itemsById = itemMap();
  const items = taskPackage.itemIds.map((itemId) => itemsById.get(itemId));
  const done = items.filter((item) => item.status !== '未检查').length;
  const abnormal = items.filter((item) => item.status === '异常').length;
  const firstUnfinished = State.task.taskPackages.find((entry) =>
    entry.itemIds.some((itemId) => itemsById.get(itemId).status === '未检查')
  );
  const locked = State.task.userMode === 'newbie'
    && firstUnfinished
    && taskPackage.order > firstUnfinished.order;
  const complete = done === items.length;
  let status = '未开始';
  if (complete) status = '已完成';
  else if (locked) status = '待解锁';
  else if (done > 0) status = '进行中';
  return { done, total: items.length, abnormal, locked, complete, status };
}

function nextUnfinishedPackage() {
  if (!State.task) return null;
  return State.task.taskPackages.find((entry) => !packageSummary(entry).complete) || null;
}

function renderHome() {
  const hasTask = Boolean(State.task);
  document.getElementById('homeEmpty').classList.toggle('hidden', hasTask);
  document.getElementById('homeDashboard').classList.toggle('hidden', !hasTask);
  if (!hasTask) {
    setTaskBadge('');
    return;
  }

  const task = State.task;
  const done = task.itemList.filter((item) => item.status !== '未检查').length;
  const abnormal = task.itemList.filter((item) => item.status === '异常').length;
  const percent = Math.round((done / task.itemList.length) * 100);
  const modeLabel = task.userMode === 'newbie' ? '新人模式' : '老手模式';
  document.getElementById('homeTaskTitle').textContent = `${task.fanNo} 号风机`;
  document.getElementById('homeTaskMeta').textContent = `${task.inspector} · ${task.inspectDate} · ${modeLabel}`;
  document.getElementById('overallCount').textContent = `${done} / ${task.itemList.length}`;
  document.getElementById('overallAbnormal').textContent = abnormal;
  document.getElementById('overallProgressFill').style.width = `${percent}%`;
  document.getElementById('overallProgressText').textContent = `${percent}%`;
  setTaskBadge(`风机 ${task.fanNo} · ${modeLabel}`);

  const grid = document.getElementById('packageGrid');
  grid.innerHTML = '';
  task.taskPackages.forEach((taskPackage) => {
    const summary = packageSummary(taskPackage);
    const card = document.createElement('article');
    card.className = `package-card glass-panel status-${summary.status}`;
    const header = document.createElement('div');
    header.className = 'package-card-head';
    header.innerHTML = `<span class="route-order">${String(taskPackage.order).padStart(2, '0')}</span><span class="status-chip">${summary.status}</span>`;
    const title = document.createElement('h3');
    title.textContent = taskPackage.name;
    const location = document.createElement('p');
    location.className = 'package-location';
    location.textContent = taskPackage.location;
    const stages = document.createElement('p');
    stages.className = 'package-stages';
    stages.textContent = taskPackage.stageNames.join(' · ');
    const metrics = document.createElement('div');
    metrics.className = 'package-metrics';
    metrics.innerHTML = `<span><b>${summary.done}/${summary.total}</b> 已完成</span><span class="abnormal-count"><b>${summary.abnormal}</b> 异常</span>`;
    const progress = document.createElement('div');
    progress.className = 'progress-track small';
    progress.innerHTML = `<div class="progress-fill" style="width:${(summary.done / summary.total) * 100}%"></div>`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = summary.locked ? 'btn-secondary' : 'btn-card-open';
    button.textContent = summary.locked ? '完成前序任务后解锁' : (summary.complete ? '查看任务包' : '进入任务包');
    const newbieCompleted = task.userMode === 'newbie' && summary.complete;
    button.disabled = summary.locked || newbieCompleted;
    button.addEventListener('click', () => openPackage(taskPackage.packageId));
    card.append(header, title, location, stages, metrics, progress, button);
    grid.appendChild(card);
  });

  const nextPackage = nextUnfinishedPackage();
  const continueButton = document.getElementById('btnContinue');
  continueButton.textContent = nextPackage ? `继续：${nextPackage.name}` : '查看巡检汇总';
}

async function openPackage(packageId) {
  if (!State.task) return;
  const status = document.getElementById('homeStatus');
  status.textContent = '';
  const { ok, data } = await Api.openPackage(State.task.taskId, packageId);
  if (!ok) {
    status.textContent = data.error || '无法打开任务包';
    AssistantUI.notify(status.textContent, 'alert');
    return;
  }
  State.task = data.task;
  State.activePackageId = data.package.packageId;
  enterExecPage();
  AssistantUI.notify(`已进入${data.package.name}，共 ${data.package.itemIds.length} 项。`, 'talking');
}

function enterExecPage() {
  showPage('exec');
  const taskPackage = activePackage();
  if (!taskPackage) {
    renderHome();
    showPage('home');
    return;
  }
  document.getElementById('activePackageName').textContent = taskPackage.name;
  document.getElementById('activePackageLocation').textContent = taskPackage.location;
  const isVeteran = State.task.userMode === 'veteran';
  document.getElementById('stageSidebar').classList.toggle('hidden', !isVeteran);
  document.getElementById('bulkNormalBox').classList.toggle('hidden', !isVeteran);
  renderCurrentItem();
}

function renderSidebar() {
  const sidebar = document.getElementById('stageSidebar');
  const taskPackage = activePackage();
  if (!taskPackage) return;
  sidebar.innerHTML = '';
  taskPackage.stageNos.forEach((stageNo) => {
    const stageItems = State.task.itemList.filter((item) => item.stageNo === stageNo);
    const done = stageItems.filter((item) => item.status !== '未检查').length;
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'stage-entry';
    if (currentItem().stageNo === stageNo) entry.classList.add('active');
    entry.innerHTML = `<span>${stageItems[0].stage}</span><span class="count">${done}/${stageItems.length}</span>`;
    entry.addEventListener('click', async () => {
      const { ok, data } = await Api.nav(State.task.taskId, 'jump', stageItems[0].stage);
      if (ok) {
        State.task = data;
        renderCurrentItem();
      }
    });
    sidebar.appendChild(entry);
  });
}

function renderCurrentItem() {
  const task = State.task;
  const item = currentItem();
  const taskPackage = activePackage();
  if (!item || !taskPackage) return;
  const summary = packageSummary(taskPackage);
  const globalDone = task.itemList.filter((entry) => entry.status !== '未检查').length;
  const globalPercent = (globalDone / task.itemList.length) * 100;
  const packagePosition = taskPackage.itemIds.indexOf(item.itemId);
  const isNewbie = task.userMode === 'newbie';

  document.getElementById('progressFill').style.width = `${globalPercent}%`;
  document.getElementById('progressText').textContent = `${globalDone} / ${task.itemList.length}`;
  document.getElementById('packageProgressText').textContent = `包内 ${summary.done}/${summary.total}`;
  document.getElementById('itemStage').textContent = item.stage;
  document.getElementById('itemSerial').textContent = `第${item.serialNo}项`;
  document.getElementById('itemPhotoTag').classList.toggle('hidden', !item.needPhoto);
  document.getElementById('itemContent').textContent = item.content;

  const standardBox = document.getElementById('standardBox');
  standardBox.classList.toggle('hidden', !isNewbie);
  document.getElementById('standardText').textContent = item.content;

  const illustrationBox = document.getElementById('illustrationBox');
  illustrationBox.innerHTML = '';
  if (isNewbie && item.illustrationImages && item.illustrationImages.length) {
    illustrationBox.classList.remove('hidden');
    item.illustrationImages.forEach((url) => {
      const image = document.createElement('img');
      image.src = url;
      image.alt = `${item.stage}操作示意图`;
      illustrationBox.appendChild(image);
    });
  } else {
    illustrationBox.classList.add('hidden');
  }

  document.getElementById('btnNormal').classList.toggle('selected', item.status === '正常');
  document.getElementById('btnAbnormal').classList.toggle('selected', item.status === '异常');
  document.getElementById('remarkBox').classList.toggle('hidden', item.status !== '异常');
  document.getElementById('remarkInput').value = item.remark || '';
  Camera.renderPreview(document.getElementById('photoPreviewList'), item.photoUrls);

  document.getElementById('btnPrev').disabled = packagePosition <= 0;
  const taskComplete = task.itemList.every((entry) => entry.status !== '未检查');
  document.getElementById('btnNext').classList.toggle('hidden', taskComplete && summary.complete);
  document.getElementById('btnFinish').classList.toggle('hidden', !(taskComplete && summary.complete));
  document.getElementById('btnNext').textContent = summary.complete ? '完成任务包' : '下一步';
  if (task.userMode === 'veteran') renderSidebar();
  document.getElementById('execStatus').textContent = '';
}

async function submitStatus(status, remark = '') {
  const item = currentItem();
  const result = await Api.updateStatus(State.task.taskId, item.itemId, status, remark);
  if (!result.ok) {
    document.getElementById('execStatus').textContent = result.data.error || '更新失败';
    return false;
  }
  State.task = result.data;
  renderCurrentItem();
  notifyParent();
  if (status === '异常') {
    document.getElementById('remarkBox').classList.remove('hidden');
    AssistantUI.notify('已标记异常，请补充具体备注并拍照留证。', 'alert');
  }
  return true;
}

async function handleVoiceText(text) {
  if (!State.task || !text.trim()) return;
  const hint = document.getElementById('voiceHint');
  hint.classList.remove('hidden');
  hint.textContent = `识别到：“${text}”，匹配中...`;
  const { ok, data } = await Api.voiceCommand(State.task.taskId, text);
  if (ok && data.matched && data.task) {
    State.task = data.task;
    renderCurrentItem();
    notifyParent();
    hint.textContent = `已执行：“${text}”`;
  } else {
    hint.textContent = data.error || '未识别到对应检查项，请手动操作';
  }
}

function renderPreview() {
  const template = State.template;
  if (!template) return;
  document.getElementById('previewArea').classList.remove('hidden');
  document.getElementById('previewStages').textContent = template.totalStages;
  document.getElementById('previewItems').textContent = template.totalItems;
  const list = document.getElementById('previewList');
  list.innerHTML = '';
  template.stages.forEach((stage) => {
    const heading = document.createElement('div');
    heading.className = 'preview-stage';
    heading.textContent = `阶段${stage.stageNo} · ${stage.stageName}（${stage.items.length}项）`;
    list.appendChild(heading);
    stage.items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'preview-item';
      const serial = document.createElement('span');
      serial.className = 'serial';
      serial.textContent = `#${item.serialNo}`;
      const textarea = document.createElement('textarea');
      textarea.dataset.stage = stage.stageNo;
      textarea.dataset.item = item.itemId;
      textarea.value = item.content;
      const photoLabel = document.createElement('label');
      photoLabel.className = 'photo-check';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.photoFor = item.itemId;
      checkbox.checked = Boolean(item.needPhoto);
      photoLabel.append(checkbox, document.createTextNode(' 必拍照'));
      row.append(serial, textarea, photoLabel);
      list.appendChild(row);
    });
  });
}

function goToSummary() {
  showPage('summary');
  notifyParent();
  const task = State.task;
  const abnormalItems = task.itemList.filter((item) => item.status === '异常');
  const photoCount = task.itemList.reduce((sum, item) => sum + item.photoUrls.length, 0);
  const done = task.itemList.filter((item) => item.status !== '未检查').length;
  document.getElementById('summaryStats').innerHTML = `
    <div class="summary-stat"><span>已检查</span><strong>${done}/${task.totalItems}</strong></div>
    <div class="summary-stat"><span>异常项</span><strong>${abnormalItems.length}</strong></div>
    <div class="summary-stat"><span>照片</span><strong>${photoCount}</strong></div>`;
  const list = document.getElementById('abnormalList');
  list.innerHTML = '';
  if (!abnormalItems.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = '未发现异常项';
    list.appendChild(empty);
  } else {
    abnormalItems.forEach((item) => {
      const entry = document.createElement('div');
      entry.className = 'abnormal-entry';
      const title = document.createElement('strong');
      title.textContent = `${item.stage} 第${item.serialNo}项`;
      const content = document.createElement('p');
      content.textContent = item.content;
      const remark = document.createElement('p');
      remark.textContent = `备注：${item.remark || '未填写'}`;
      entry.append(title, content, remark);
      list.appendChild(entry);
    });
  }
}

function openTaskForm() {
  if (!State.template) {
    showPage('upload');
    document.getElementById('parseStatus').textContent = '请先解析作业指导书。';
    return;
  }
  showPage('taskinfo');
}

// 首页与模板管理
document.getElementById('btnBrandHome').addEventListener('click', () => { renderHome(); showPage('home'); });
document.getElementById('btnTemplateManage').addEventListener('click', () => { showPage('upload'); renderPreview(); });
document.getElementById('btnHomeTemplate').addEventListener('click', () => { showPage('upload'); renderPreview(); });
document.getElementById('btnBackHomeFromTemplate').addEventListener('click', () => { renderHome(); showPage('home'); });
document.getElementById('btnHomeCreate').addEventListener('click', openTaskForm);
document.getElementById('btnNewTask').addEventListener('click', openTaskForm);
document.getElementById('btnContinue').addEventListener('click', () => {
  const nextPackage = nextUnfinishedPackage();
  if (nextPackage) openPackage(nextPackage.packageId);
  else goToSummary();
});

document.getElementById('btnParse').addEventListener('click', async () => {
  const status = document.getElementById('parseStatus');
  status.textContent = '解析中，请稍候...';
  const { ok, data } = await Api.parseDocument();
  if (!ok) {
    status.textContent = data.error || '文档解析失败';
    return;
  }
  State.template = data;
  status.textContent = '解析完成，已生成 6 个地点任务包。';
  renderPreview();
});

document.getElementById('btnSavePreview').addEventListener('click', async () => {
  const list = document.getElementById('previewList');
  list.querySelectorAll('textarea').forEach((textarea) => {
    const stage = State.template.stages.find((entry) => entry.stageNo === Number(textarea.dataset.stage));
    stage.items.find((item) => item.itemId === textarea.dataset.item).content = textarea.value;
  });
  list.querySelectorAll('input[type=checkbox]').forEach((checkbox) => {
    State.template.stages.forEach((stage) => {
      const item = stage.items.find((entry) => entry.itemId === checkbox.dataset.photoFor);
      if (item) item.needPhoto = checkbox.checked;
    });
  });
  const { ok, data } = await Api.putTemplate(State.template);
  document.getElementById('parseStatus').textContent = ok ? '模板修正已保存。' : (data.error || '保存失败');
  if (ok) State.template = data;
});

document.getElementById('btnGotoTaskInfo').addEventListener('click', () => showPage('taskinfo'));
document.getElementById('btnBack1').addEventListener('click', () => showPage(State.task ? 'home' : 'upload'));
document.getElementById('btnStartTask').addEventListener('click', async () => {
  const payload = {
    fanNo: document.getElementById('inputFanNo').value.trim(),
    inspector: document.getElementById('inputInspector').value.trim(),
    inspectDate: document.getElementById('inputDate').value,
    userMode: document.querySelector('input[name=mode]:checked').value,
    turbineModel: Embedded.model || '明阳 MY2.0-121',
  };
  const status = document.getElementById('taskInfoStatus');
  if (!payload.fanNo || !payload.inspector || !payload.inspectDate) {
    status.textContent = '请填写风机编号、巡检人员和巡检日期。';
    return;
  }
  const { ok, data } = await Api.createTask(payload);
  if (!ok) {
    status.textContent = data.error || '创建任务失败';
    return;
  }
  State.task = data;
  State.activePackageId = null;
  status.textContent = '';
  renderHome();
  showPage('home');
  AssistantUI.notify('任务已创建，请从第一处“塔外与登塔准备”开始。', 'celebrate');
});

// 执行页
document.getElementById('btnExecHome').addEventListener('click', () => { renderHome(); showPage('home'); });
document.getElementById('btnNormal').addEventListener('click', () => submitStatus('正常'));
document.getElementById('btnAbnormal').addEventListener('click', async () => {
  await submitStatus('异常', document.getElementById('remarkInput').value);
  document.getElementById('remarkInput').focus();
});
document.getElementById('remarkInput').addEventListener('blur', () => {
  if (currentItem().status === '异常') submitStatus('异常', document.getElementById('remarkInput').value);
});
document.getElementById('photoInput').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const item = currentItem();
  const { ok, data } = await Api.uploadPhoto(State.task.taskId, item.itemId, file);
  if (ok) {
    State.task = data;
    renderCurrentItem();
    AssistantUI.notify('照片已保存到当前检查项。', 'happy');
  } else {
    document.getElementById('execStatus').textContent = data.error || '照片上传失败';
  }
  event.target.value = '';
});
document.getElementById('btnPrev').addEventListener('click', async () => {
  const { ok, data } = await Api.nav(State.task.taskId, 'prev');
  if (ok) { State.task = data; renderCurrentItem(); }
  else document.getElementById('execStatus').textContent = data.error;
});
document.getElementById('btnNext').addEventListener('click', async () => {
  const taskPackage = activePackage();
  if (packageSummary(taskPackage).complete) {
    renderHome();
    showPage('home');
    const nextPackage = nextUnfinishedPackage();
    AssistantUI.notify(
      nextPackage ? `${taskPackage.name}已完成，下一处是${nextPackage.name}。` : '全部巡检项已完成，可以查看汇总。',
      nextPackage ? 'happy' : 'celebrate'
    );
    return;
  }
  const { ok, data } = await Api.nav(State.task.taskId, 'next');
  if (!ok) {
    document.getElementById('execStatus').textContent = data.error;
    if (data.error && data.error.includes('拍照')) AssistantUI.notify(data.error, 'alert');
    return;
  }
  State.task = data;
  if (!taskPackage.itemIds.includes(currentItem().itemId)) {
    renderHome();
    showPage('home');
  } else {
    renderCurrentItem();
  }
});
document.getElementById('btnFinish').addEventListener('click', goToSummary);
document.getElementById('btnBulkNormal').addEventListener('click', async () => {
  const { ok, data } = await Api.bulkNormal(State.task.taskId, currentItem().stageNo);
  if (ok) { State.task = data; renderCurrentItem(); notifyParent(); }
  else document.getElementById('execStatus').textContent = data.error;
});

document.getElementById('btnMic').addEventListener('click', () => {
  document.getElementById('btnMic').classList.add('listening');
  VoiceRecognizer.start();
  AssistantUI.setState('listening');
  window.setTimeout(() => {
    document.getElementById('btnMic').classList.remove('listening');
    AssistantUI.setState('idle');
  }, 4000);
});
document.getElementById('btnVoiceText').addEventListener('click', () => {
  const input = document.getElementById('voiceTextInput');
  handleVoiceText(input.value);
  input.value = '';
});
document.getElementById('voiceTextInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    document.getElementById('btnVoiceText').click();
  }
});
VoiceRecognizer.onResult = handleVoiceText;
VoiceRecognizer.onError = (error) => {
  document.getElementById('btnMic').classList.remove('listening');
  document.getElementById('voiceHint').classList.remove('hidden');
  document.getElementById('voiceHint').textContent = `语音识别不可用（${error}），请使用文字输入或手动按钮。`;
  AssistantUI.setState('offline');
};

// 汇总
document.getElementById('btnExport').addEventListener('click', () => {
  window.location.href = Api.exportUrl(State.task.taskId);
});
document.getElementById('btnRestart').addEventListener('click', () => { renderHome(); showPage('home'); });

AssistantUI.init({
  getContext: () => ({
    taskId: State.task && State.task.taskId,
    page: State.currentPage,
    packageId: State.activePackageId,
    itemId: currentItem() && currentItem().itemId,
  }),
  onSuggestedAction: async (action) => {
    if (!State.task || State.currentPage !== 'exec') return;
    if (action.action === 'mark_normal') await submitStatus('正常');
    if (action.action === 'mark_abnormal') await submitStatus('异常', document.getElementById('remarkInput').value);
    if (action.action === 'next_item') document.getElementById('btnNext').click();
  },
});

(async function initApp() {
  document.getElementById('inputDate').value = new Date().toISOString().slice(0, 10);
  if (Embedded.active) {
    document.body.classList.add('embedded');
    if (Embedded.turbine) document.getElementById('inputFanNo').value = Embedded.turbine;
    if (Embedded.model) {
      const brandSmall = document.querySelector('.brand-button small');
      if (brandSmall) brandSmall.textContent = Embedded.model;
    }
  }
  const [templateResult, taskListResult, capabilityResult] = await Promise.all([
    Api.getTemplate(),
    Api.listTasks(),
    Api.getCapabilities(),
  ]);
  if (templateResult.ok) State.template = templateResult.data;
  if (capabilityResult.ok) {
    State.capabilities = capabilityResult.data;
    AssistantUI.setProvider(State.capabilities);
  }
  if (taskListResult.ok && taskListResult.data.length) {
    let candidates = taskListResult.data;
    if (Embedded.active && Embedded.turbine) {
      const scoped = candidates.filter((task) => task.fanNo === Embedded.turbine);
      candidates = scoped.length ? scoped : [];
    }
    if (candidates.length) {
      const activeSummary = candidates.find((task) => task.status !== '已完成') || candidates[0];
      const taskResult = await Api.getTask(activeSummary.taskId);
      if (taskResult.ok) State.task = taskResult.data;
    }
  }
  if (VoiceRecognizer.init()) {
    document.getElementById('btnMic').classList.remove('hidden');
  } else {
    document.getElementById('voiceHint').textContent = '当前浏览器不支持语音识别，请使用文字输入或手动按钮。';
  }
  renderHome();
  showPage('home');
})();
