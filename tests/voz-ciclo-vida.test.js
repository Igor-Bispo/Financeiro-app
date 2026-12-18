import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VoiceSystem } from '../src/js/ui/VoiceSystem.js';

class FakeRecognition {
  static instances = [];

  constructor() {
    this.lang = '';
    this.continuous = true;
    this.interimResults = false;
    this.maxAlternatives = 1;
    this.startCalls = 0;
    this.stopCalls = 0;
    FakeRecognition.instances.push(this);
  }

  start() { this.startCalls += 1; }
  stop() { this.stopCalls += 1; }
  emitStart() { this.onstart?.(); }
  emitEnd() { this.onend?.(); }
  emitError(error) { this.onerror?.({ error }); }
  emitFinal(transcript) {
    const alternative = [{ transcript, confidence: 0.95 }];
    alternative.isFinal = true;
    this.onresult?.({ resultIndex: 0, results: [alternative] });
  }
  emitInterim(transcript) {
    const alternative = [{ transcript, confidence: 0.5 }];
    alternative.isFinal = false;
    this.onresult?.({ resultIndex: 0, results: [alternative] });
  }
}

function mountModal() {
  document.body.innerHTML = `
    <div id="voice-modal" aria-hidden="true">
      <div class="voice-content"><div>
        <h3>Fale naturalmente</h3>
        <p>Descrição</p>
        <div class="voice-status"><p>Pronto</p></div>
        <div id="voice-transcript" class="hidden"></div>
        <div id="voice-summary" class="hidden"></div>
        <textarea id="voice-manual-input"></textarea>
        <button id="voice-listen-button" type="button">Falar</button>
        <button id="voice-manual-submit" type="button">Interpretar frase</button>
        <button id="close-voice-modal" type="button">Cancelar</button>
      </div></div>
    </div>`;
}

const title = () => document.querySelector('#voice-modal h3')?.textContent;
const status = () => document.querySelector('#voice-modal .voice-status p')?.textContent;
const button = () => document.getElementById('voice-listen-button');

describe('ciclo de vida do reconhecimento de voz', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 21, 35, 0));
    FakeRecognition.instances = [];
    window.SpeechRecognition = FakeRecognition;
    delete window.webkitSpeechRecognition;
    window.appState = {
      categories: [{ id: 'alim', nome: 'Alimentação', tipo: 'despesa' }],
      transactions: []
    };
    mountModal();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('segunda abertura espera o onend antigo, ignora eventos tardios e ouve sem outro toque', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    first.emitFinal('gastei cinquenta reais no mercado ontem');
    expect(first.stopCalls).toBe(0); // sem stop redundante após o final

    // Fecha e reabre antes de a sessão anterior emitir onend.
    system.closeModal();
    system.start('transaction');
    expect(FakeRecognition.instances).toHaveLength(1); // nenhuma sessão concorrente
    expect(title()).toContain('Preparando microfone');
    expect(status()).not.toContain('Microfone parado');
    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain('Preparando');

    // Eventos tardios da sessão antiga não derrubam a intenção enfileirada.
    first.emitError('aborted');
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(title()).toContain('Preparando microfone');

    first.emitEnd();
    expect(FakeRecognition.instances).toHaveLength(1); // cooldown curto
    vi.advanceTimersByTime(250);
    expect(FakeRecognition.instances).toHaveLength(2);
    const second = FakeRecognition.instances[1];
    expect(second.startCalls).toBe(1);

    // onend/aborted repetidos da primeira sessão não param a segunda.
    second.emitStart();
    first.emitEnd();
    first.emitError('aborted');
    expect(system.isListening).toBe(true);
    expect(title()).toContain('Estou te ouvindo');
    second.emitFinal('gastei vinte reais no mercado');
    expect(document.getElementById('voice-summary').textContent).toContain('Entendi');
  });

  it('modal reaberto encerra logo ao abrir: tenta de novo sozinho sem mostrar microfone parado', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    first.emitFinal('gastei cinquenta reais no mercado');
    first.emitEnd();
    system.closeModal();

    vi.advanceTimersByTime(1000); // formulário abriria/fecharia nesse meio tempo
    system.start('transaction');
    const second = FakeRecognition.instances[1];
    second.emitStart();
    vi.advanceTimersByTime(120);
    second.emitError('aborted'); // encerra antes de Igor conseguir falar
    expect(title()).toContain('Preparando microfone');
    expect(status()).not.toContain('Microfone parado');
    second.emitEnd();
    expect(title()).toContain('Preparando microfone');

    vi.advanceTimersByTime(400);
    expect(FakeRecognition.instances).toHaveLength(3); // nova tentativa automática
    const third = FakeRecognition.instances[2];
    third.emitStart();
    expect(system.isListening).toBe(true);
    expect(title()).toContain('Estou te ouvindo');
    third.emitFinal('paguei trinta reais no mercado');
    expect(document.getElementById('voice-summary').textContent).toContain('Entendi');
  });

  it('end imediato sem erro e no-speech imediato também reabrem a escuta automaticamente', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    vi.advanceTimersByTime(80);
    first.emitEnd(); // fechou logo ao abrir, sem erro
    expect(title()).toContain('Preparando microfone');
    vi.advanceTimersByTime(400);
    const second = FakeRecognition.instances[1];
    second.emitStart();
    vi.advanceTimersByTime(80);
    second.emitError('no-speech');
    second.emitEnd();
    expect(title()).toContain('Preparando microfone');
    vi.advanceTimersByTime(400);
    const third = FakeRecognition.instances[2];
    third.emitStart();
    expect(system.isListening).toBe(true);
  });

  it('aborted/no-speech tardios permitem terceira tentativa pelo botão', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    vi.advanceTimersByTime(3000); // silêncio real, não fechamento ao abrir
    first.emitError('no-speech');
    first.emitEnd();
    expect(button().disabled).toBe(false);
    expect(button().textContent).toBe('Falar');

    vi.advanceTimersByTime(300);
    button().click();
    const second = FakeRecognition.instances[1];
    second.emitStart();
    vi.advanceTimersByTime(3000);
    second.emitError('aborted');
    second.emitEnd();
    expect(button().disabled).toBe(false);

    vi.advanceTimersByTime(300);
    button().click();
    const third = FakeRecognition.instances[2];
    third.emitStart();
    expect(system.isListening).toBe(true);
    third.emitFinal('gastei dez reais no mercado');
    expect(document.getElementById('voice-summary').textContent).toContain('Entendi');
  });

  it('toque duplicado enquanto inicia/ouvindo não cria sessões concorrentes', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    system.startListening('transaction');
    button().click();
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(button().disabled).toBe(true);
    FakeRecognition.instances[0].emitStart();
    system.startListening('transaction');
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(button().textContent).toContain('Ouvindo');
  });

  it('timeout antigo não mata a sessão nova', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    vi.advanceTimersByTime(1000);
    first.emitFinal('gastei cinquenta reais no mercado');
    first.emitEnd();
    system.closeModal();
    vi.advanceTimersByTime(1000);
    system.start('transaction');
    const second = FakeRecognition.instances[1];
    second.emitStart();
    // Avança além dos 15s contados do início da primeira sessão, mas ainda
    // dentro dos 15s da segunda: só o timeout da segunda pode encerrá-la.
    vi.advanceTimersByTime(13500);
    expect(system.isListening).toBe(true);
    expect(second.stopCalls).toBe(0);
    second.emitInterim('gastei');
    expect(system.isListening).toBe(true);
  });

  it('se onend nunca vier, destrava sozinho e inicia a escuta enfileirada', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    first.emitFinal('gastei cinquenta reais no mercado');
    system.closeModal();
    system.start('transaction'); // enfileira enquanto a anterior “encerra”
    expect(FakeRecognition.instances).toHaveLength(1);
    vi.advanceTimersByTime(1800); // segurança: sem onend, libera
    vi.advanceTimersByTime(250); // cooldown
    expect(FakeRecognition.instances).toHaveLength(2);
    FakeRecognition.instances[1].emitStart();
    expect(system.isListening).toBe(true);
    // onend tardio da primeira, depois do destravamento, é ignorado.
    first.emitEnd();
    expect(system.isListening).toBe(true);
  });

  it('fechar e reabrir rápido não deixa o timer antigo esconder o modal novo', () => {
    const system = new VoiceSystem();
    system.start('transaction');
    const first = FakeRecognition.instances[0];
    first.emitStart();
    system.closeModal();
    system.start('transaction'); // reabre dentro dos 250ms de esconder
    vi.advanceTimersByTime(300);
    expect(document.getElementById('voice-modal').style.display).toBe('flex');
    expect(system.isModalOpen).toBe(true);
  });
});
