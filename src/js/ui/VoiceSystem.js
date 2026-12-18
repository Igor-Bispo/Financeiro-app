// Reconhecimento de voz do aparelho + interpretador financeiro local.
// Uma frase por toque: sem continuous, sem reinício em loop e sem IA externa.
import {
  chooseBestVoiceAlternative,
  interpretVoiceCommand
} from '../../features/voice/voiceInterpreter.js';

class VoiceSystem {
  constructor() {
    this.isListening = false;
    this.isStarting = false;
    this.isProcessingCommand = false;
    this.recognition = null;
    this.currentType = 'transaction';
    this.isModalOpen = false;
    this.listenTimeout = null;
    this.openTimer = null;
    this.receivedFinal = false;
    this.escapeHandler = null;
    this.outsideClickHandler = null;
  }

  get recognitionConstructor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  checkBrowserSupport() { return !!this.recognitionConstructor; }
  checkHTTPS() { return location.protocol === 'https:' || location.hostname === 'localhost'; }
  init() { this.setupGlobalEvents(); return true; }

  setupRecognition() {
    const Recognition = this.recognitionConstructor;
    if (!Recognition) return null;
    const recognition = new Recognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = true;
    try { recognition.maxAlternatives = 3; } catch {}
    recognition.onstart = () => {
      this.isListening = true;
      this.isStarting = false;
      this.updateModalStatus('Estou te ouvindo', 'Fale uma frase completa, por exemplo: “gastei cinquenta reais no mercado ontem”.', 'listening');
    };
    recognition.onresult = (event) => this.handleRecognitionResult(event);
    recognition.onerror = (event) => this.handleRecognitionError(event);
    recognition.onend = () => this.handleRecognitionEnd();
    this.recognition = recognition;
    return recognition;
  }

  startListening(type = this.currentType) {
    this.currentType = type || 'transaction';
    if (this.isListening || this.isStarting) return true;
    if (!this.checkHTTPS()) {
      this.showError('O microfone só funciona no endereço seguro do app. Você pode ditar a frase pelo teclado no campo abaixo.');
      this.focusManualInput();
      return false;
    }
    const recognition = this.setupRecognition();
    if (!recognition) {
      this.showError('Este navegador ou app instalado não liberou o reconhecimento de voz. Toque no campo abaixo e use o microfone do teclado do iPhone para ditar a frase.');
      this.focusManualInput();
      return false;
    }
    this.receivedFinal = false;
    this.isStarting = true;
    this.updateModalStatus('Preparando o microfone', 'Pode falar assim que aparecer “Estou te ouvindo”.', 'processing');
    try {
      recognition.start(); // direto no gesto do usuário
    } catch (error) {
      this.isStarting = false;
      this.showError(error?.name === 'InvalidStateError'
        ? 'O microfone já estava iniciando. Aguarde um instante e toque em Falar.'
        : 'Não consegui iniciar o microfone. Toque em Falar para tentar de novo ou dite pelo teclado.');
      return false;
    }
    clearTimeout(this.listenTimeout);
    this.listenTimeout = setTimeout(() => {
      if (!this.isListening || this.receivedFinal) return;
      try { recognition.stop(); } catch {}
      this.isListening = false;
      this.showError('Não ouvi uma frase completa. Toque em Falar e tente de novo, ou dite pelo teclado no campo abaixo.');
    }, 15000);
    return true;
  }

  handleRecognitionResult(event) {
    let interim = '';
    for (let i = event.resultIndex || 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) {
        const alternatives = Array.from(result).map((alt) => ({ transcript: alt.transcript, confidence: alt.confidence }));
        this.receivedFinal = true;
        clearTimeout(this.listenTimeout);
        this.isListening = false;
        try { this.recognition?.stop(); } catch {}
        const best = chooseBestVoiceAlternative(alternatives, {
          categories: window.appState?.categories || [],
          hint: this.currentType
        });
        if (best) this.showInterpretation(best.interpretation, best.transcript);
        return;
      }
      interim += result[0]?.transcript || '';
    }
    if (interim.trim()) {
      this.setTranscript(interim.trim());
      this.updateModalStatus('Estou te ouvindo', 'Continue falando…', 'listening');
    }
  }

  handleRecognitionError(event) {
    clearTimeout(this.listenTimeout);
    this.isListening = false;
    this.isStarting = false;
    if (event.error === 'aborted' && this.receivedFinal) return;
    this.showError(this.getErrorMessage(event.error));
  }

  handleRecognitionEnd() {
    clearTimeout(this.listenTimeout);
    const wasListening = this.isListening || this.isStarting;
    this.isListening = false;
    this.isStarting = false;
    if (this.isModalOpen && wasListening && !this.receivedFinal && !this.isProcessingCommand) {
      const status = document.querySelector('#voice-modal .voice-status p');
      if (status && !/parado/i.test(status.textContent || '')) {
        this.updateModalStatus('Microfone parado', 'Toque em Falar para tentar de novo ou dite a frase pelo teclado.', 'error');
      }
    }
  }

  getErrorMessage(error) {
    const messages = {
      'not-allowed': 'Permissão do microfone negada. Libere o microfone para este site/app nos ajustes, ou dite a frase pelo teclado abaixo.',
      'service-not-allowed': 'O serviço de ditado não foi liberado neste aparelho. Verifique se o ditado/Siri está ativado ou dite pelo teclado abaixo.',
      'no-speech': 'Não ouvi nenhuma fala. Toque em Falar e fale perto do microfone, ou dite pelo teclado.',
      'audio-capture': 'Não consegui capturar o áudio do microfone. Feche outros apps que estejam usando o microfone e tente de novo.',
      network: 'O reconhecimento do aparelho falhou por rede/serviço. Tente de novo ou dite a frase pelo teclado.',
      aborted: 'A escuta foi interrompida. Toque em Falar para tentar de novo.',
      'language-not-supported': 'O ditado em português não está disponível neste aparelho. Dite ou digite a frase no campo abaixo.'
    };
    return messages[error] || 'Não consegui reconhecer a voz agora. Toque em Falar para tentar de novo ou dite pelo teclado.';
  }

  async processCommand(transcript, typeOrConfidence) {
    const type = typeof typeOrConfidence === 'string' ? typeOrConfidence : this.currentType;
    const interpretation = interpretVoiceCommand(transcript, {
      categories: window.appState?.categories || [],
      hint: type
    });
    this.showInterpretation(interpretation, transcript);
    return interpretation.resumo;
  }

  showInterpretation(interpretation, transcript) {
    this.setTranscript(transcript);
    const faltantes = interpretation.faltantes?.length ? ` Falta conferir: ${interpretation.faltantes.join(', ')}.` : '';
    this.setSummary(`Entendi: ${interpretation.resumo}${faltantes}`);
    this.updateModalStatus('Entendi', 'Confira o resumo. Vou abrir o formulário preenchido para você revisar antes de salvar.', 'success');
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => {
      this.isProcessingCommand = true;
      this.closeModal();
      this.openInterpretation(interpretation)
        .catch((error) => {
          console.error('Erro ao abrir formulário da voz:', error);
          window.Snackbar?.show?.('Entendi a frase, mas não consegui abrir o formulário. Tente novamente.', 'error');
        })
        .finally(() => { this.isProcessingCommand = false; });
    }, 1000);
  }

  async openInterpretation(interpretation) {
    if (interpretation.intent === 'category') {
      await import('../showAddCategoryModal.js');
      window.showAddCategoryModal({ nome: interpretation.nome, tipo: interpretation.tipo, limite: interpretation.limite });
      return;
    }
    if (interpretation.intent === 'query') {
      const txs = Array.isArray(window.appState?.transactions) ? window.appState.transactions : [];
      const saldo = txs.reduce((total, tx) => total + (tx.tipo === 'receita' ? 1 : -1) * (parseFloat(tx.valor) || 0), 0);
      window.Snackbar?.show?.(`Saldo atual: R$ ${saldo.toFixed(2).replace('.', ',')}`, 'info');
      return;
    }
    await import('../showAddTransactionModal.js');
    window.showAddTransactionModal({
      descricao: interpretation.descricao,
      valor: interpretation.valor,
      tipo: interpretation.tipo,
      categoriaId: interpretation.categoriaId,
      categoriaNovaNome: interpretation.categoriaNovaNome,
      data: interpretation.data
    });
  }

  setTranscript(text) {
    const el = document.getElementById('voice-transcript');
    if (el) {
      el.textContent = text ? `Você disse: “${text}”` : '';
      el.classList.toggle('hidden', !text);
    }
    const input = document.getElementById('voice-manual-input');
    if (input && text) input.value = text;
  }

  setSummary(text) {
    const el = document.getElementById('voice-summary');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }

  focusManualInput() {
    setTimeout(() => document.getElementById('voice-manual-input')?.focus({ preventScroll: false }), 50);
  }

  openModal(type = 'transaction') {
    this.currentType = type || 'transaction';
    this.isModalOpen = true;
    this.setupGlobalEvents();
    const modal = document.getElementById('voice-modal');
    const content = modal?.querySelector('.voice-content');
    if (!modal || !content) return false;
    modal.style.display = 'flex';
    modal.style.pointerEvents = 'auto';
    modal.setAttribute('aria-hidden', 'false');
    content.style.transform = 'scale(1)';
    content.style.opacity = '1';
    document.body.classList.add('voice-modal-open');
    this.setTranscript('');
    this.setSummary('');
    const input = document.getElementById('voice-manual-input');
    if (input) input.value = '';
    this.startListening(this.currentType); // sem atraso: preserva o gesto no iPhone
    return true;
  }

  closeModal() {
    if (!this.isModalOpen) return;
    this.isModalOpen = false;
    this.isListening = false;
    this.isStarting = false;
    clearTimeout(this.listenTimeout);
    clearTimeout(this.openTimer);
    try { this.recognition?.stop(); } catch {}
    const modal = document.getElementById('voice-modal');
    const content = modal?.querySelector('.voice-content');
    if (modal && content) {
      content.style.transform = 'scale(0.95)';
      content.style.opacity = '0';
      modal.setAttribute('aria-hidden', 'true');
      setTimeout(() => {
        modal.style.pointerEvents = 'none';
        modal.style.display = 'none';
      }, 250);
    }
    document.body.classList.remove('voice-modal-open');
  }

  updateModalStatus(title, description, status) {
    const modal = document.getElementById('voice-modal');
    if (!modal) return;
    const titleEl = modal.querySelector('h3');
    const descEl = modal.querySelector('.voice-content > div > p');
    const statusTextEl = modal.querySelector('.voice-status p');
    if (titleEl) titleEl.textContent = title || 'Fale naturalmente';
    if (descEl) descEl.textContent = description || '';
    if (statusTextEl) {
      statusTextEl.textContent = {
        listening: 'Microfone ativo — uma frase por toque',
        processing: 'Preparando…',
        success: 'Frase entendida',
        error: 'Microfone parado — tente de novo ou dite pelo teclado'
      }[status] || 'Pronto';
    }
    const listenButton = document.getElementById('voice-listen-button');
    if (listenButton) listenButton.textContent = status === 'listening' ? 'Ouvindo…' : 'Falar';
  }

  showSuccess(message) { this.updateModalStatus('Entendi', message, 'success'); }
  showError(message) {
    this.updateModalStatus('Não consegui ouvir', message, 'error');
    this.setSummary(message);
  }

  setupGlobalEvents() {
    this.removeGlobalEvents();
    this.escapeHandler = (event) => { if (event.key === 'Escape' && this.isModalOpen) this.closeModal(); };
    document.addEventListener('keydown', this.escapeHandler);
    this.outsideClickHandler = (event) => {
      if (event.target === document.getElementById('voice-modal') && this.isModalOpen) this.closeModal();
    };
    document.addEventListener('click', this.outsideClickHandler);
    const closeButton = document.getElementById('close-voice-modal');
    if (closeButton) closeButton.onclick = (event) => { event.preventDefault(); this.closeModal(); };
    const listenButton = document.getElementById('voice-listen-button');
    if (listenButton) listenButton.onclick = (event) => { event.preventDefault(); this.startListening(this.currentType); };
    const manualButton = document.getElementById('voice-manual-submit');
    if (manualButton) {
      manualButton.onclick = (event) => {
        event.preventDefault();
        const phrase = document.getElementById('voice-manual-input')?.value?.trim();
        if (!phrase) {
          this.showError('Digite ou dite uma frase no campo, por exemplo: “gastei cinquenta reais no mercado ontem”.');
          this.focusManualInput();
          return;
        }
        try { this.recognition?.stop(); } catch {}
        this.processCommand(phrase, this.currentType);
      };
    }
  }

  removeGlobalEvents() {
    if (this.escapeHandler) document.removeEventListener('keydown', this.escapeHandler);
    if (this.outsideClickHandler) document.removeEventListener('click', this.outsideClickHandler);
    this.escapeHandler = null;
    this.outsideClickHandler = null;
  }

  start(type = 'transaction') {
    if (!document.getElementById('voice-modal')) {
      window.Snackbar?.show?.('Interface de voz não disponível. Recarregue o app e tente de novo.', 'error');
      return false;
    }
    return this.openModal(type);
  }

  stop() { this.closeModal(); }
  destroy() { this.closeModal(); this.removeGlobalEvents(); this.recognition = null; }
}

let voiceSystem = null;
window.openVoiceModal = function openVoiceModal(type = 'transaction') {
  if (!voiceSystem) voiceSystem = new VoiceSystem();
  window.voiceSystem = voiceSystem;
  return voiceSystem.start(type);
};
window.closeVoiceModal = function closeVoiceModal() { voiceSystem?.stop(); };
window.startVoiceRecognition = function startVoiceRecognition(type = 'transaction') {
  if (!voiceSystem) voiceSystem = new VoiceSystem();
  window.voiceSystem = voiceSystem;
  return voiceSystem.start(type);
};

export { VoiceSystem };
