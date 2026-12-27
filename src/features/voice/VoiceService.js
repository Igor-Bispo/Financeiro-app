// Serviço de voz: reconhecimento do aparelho + interpretador local inteligente.
import { VoiceSystem } from '@js/ui/VoiceSystem.js';
import { iaAtiva, iaVozAtiva } from '../ia-local/iaLocal.js';
import {
  interpretVoiceCommand,
  normalizeVoiceText,
  parseNumeroPorExtenso as parseNumeroLocal
} from './voiceInterpreter.js';

export { interpretVoiceCommand };

export function parseNumeroPorExtenso(palavra) {
  return parseNumeroLocal(palavra);
}

export function normalizarTexto(str) {
  return normalizeVoiceText(str);
}

function categoriasAtuais() {
  return Array.isArray(window.appState?.categories) ? window.appState.categories : [];
}

export async function abrirInterpretacao(interpretation) {
  if (interpretation.intent === 'category') {
    await import('@js/showAddCategoryModal.js');
    window.showAddCategoryModal({
      nome: interpretation.nome,
      tipo: interpretation.tipo,
      limite: interpretation.limite
    });
    return interpretation;
  }

  if (interpretation.intent === 'query') {
    const txs = Array.isArray(window.appState?.transactions) ? window.appState.transactions : [];
    const saldo = txs.reduce((total, tx) => total + (tx.tipo === 'receita' ? 1 : -1) * (parseFloat(tx.valor) || 0), 0);
    window.Snackbar?.show?.(`Saldo atual: R$ ${saldo.toFixed(2).replace('.', ',')}`, 'info');
    return interpretation;
  }

  await import('@js/showAddTransactionModal.js');
  window.showAddTransactionModal({
    descricao: interpretation.descricao,
    valor: interpretation.valor,
    tipo: interpretation.tipo,
    categoriaId: interpretation.categoriaId,
    categoriaNovaNome: interpretation.categoriaNovaNome,
    data: interpretation.data
  });
  return interpretation;
}

export async function processTransactionVoice(transcript) {
  const interpretation = interpretVoiceCommand(transcript, {
    categories: categoriasAtuais(),
    hint: 'transaction'
  });
  return abrirInterpretacao(interpretation);
}

export async function processCategoryVoice(transcript) {
  const interpretation = interpretVoiceCommand(transcript, {
    categories: categoriasAtuais(),
    hint: 'category'
  });
  return abrirInterpretacao(interpretation);
}

export function getVoiceSystem() {
  if (!window.voiceSystem) window.voiceSystem = new VoiceSystem();
  return window.voiceSystem;
}

export function openVoiceModal(type = 'transaction') {
  if (!iaAtiva() || !iaVozAtiva()) {
    window.Snackbar?.show?.(
      !iaAtiva()
        ? 'A IA local está desligada neste aparelho. Ligue em Configurações → IA local.'
        : 'A voz está desligada em Configurações → IA local. Você pode escrever a frase em Falar ou escrever.',
      'info');
    return false;
  }
  return getVoiceSystem().start(type);
}

export function closeVoiceModal() {
  window.voiceSystem?.stop();
}

export function startVoiceRecognition(type = 'transaction') {
  return getVoiceSystem().start(type);
}

export async function processVoiceCommand(transcript, type) {
  const system = getVoiceSystem();
  return system.processCommand(transcript, type);
}
