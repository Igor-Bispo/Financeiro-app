// Forma de pagamento da despesa (2026-12-27): à vista, parcelada,
// recorrente e foto/PDF marcam como pagou e, no crédito, qual cartão
// — é isso que faz a compra à vista no cartão entrar na fatura certa
// (antes só parcela entrava, como estimado sem vínculo).
import { lerCartoes } from './cartoes.js';

export const FORMAS_PAGAMENTO = [
  ['', 'Não informar'],
  ['pix', 'Pix'],
  ['dinheiro', 'Dinheiro'],
  ['cartao-debito', 'Cartão de débito'],
  ['cartao-credito', 'Cartão de crédito'],
  ['boleto', 'Boleto'],
  ['transferencia', 'Transferência'],
];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export function formaPagamentoInicial(dados = {}) {
  if (dados.formaPagamento) return dados.formaPagamento;
  if (dados.parcelaGrupoId || Number(dados.parcelasTotal) > 1 || dados.cartaoId) {
    return 'cartao-credito';
  }
  return '';
}

// HTML dos dois selects. prefixo evita id duplicado entre telas.
export function formaPagamentoHtml({ prefixo = 'fp', forma = '', cartaoId = '', budgetId, classeLabel = '', classeInput = 'u-input w-full' } = {}) {
  const cartoes = lerCartoes(budgetId || window?.appState?.currentBudget?.id || 'padrao');
  const opcoesForma = FORMAS_PAGAMENTO.map(([v, rotulo]) =>
    `<option value="${v}" ${forma === v ? 'selected' : ''}>${rotulo}</option>`).join('');
  const opcoesCartao = [
    '<option value="">Cartão não informado (entra como estimado)</option>',
    ...cartoes.map((c) =>
      `<option value="${esc(c.id)}" ${String(cartaoId || '') === String(c.id) ? 'selected' : ''}>💳 ${esc(c.nome)}</option>`),
  ].join('');
  return `
  <div data-fp-bloco>
    <label class="${classeLabel}" for="${prefixo}-forma">Forma de pagamento</label>
    <select id="${prefixo}-forma" name="formaPagamento" class="${classeInput}">${opcoesForma}</select>
  </div>
  <div data-fp-cartao-bloco hidden>
    <label class="${classeLabel}" for="${prefixo}-cartao">Qual cartão?</label>
    <select id="${prefixo}-cartao" name="cartaoId" class="${classeInput}">${opcoesCartao}</select>
    ${cartoes.length ? '' : '<div class="mt-1 text-xs text-gray-500">Nenhum cartão cadastrado: cadastre em Configurações → Cartões para a fatura fechar no cartão certo.</div>'}
  </div>`;
}

// Mostra/esconde conforme tipo e modo. Parcelada é sempre crédito.
export function atualizarFormaPagamento(root, { prefixo = 'fp', tipo = 'despesa', modo = 'avista' } = {}) {
  const bloco = root?.querySelector('[data-fp-bloco]');
  const blocoCartao = root?.querySelector('[data-fp-cartao-bloco]');
  const formaEl = root?.querySelector(`#${prefixo}-forma`);
  if (!bloco || !formaEl) return;
  const ehDespesa = tipo !== 'receita';
  bloco.hidden = !ehDespesa;
  if (modo === 'parcelada') formaEl.value = 'cartao-credito';
  formaEl.disabled = modo === 'parcelada';
  if (blocoCartao) {
    blocoCartao.hidden = !(ehDespesa && formaEl.value === 'cartao-credito');
  }
}

export function ligarFormaPagamento(root, opcoes = {}) {
  const formaEl = root?.querySelector(`#${opcoes.prefixo || 'fp'}-forma`);
  formaEl?.addEventListener('change', () => atualizarFormaPagamento(root, {
    ...opcoes,
    tipo: opcoes.tipoAtual ? opcoes.tipoAtual() : opcoes.tipo,
    modo: opcoes.modoAtual ? opcoes.modoAtual() : opcoes.modo,
  }));
  atualizarFormaPagamento(root, opcoes);
}

// Payload limpo: receita não tem forma; cartão só no crédito.
export function dadosFormaPagamento(forma, cartaoId, tipo = 'despesa', modo = 'avista') {
  if (tipo === 'receita') return { formaPagamento: null, cartaoId: null };
  const f = modo === 'parcelada' ? 'cartao-credito' : (forma || null);
  return {
    formaPagamento: f,
    cartaoId: f === 'cartao-credito' ? (cartaoId || null) : null,
  };
}
