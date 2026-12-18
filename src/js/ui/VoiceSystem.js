// Reconhecimento de voz do aparelho + interpretador financeiro local.
// Uma frase por toque: sem continuous, sem IA externa e sem sessões concorrentes.
//
// Ciclo de vida (correção da segunda tentativa no iPhone/Safari):
// - cada escuta tem um id de sessão; eventos/timeouts de sessão antiga são ignorados;
// - uma nova escuta nunca nasce enquanto a anterior não emitiu onend: a intenção
//   do usuário fica enfileirada e começa sozinha quando o microfone libera;
// - se a nova escuta encerra quase imediatamente (end/aborted/no-speech antes de
//   qualquer fala), o modal continua aberto em “Preparando microfone…” e tenta de
//   novo automaticamente, sem exigir outro toque e sem cair em “microfone parado”.
import {
  chooseBestVoiceAlternative,
  interpretVoiceCommand
} from '../../features/voice/voiceInterpreter.js';

const COOLDOWN_MS = 250;
const EARLY_RETRY_DELAY_MS = 400;
const EARLY_END_MS = 1500;
const MAX_EARLY_RETRIES = 2;
const END_SAFETY_MS = 1800;
const LISTEN_TIMEOUT_MS = 15000;

class VoiceSystem {
  constructor() {
    this.isListening = false;
    this.isStarting = false;
    this.isProcessingCommand = false;
    this.recognition = null;
    this.currentType = 'transaction';
    this.isModalOpen = false;
    this.receivedFinal = false;
    this.escapeHandler = null;
    this.outsideClickHandler = null;

    this.sessionSeq = 0;
    this.activeSession = null;
    this.pendingStart = null;
    this.cooldownTimer = null;
    this.lastEndedAt = 0;
    this.openTimer = null;
    this.interpretationSeq = 0;
    this.modalSeq = 0;
    this.hideTimer = null;
  }

  get recognitionConstructor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  checkBrowserSupport() { return !!this.recognitionConstructor; }
  checkHTTPS() { return location.protocol === 'https:' || location.hostname === 'localhost'; }
  init() { this.setupGlobalEvents(); return true; }

  syncState() {
    const session = this.activeSession;
    this.isListening = session?.state === 'listening';
    this.isStarting = session?.state === 'starting' || !!this.pendingStart;
    this.receivedFinal = !!session?.receivedFinal;
    this.recognition = session?.recognition || null;
    this.syncVoiceButton();
  }

  syncVoiceButton() {
    const button = document.getElementById('voice-listen-button');
    if (!button) return;
    const session = this.activeSession;
    if (this.pendingStart) {
      button.disabled = true;
      button.textContent = 'Preparando…';
      button.setAttribute('aria-busy', 'true');
    } else if (session?.state === 'starting') {
      button.disabled = true;
      button.textContent = 'Preparando…';
      button.setAttribute('aria-busy', 'true');
    } else if (session?.state === 'listening') {
      button.disabled = true;
      button.textContent = 'Ouvindo…';
      button.setAttribute('aria-busy', 'true');
    } else if (session?.state === 'ending') {
      // Ainda liberando o microfone: o toque enfileira a próxima escuta uma vez.
      button.disabled = false;
      button.textContent = 'Preparando…';
      button.setAttribute('aria-busy', 'true');
    } else {
      button.disabled = false;
      button.textContent = 'Falar';
      button.removeAttribute('aria-busy');
    }
  }

  cancelPendingInterpretation() {
    this.interpretationSeq += 1;
    clearTimeout(this.openTimer);
    this.openTimer = null;
  }

  startListening(type = this.currentType) {
    this.currentType = type || 'transaction';
    // Tocar Falar depois de uma frase entendida cancela a abertura automática
    // do formulário: a intenção mais recente do usuário é falar de novo.
    if (this.openTimer) this.cancelPendingInterpretation();

    const session = this.activeSession;
    if (session && (session.state === 'starting' || session.state === 'listening')) {
      return true; // toque duplicado não cria sessão concorrente
    }
    if (this.pendingStart) return true; // já enfileirado uma vez

    if (session?.state === 'ending') {
      this.pendingStart = { type: this.currentType, attempt: 0 };
      this.syncState();
      this.updateModalStatus(
        'Preparando microfone…',
        'A escuta anterior ainda está liberando o microfone. Vou começar a ouvir assim que ele liberar, sem você precisar tocar de novo.',
        'processing'
      );
      return true;
    }

    const cooldownRemaining = this.lastEndedAt
      ? COOLDOWN_MS - (Date.now() - this.lastEndedAt)
      : 0;
    if (cooldownRemaining > 0) {
      this.pendingStart = { type: this.currentType, attempt: 0 };
      this.syncState();
      this.updateModalStatus(
        'Preparando microfone…',
        'Vou começar a ouvir em instantes, sem você precisar tocar de novo.',
        'processing'
      );
      this.schedulePendingStart(cooldownRemaining);
      return true;
    }

    return this.beginSession(this.currentType, 0);
  }

  schedulePendingStart(delayMs = COOLDOWN_MS) {
    clearTimeout(this.cooldownTimer);
    this.cooldownTimer = setTimeout(() => {
      this.cooldownTimer = null;
      if (!this.pendingStart || !this.isModalOpen || this.activeSession) return;
      const pending = this.pendingStart;
      this.pendingStart = null;
      this.beginSession(pending.type, pending.attempt || 0);
    }, Math.max(0, delayMs));
  }

  beginSession(type, attempt = 0) {
    this.currentType = type || 'transaction';
    if (!this.checkHTTPS()) {
      this.pendingStart = null;
      this.syncState();
      this.showError('O microfone só funciona no endereço seguro do app. Você pode ditar a frase pelo teclado no campo abaixo.');
      this.focusManualInput();
      return false;
    }
    const Recognition = this.recognitionConstructor;
    if (!Recognition) {
      this.pendingStart = null;
      this.syncState();
      this.showError('Este navegador ou app instalado não liberou o reconhecimento de voz. Toque no campo abaixo e use o microfone do teclado do iPhone para ditar a frase.');
      this.focusManualInput();
      return false;
    }

    const id = ++this.sessionSeq;
    const recognition = new Recognition();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = true;
    try { recognition.maxAlternatives = 3; } catch {}

    const session = {
      id,
      recognition,
      type: this.currentType,
      attempt,
      state: 'starting',
      startedAt: Date.now(),
      receivedFinal: false,
      speechDetected: false,
      stopRequested: false,
      stopReason: null,
      error: null,
      listenTimeout: null,
      endSafetyTimeout: null
    };
    this.activeSession = session;

    recognition.onstart = () => this.handleRecognitionStart(id);
    recognition.onresult = (event) => this.handleRecognitionResult(id, event);
    recognition.onerror = (event) => this.handleRecognitionError(id, event);
    recognition.onend = () => this.handleRecognitionEnd(id);

    this.syncState();
    this.updateModalStatus(
      'Preparando microfone…',
      'Pode falar assim que aparecer “Estou te ouvindo”.',
      'processing'
    );

    try {
      recognition.start(); // direto no gesto do usuário quando é a primeira escuta
    } catch (error) {
      if (error?.name === 'InvalidStateError' && attempt < MAX_EARLY_RETRIES && this.isModalOpen) {
        // Safari ainda liberando a sessão anterior: espera o onend (ou o
        // destravamento de segurança) e tenta de novo sozinho.
        session.error = 'aborted';
        session.state = 'ending';
        session.stopReason = 'early-abort';
        this.syncState();
        this.updateModalStatus(
          'Preparando microfone…',
          'O microfone ainda está liberando a escuta anterior. Vou tentar de novo automaticamente.',
          'processing'
        );
        this.armEndSafety(session, 700);
        return true;
      }
      this.activeSession = null;
      this.lastEndedAt = Date.now();
      this.syncState();
      this.showError('Não consegui iniciar o microfone. Toque em Falar para tentar de novo ou dite pelo teclado.');
      return false;
    }

    session.listenTimeout = setTimeout(() => {
      if (this.activeSession?.id !== id) return; // timeout antigo não mata sessão nova
      if (session.receivedFinal || session.state === 'ending') return;
      session.error = 'timeout';
      this.showError('Não ouvi uma frase completa. Toque em Falar e tente de novo, ou dite pelo teclado no campo abaixo.');
      this.requestStop(session, 'timeout');
    }, LISTEN_TIMEOUT_MS);
    return true;
  }

  isCurrentSession(id) {
    return this.activeSession?.id === id;
  }

  handleRecognitionStart(id) {
    if (!this.isCurrentSession(id)) return;
    const session = this.activeSession;
    if (session.state === 'ending') return;
    session.state = 'listening';
    this.syncState();
    this.updateModalStatus('Estou te ouvindo', 'Fale uma frase completa, por exemplo: “gastei cinquenta reais no mercado ontem”.', 'listening');
  }

  handleRecognitionResult(id, event) {
    if (!this.isCurrentSession(id)) return;
    const session = this.activeSession;
    if (session.state === 'ending' && session.receivedFinal) return;
    let interim = '';
    for (let i = event.resultIndex || 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) {
        const alternatives = Array.from(result).map((alt) => ({ transcript: alt.transcript, confidence: alt.confidence }));
        session.receivedFinal = true;
        session.speechDetected = true;
        clearTimeout(session.listenTimeout);
        // Sem stop() redundante após o resultado final: com continuous=false o
        // próprio navegador encerra e emite onend. Chamar stop aqui gerava
        // aborted/onend tardios que derrubavam a segunda escuta no iPhone.
        session.state = 'ending';
        session.stopReason = 'final';
        this.syncState();
        this.armEndSafety(session);
        const best = chooseBestVoiceAlternative(alternatives, {
          categories: window.appState?.categories || [],
          hint: session.type
        });
        if (best) this.showInterpretation(best.interpretation, best.transcript);
        return;
      }
      interim += result[0]?.transcript || '';
    }
    if (interim.trim()) {
      session.speechDetected = true;
      this.setTranscript(interim.trim());
      this.updateModalStatus('Estou te ouvindo', 'Continue falando…', 'listening');
    }
  }

  isEarlyFailure(session) {
    if (!this.isModalOpen || session.receivedFinal || session.speechDetected) return false;
    if (['close', 'manual', 'timeout', 'final'].includes(session.stopReason)) return false;
    if (session.attempt >= MAX_EARLY_RETRIES) return false;
    if (Date.now() - session.startedAt >= EARLY_END_MS) return false;
    return !session.error || session.error === 'aborted' || session.error === 'no-speech';
  }

  handleRecognitionError(id, event) {
    if (!this.isCurrentSession(id)) return;
    const session = this.activeSession;
    clearTimeout(session.listenTimeout);
    session.error = event.error || 'unknown';
    session.state = 'ending';
    if (!session.stopReason) session.stopReason = 'error';
    this.syncState();
    this.armEndSafety(session);

    if (session.receivedFinal || session.stopReason === 'close' || session.stopReason === 'manual') return;
    if (this.isEarlyFailure(session)) {
      // Fechou logo ao abrir: mantém o modal em preparação; o onend agenda a
      // nova tentativa automática. Não mostra “microfone parado” como final.
      this.updateModalStatus(
        'Preparando microfone…',
        'O microfone encerrou ao abrir. Vou iniciar a escuta de novo automaticamente.',
        'processing'
      );
      return;
    }
    this.showError(this.getErrorMessage(session.error));
  }

  handleRecognitionEnd(id) {
    if (!this.isCurrentSession(id)) return; // onend tardio de sessão antiga
    this.finishSession(this.activeSession);
  }

  armEndSafety(session, delayMs = END_SAFETY_MS) {
    clearTimeout(session.endSafetyTimeout);
    session.endSafetyTimeout = setTimeout(() => {
      if (this.activeSession?.id !== session.id) return;
      // onend nunca veio: libera a sessão para o botão nunca ficar morto.
      // Eventos tardios desta sessão serão ignorados pelo id.
      this.finishSession(session, { forced: true });
    }, delayMs);
  }

  finishSession(session, { forced = false } = {}) {
    if (!session || this.activeSession?.id !== session.id) return;
    clearTimeout(session.listenTimeout);
    clearTimeout(session.endSafetyTimeout);
    const earlyFailure = this.isEarlyFailure(session);
    this.activeSession = null;
    this.lastEndedAt = Date.now();

    if (!this.isModalOpen) {
      this.pendingStart = null;
      clearTimeout(this.cooldownTimer);
      this.cooldownTimer = null;
      this.syncState();
      return;
    }

    if (this.pendingStart) {
      const pending = this.pendingStart;
      if (earlyFailure && !pending.attempt) pending.attempt = session.attempt + 1;
      this.syncState();
      this.updateModalStatus(
        'Preparando microfone…',
        'Vou começar a ouvir assim que o microfone liberar, sem você precisar tocar de novo.',
        'processing'
      );
      this.schedulePendingStart(COOLDOWN_MS);
      return;
    }

    if (earlyFailure) {
      this.pendingStart = { type: session.type, attempt: session.attempt + 1 };
      this.syncState();
      this.updateModalStatus(
        'Preparando microfone…',
        'O microfone encerrou ao abrir. Vou iniciar a escuta de novo automaticamente.',
        'processing'
      );
      this.schedulePendingStart(EARLY_RETRY_DELAY_MS);
      return;
    }

    this.syncState();
    const intentional = ['close', 'manual', 'final'].includes(session.stopReason);
    if (!session.receivedFinal && !session.error && !intentional && !this.openTimer) {
      this.updateModalStatus('Microfone parado', 'Toque em Falar para tentar de novo ou dite a frase pelo teclado.', 'error');
    } else {
      this.syncVoiceButton();
    }
    void forced;
  }

  requestStop(session, reason) {
    if (!session || this.activeSession?.id !== session.id || session.stopRequested) return;
    session.stopRequested = true;
    session.stopReason = reason;
    session.state = 'ending';
    clearTimeout(session.listenTimeout);
    this.syncState();
    if (reason !== 'final') {
      try { session.recognition.stop(); } catch {}
    }
    this.armEndSafety(session);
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
    this.pendingStart = null;
    clearTimeout(this.cooldownTimer);
    this.cooldownTimer = null;
    if (this.activeSession && !this.activeSession.receivedFinal) {
      this.requestStop(this.activeSession, 'manual');
    }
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
    const seq = ++this.interpretationSeq;
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => {
      if (seq !== this.interpretationSeq) return;
      this.openTimer = null;
      this.isProcessingCommand = true;
      this.closeModal();
      this.openInterpretation(interpretation)
        .catch((error) => {
          console.error('Erro ao abrir formulário da voz:', error);
          window.Snackbar?.show?.('Entendi a frase, mas não consegui abrir o formulário. Tente novamente.', 'error');
        })
        .finally(() => { this.isProcessingCommand = false; });
    }, 1000);
    this.syncVoiceButton();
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
    this.modalSeq += 1;
    clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.cancelPendingInterpretation();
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
    // Se a sessão anterior ainda está encerrando, startListening enfileira e o
    // modal fica em “Preparando microfone…” até a nova escuta começar sozinha.
    this.startListening(this.currentType);
    return true;
  }

  closeModal() {
    if (!this.isModalOpen) return;
    const seq = ++this.modalSeq;
    this.isModalOpen = false;
    this.pendingStart = null;
    clearTimeout(this.cooldownTimer);
    this.cooldownTimer = null;
    this.cancelPendingInterpretation();
    if (this.activeSession && !this.activeSession.receivedFinal) {
      this.requestStop(this.activeSession, 'close');
    } else if (this.activeSession) {
      // Resultado final já recebido: não chamar stop redundante; só aguardar onend.
      this.activeSession.state = 'ending';
      this.armEndSafety(this.activeSession);
    }
    this.syncState();
    const modal = document.getElementById('voice-modal');
    const content = modal?.querySelector('.voice-content');
    if (modal && content) {
      content.style.transform = 'scale(0.95)';
      content.style.opacity = '0';
      modal.setAttribute('aria-hidden', 'true');
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => {
        if (seq !== this.modalSeq || this.isModalOpen) return; // reabriu rápido: não esconde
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
        processing: 'Preparando microfone…',
        success: 'Frase entendida',
        error: 'Microfone parado — tente de novo ou dite pelo teclado'
      }[status] || 'Pronto';
    }
    this.syncVoiceButton();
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
  destroy() {
    this.pendingStart = null;
    clearTimeout(this.cooldownTimer);
    this.closeModal();
    this.removeGlobalEvents();
  }
}

function getOrCreateVoiceSystem() {
  if (!(window.voiceSystem instanceof VoiceSystem)) {
    window.voiceSystem = new VoiceSystem();
  }
  return window.voiceSystem;
}

window.openVoiceModal = function openVoiceModal(type = 'transaction') {
  return getOrCreateVoiceSystem().start(type);
};
window.closeVoiceModal = function closeVoiceModal() { window.voiceSystem?.stop(); };
window.startVoiceRecognition = function startVoiceRecognition(type = 'transaction') {
  return getOrCreateVoiceSystem().start(type);
};

export { VoiceSystem };
