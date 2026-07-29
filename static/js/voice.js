// voice.js - 可替换的语音 provider，默认使用浏览器本地能力
class BrowserVoiceProvider {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.onResult = null;
    this.onError = null;
  }

  init() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return false;
    this.recognition = new Recognition();
    this.recognition.lang = 'zh-CN';
    this.recognition.continuous = false;
    this.recognition.interimResults = false;
    this.recognition.maxAlternatives = 1;
    this.recognition.onresult = (event) => {
      if (this.onResult) this.onResult(event.results[0][0].transcript);
    };
    this.recognition.onerror = (event) => {
      this.isListening = false;
      if (this.onError) this.onError(event.error);
    };
    this.recognition.onend = () => {
      this.isListening = false;
    };
    return true;
  }

  start() {
    if (!this.recognition || this.isListening) return;
    try {
      this.isListening = true;
      this.recognition.start();
    } catch (error) {
      this.isListening = false;
      if (this.onError) this.onError(String(error));
    }
  }

  stop() {
    if (this.recognition && this.isListening) this.recognition.stop();
  }
}

class RemoteVoiceProvider {
  async transcribe(blob) {
    return Api.transcribeVoice(blob);
  }
}

const browserVoiceProvider = new BrowserVoiceProvider();
const VoiceRecognizer = {
  isSupported: false,
  onResult: null,
  onError: null,
  init() {
    browserVoiceProvider.onResult = (text) => {
      if (this.onResult) this.onResult(text);
    };
    browserVoiceProvider.onError = (error) => {
      if (this.onError) this.onError(error);
    };
    this.isSupported = browserVoiceProvider.init();
    return this.isSupported;
  },
  start() {
    browserVoiceProvider.start();
  },
  stop() {
    browserVoiceProvider.stop();
  },
};
