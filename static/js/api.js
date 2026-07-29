// api.js - 统一 fetch 封装
const Api = {
  async request(url, options = {}) {
    try {
      const res = await fetch(url, options);
      let data;
      try {
        data = await res.json();
      } catch (error) {
        data = { error: '服务返回了无法解析的响应' };
      }
      return { ok: res.ok, status: res.status, data };
    } catch (error) {
      return { ok: false, status: 0, data: { error: '无法连接本地服务，请确认应用已启动' } };
    }
  },

  parseDocument() {
    return this.request('/api/parse', { method: 'POST' });
  },
  getTemplate() {
    return this.request('/api/template');
  },
  putTemplate(template) {
    return this.request('/api/template', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(template),
    });
  },
  createTask(payload) {
    return this.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  listTasks() {
    return this.request('/api/tasks');
  },
  getTask(taskId) {
    return this.request(`/api/tasks/${taskId}`);
  },
  openPackage(taskId, packageId) {
    return this.request(`/api/tasks/${taskId}/packages/${packageId}/open`, { method: 'POST' });
  },
  nav(taskId, action, target) {
    return this.request(`/api/tasks/${taskId}/nav`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, target }),
    });
  },
  updateStatus(taskId, itemId, status, remark) {
    return this.request(`/api/tasks/${taskId}/items/${itemId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, remark }),
    });
  },
  uploadPhoto(taskId, itemId, file) {
    const formData = new FormData();
    formData.append('photo', file);
    return this.request(`/api/tasks/${taskId}/items/${itemId}/photo`, {
      method: 'POST',
      body: formData,
    });
  },
  bulkNormal(taskId, stageNo) {
    return this.request(`/api/tasks/${taskId}/stage/${stageNo}/bulk-normal`, { method: 'POST' });
  },
  voiceCommand(taskId, text) {
    return this.request(`/api/tasks/${taskId}/voice-command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  },
  assistantMessage(payload) {
    return this.request('/api/assistant/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  getCapabilities() {
    return this.request('/api/integrations/capabilities');
  },
  // 数字孪生实时测点（复用 数字孪生/ 模拟模型的后端接口）
  twinTurbine(turbineId) {
    return this.request(`/api/twin/turbines/${turbineId}`);
  },
  twinTurbines() {
    return this.request('/api/twin/turbines');
  },
  twinSummary() {
    return this.request('/api/twin/summary');
  },
  twinAlarms(turbineId) {
    const q = turbineId ? `?turbine_id=${encodeURIComponent(turbineId)}&active=1` : '?active=1';
    return this.request(`/api/twin/alarms${q}`);
  },
  transcribeVoice(blob) {
    const formData = new FormData();
    formData.append('audio', blob, 'voice.webm');
    return this.request('/api/voice/transcribe', { method: 'POST', body: formData });
  },
  exportUrl(taskId) {
    return `/api/tasks/${taskId}/export`;
  },
};
