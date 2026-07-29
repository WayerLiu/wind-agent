// assistant.js - 华润小风桌宠与本地预设对话 UI
const AssistantUI = {
  getContext: () => ({}),
  onSuggestedAction: null,
  dock: null,
  panel: null,
  bubble: null,
  log: null,
  actions: null,

  init(options = {}) {
    this.getContext = options.getContext || this.getContext;
    this.onSuggestedAction = options.onSuggestedAction || null;
    this.dock = document.getElementById('assistantDock');
    this.panel = document.getElementById('assistantPanel');
    this.bubble = document.getElementById('assistantBubble');
    this.log = document.getElementById('assistantChatLog');
    this.actions = document.getElementById('assistantActions');

    document.getElementById('assistantAvatar').addEventListener('click', () => this.open());
    document.getElementById('assistantPanelClose').addEventListener('click', () => this.closePanel());
    document.getElementById('assistantClose').addEventListener('click', () => this.hideDock());
    document.getElementById('assistantReopen').addEventListener('click', () => this.showDock());
    document.getElementById('assistantForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = document.getElementById('assistantInput');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      this.send(text);
    });
    this.appendMessage('assistant', '我是华润小风。当前使用本地预设助手，不连接外部 AI。');
    this.notify(this.bubble.textContent, 'idle');
  },

  setProvider(capabilities) {
    const label = document.getElementById('assistantProviderLabel');
    const assistant = capabilities && capabilities.assistant;
    label.textContent = assistant && assistant.provider === 'preset'
      ? '本地预设助手'
      : '助手不可用';
  },

  setState(state) {
    this.dock.className = `assistant-dock pet-${state}`;
  },

  open() {
    this.panel.classList.remove('hidden');
    this.bubble.classList.add('hidden');
    document.getElementById('assistantInput').focus();
  },

  closePanel() {
    this.panel.classList.add('hidden');
    if (window.innerWidth <= 640) this.hideDock();
    else this.bubble.classList.remove('hidden');
  },

  hideDock() {
    document.getElementById('assistantShell').classList.add('hidden');
    document.getElementById('assistantReopen').classList.remove('hidden');
  },

  showDock() {
    document.getElementById('assistantShell').classList.remove('hidden');
    document.getElementById('assistantReopen').classList.add('hidden');
  },

  notify(text, state = 'talking') {
    this.bubble.textContent = text;
    this.bubble.classList.remove('hidden');
    this.setState(state);
    window.clearTimeout(this.notifyTimer);
    this.notifyTimer = window.setTimeout(() => {
      this.setState('idle');
      if (window.innerWidth <= 640 && this.panel.classList.contains('hidden')) this.hideDock();
      else if (this.panel.classList.contains('hidden')) this.bubble.classList.add('hidden');
    }, 4200);
  },

  appendMessage(role, text) {
    const message = document.createElement('div');
    message.className = `chat-message ${role}`;
    message.textContent = text;
    this.log.appendChild(message);
    this.log.scrollTop = this.log.scrollHeight;
  },

  async send(text) {
    this.open();
    this.appendMessage('user', text);
    this.actions.innerHTML = '';
    this.setState('thinking');
    const context = this.getContext();
    const { ok, data } = await Api.assistantMessage({ ...context, message: text });
    if (!ok) {
      const error = data.error || '助手暂时不可用，请使用手动操作。';
      this.appendMessage('assistant', error);
      this.notify(error, 'offline');
      return;
    }
    this.appendMessage('assistant', data.reply);
    this.notify(data.reply, data.animation || 'talking');
    this.renderActions(data.suggestedActions || []);
  },

  renderActions(actions) {
    this.actions.innerHTML = '';
    actions.forEach((action) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'assistant-action-button';
      button.textContent = action.label;
      button.addEventListener('click', async () => {
        if (action.requiresConfirmation && !window.confirm(`确认执行“${action.label}”？`)) return;
        if (this.onSuggestedAction) await this.onSuggestedAction(action);
        this.actions.innerHTML = '';
      });
      this.actions.appendChild(button);
    });
  },
};
