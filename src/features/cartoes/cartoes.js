// Fatura sob controle (2026-12-27): motor puro, sem DOM e sem gravar
// lançamento. Cadastro de cartão fica no aparelho, por orçamento
// (localStorage, igual às metas), para não mexer nas regras do
// Firestore. A fatura é só LEITURA dos lançamentos que já existem:
// nada aqui cria despesa nem mexe no saldo.
//
// Como o app marca compra de cartão hoje: parcelada nasce com
// formaPagamento 'cartao-credito', parcelaGrupoId e parcelaAtual/
// parcelasTotal (busca-metas). Não existe vínculo lançamento→cartão
// cadastrado; se um dia houver cartaoId/cartao, ele é usado. Sem
// vínculo, parcela de cartão entra como COMPROMETIDO ESTIMADO e a
// tela rotula assim — nunca inventamos de qual cartão ela é.
// Compra à vista no cartão não tem marcação no app, então não entra
// na fatura estimada (a tela avisa).
//
// Ciclo: fecha no dia de fechamento (com clamp: dia 31 em fevereiro
// fecha dia 28/29). Compra ATÉ o dia do fechamento (inclusive) cai na
// fatura que fecha; compra no dia seguinte já é da próxima — por isso
// o melhor dia de comprar é o dia logo após o fechamento (ganha o
// ciclo inteiro até vencer). Vencimento é o primeiro dia de
// vencimento DEPOIS do fechamento (fecha dia 25, vence dia 5: vence
// dia 5 do mês seguinte).

import { parseValor, dataEfetiva } from '../saldo-livre/saldoLivre.js';
import { lerSincronizado, salvarSincronizado } from '../sync-orcamento/syncOrcamento.js';

const arredondar = (n) => Math.round((Number(n) || 0) * 100) / 100;
const soDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const diasNoMes = (ano, mes) => new Date(ano, mes, 0).getDate(); // mes 1-12
const clampDia = (dia, ano, mes) =>
  Math.max(1, Math.min(diasNoMes(ano, mes), Math.round(Number(dia) || 1)));
const somarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diffDias = (a, b) => Math.round((soDia(a) - soDia(b)) / 86400000);

// Data do fechamento/vencimento num mês, com clamp para mês curto.
export function dataDoDia(dia, ano, mes) {
  return new Date(ano, mes - 1, clampDia(dia, ano, mes));
}

function deslocarMes(ano, mes, delta) {
  const total = (ano * 12 + (mes - 1)) + delta;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

// Próximo fechamento a partir de hoje (hoje conta: compra hoje ainda
// cai na fatura que fecha hoje) e o fechamento anterior a ele.
export function cicloCartao(cartao, hoje = new Date()) {
  const ref = soDia(hoje instanceof Date && !isNaN(hoje.getTime()) ? hoje : new Date());
  const diaFecha = Math.max(1, Math.min(31, Math.round(Number(cartao?.diaFechamento) || 1)));
  const diaVence = Math.max(1, Math.min(31, Math.round(Number(cartao?.diaVencimento) || 1)));
  let { ano, mes } = { ano: ref.getFullYear(), mes: ref.getMonth() + 1 };
  let proximoFechamento = dataDoDia(diaFecha, ano, mes);
  if (proximoFechamento < ref) {
    ({ ano, mes } = deslocarMes(ano, mes, 1));
    proximoFechamento = dataDoDia(diaFecha, ano, mes);
  }
  const ant = deslocarMes(ano, mes, -1);
  const seg = deslocarMes(ano, mes, 1);
  const fechamentoAnterior = dataDoDia(diaFecha, ant.ano, ant.mes);
  const fechamentoSeguinte = dataDoDia(diaFecha, seg.ano, seg.mes);
  // Vencimento: primeiro dia de vencimento depois do fechamento.
  const vencimentoDe = (fechamento) => {
    let v = dataDoDia(diaVence, fechamento.getFullYear(), fechamento.getMonth() + 1);
    if (v <= fechamento) {
      const p = deslocarMes(fechamento.getFullYear(), fechamento.getMonth() + 1, 1);
      v = dataDoDia(diaVence, p.ano, p.mes);
    }
    return v;
  };
  return {
    hoje: ref,
    diaFechamento: diaFecha,
    diaVencimento: diaVence,
    fechamentoAnterior,
    proximoFechamento,
    fechamentoSeguinte,
    vencimentoAtual: vencimentoDe(proximoFechamento),
    vencimentoProxima: vencimentoDe(fechamentoSeguinte),
    diasParaFechar: diffDias(proximoFechamento, ref),
    // Melhor dia de comprar: o dia logo após o fechamento.
    melhorDiaComprar: somarDias(proximoFechamento, 1),
  };
}

// Lançamento é de cartão? Marcações reais do app + vínculo futuro.
export function ehLancamentoCartao(t) {
  if (!t || t.tipo === 'receita') return false;
  return t.formaPagamento === 'cartao-credito' ||
    Boolean(t.parcelaGrupoId) ||
    Boolean(t.cartaoId) || Boolean(t.cartao) ||
    Number(t.parcelasTotal) > 1;
}

// Vinculado a ESTE cartão (só se o lançamento tiver o campo).
export function vinculadoAoCartao(t, cartao) {
  if (!t || !cartao) return false;
  if (t.cartaoId && cartao.id) return String(t.cartaoId) === String(cartao.id);
  if (t.cartao) {
    const v = String(t.cartao).trim().toLowerCase();
    return v === String(cartao.id || '').toLowerCase() ||
      v === String(cartao.nome || '').trim().toLowerCase();
  }
  return false;
}

const nomeDe = (t) =>
  String(t?.descricao || t?.nome || 'Parcela do cartão').trim() || 'Parcela do cartão';

/**
 * Fatura atual, próxima, comprometido futuro e limite livre real.
 * @param {object} cartao { id, nome, limite, diaFechamento, diaVencimento }
 * @param {Array} transacoes lançamentos do orçamento (todos os meses)
 * @param {Date} [hoje]
 * @param {object} [opcoes] incluirSemVinculo (padrão true): parcelas de
 *   cartão sem vínculo entram como estimado. Com vários cartões a tela
 *   desliga isso por cartão para não contar a mesma parcela em todos,
 *   e mostra o estimado sem vínculo separado.
 */
export function calcularFatura(cartao, transacoes = [], hoje = new Date(), opcoes = {}) {
  const incluirSemVinculo = opcoes.incluirSemVinculo !== false;
  const ciclo = cicloCartao(cartao, hoje);
  const limite = Math.max(0, parseValor(cartao?.limite));

  const itensAtual = [];
  const itensProxima = [];
  const itensAlem = [];
  let estimadoAtual = 0;
  let estimadoFuturo = 0;

  for (const t of (Array.isArray(transacoes) ? transacoes : [])) {
    if (!ehLancamentoCartao(t)) continue;
    const vinculado = vinculadoAoCartao(t, cartao);
    // Vinculado a OUTRO cartão nunca entra neste, nem como estimado.
    if (!vinculado && (t.cartaoId || t.cartao)) continue;
    if (!vinculado && !incluirSemVinculo) continue;
    const d = dataEfetiva(t);
    if (!d) continue;
    const dia = soDia(d);
    const valor = arredondar(Math.abs(parseValor(t.valor ?? t.amount)));
    if (valor <= 0) continue;
    // Até o fechamento anterior: fatura já fechada, não compromete o
    // limite daqui para frente (o app não sabe se foi paga).
    if (dia <= ciclo.fechamentoAnterior) continue;
    const item = {
      nome: nomeDe(t), valor, data: dia,
      parcelaAtual: Number(t.parcelaAtual) || null,
      parcelasTotal: Number(t.parcelasTotal) || null,
      vinculado,
      estimado: !vinculado,
    };
    if (dia <= ciclo.proximoFechamento) {
      itensAtual.push(item);
      if (!vinculado) estimadoAtual += valor;
    } else if (dia <= ciclo.fechamentoSeguinte) {
      itensProxima.push(item);
      if (!vinculado) estimadoFuturo += valor;
    } else {
      itensAlem.push(item);
      if (!vinculado) estimadoFuturo += valor;
    }
  }
  const ordenar = (a, b) => a.data - b.data || b.valor - a.valor;
  itensAtual.sort(ordenar); itensProxima.sort(ordenar); itensAlem.sort(ordenar);
  const soma = (itens) => arredondar(itens.reduce((s, i) => s + i.valor, 0));

  const faturaAtual = soma(itensAtual);
  const proximaFatura = soma(itensProxima);
  const alemDaProxima = soma(itensAlem);
  const comprometidoFuturo = arredondar(proximaFatura + alemDaProxima);
  const totalComprometido = arredondar(faturaAtual + comprometidoFuturo);
  // Limite livre REAL: o que sobra do limite depois da fatura atual E
  // de todas as parcelas futuras já lançadas. Pode ficar negativo.
  const limiteLivre = arredondar(limite - totalComprometido);

  return {
    cartao: {
      id: cartao?.id || null,
      nome: String(cartao?.nome || 'Cartão').trim() || 'Cartão',
      limite,
      diaFechamento: ciclo.diaFechamento,
      diaVencimento: ciclo.diaVencimento,
    },
    ...ciclo,
    faturaAtual, proximaFatura, alemDaProxima,
    comprometidoFuturo, totalComprometido, limiteLivre,
    estourouLimite: limiteLivre < 0,
    percentualLimite: limite > 0
      ? Math.round((totalComprometido / limite) * 1000) / 10 : null,
    itensAtual, itensProxima, itensAlem,
    estimadoAtual: arredondar(estimadoAtual),
    estimadoFuturo: arredondar(estimadoFuturo),
    temEstimado: estimadoAtual + estimadoFuturo > 0,
    avisoFecha: ciclo.diasParaFechar === 0
      ? 'Fecha hoje'
      : ciclo.diasParaFechar === 1
        ? 'Fecha amanhã'
        : `Fecha em ${ciclo.diasParaFechar} dias`,
  };
}

// Parcelas de cartão sem vínculo com nenhum cartão cadastrado, para a
// tela mostrar o estimado separado quando há mais de um cartão (sem
// contar a mesma parcela no limite de todos).
export function comprometidoSemVinculo(cartoes = [], transacoes = [], hoje = new Date()) {
  const lista = (Array.isArray(cartoes) ? cartoes : []).filter(Boolean);
  const semVinculo = (Array.isArray(transacoes) ? transacoes : [])
    .filter((t) => ehLancamentoCartao(t) &&
      !lista.some((c) => vinculadoAoCartao(t, c)));
  // Janela: daqui para frente a partir do fechamento anterior mais
  // antigo entre os cartões (sem cartão, a partir de hoje).
  let desde = soDia(hoje);
  if (lista.length) {
    desde = lista
      .map((c) => cicloCartao(c, hoje).fechamentoAnterior)
      .sort((a, b) => a - b)[0];
  }
  let total = 0;
  let quantidade = 0;
  for (const t of semVinculo) {
    const d = dataEfetiva(t);
    if (!d || soDia(d) <= desde) continue;
    const valor = Math.abs(parseValor(t.valor ?? t.amount));
    if (valor <= 0) continue;
    total += valor;
    quantidade += 1;
  }
  return { total: arredondar(total), quantidade };
}

// "Comprar hoje cai em qual fatura?" Compra hoje cai na fatura atual
// (fecha no próximo fechamento); esperando o melhor dia (dia após o
// fechamento), cai na próxima e ganha dias até vencer.
export function simularCompraCartao(resultado, valorCompra) {
  const valor = Math.max(0, parseValor(valorCompra));
  const novaFaturaAtual = arredondar((resultado?.faturaAtual || 0) + valor);
  const novoLimiteLivre = arredondar((resultado?.limiteLivre || 0) - valor);
  const diasGanhos = resultado?.vencimentoProxima && resultado?.vencimentoAtual
    ? diffDias(resultado.vencimentoProxima, resultado.vencimentoAtual) : 0;
  return {
    valor: arredondar(valor),
    caiNaAtual: true,
    novaFaturaAtual,
    novoLimiteLivre,
    estouraLimite: novoLimiteLivre < 0,
    fechaEmDias: resultado?.diasParaFechar ?? null,
    vencimentoAtual: resultado?.vencimentoAtual || null,
    // Alternativa: esperar o melhor dia de comprar.
    melhorDiaComprar: resultado?.melhorDiaComprar || null,
    proximaComCompra: arredondar((resultado?.proximaFatura || 0) + valor),
    vencimentoProxima: resultado?.vencimentoProxima || null,
    diasGanhosEsperando: diasGanhos,
  };
}

// ---------- Cadastro (sincronizado por orçamento, igual às metas) ----------
export function validarCartao(cartao) {
  if (!String(cartao?.nome || '').trim()) return 'Dê um nome para o cartão.';
  if (!(parseValor(cartao?.limite) > 0)) return 'Informe o limite do cartão (maior que zero).';
  const fecha = Number(cartao?.diaFechamento);
  if (!Number.isInteger(fecha) || fecha < 1 || fecha > 31) {
    return 'Dia de fechamento precisa ser de 1 a 31.';
  }
  const vence = Number(cartao?.diaVencimento);
  if (!Number.isInteger(vence) || vence < 1 || vence > 31) {
    return 'Dia de vencimento precisa ser de 1 a 31.';
  }
  return null;
}

export function normalizarCartao(cartao) {
  return {
    id: String(cartao?.id || `cartao-${Date.now()}`),
    nome: String(cartao?.nome || '').trim(),
    limite: arredondar(parseValor(cartao?.limite)),
    diaFechamento: Math.max(1, Math.min(31, Math.round(Number(cartao?.diaFechamento) || 1))),
    diaVencimento: Math.max(1, Math.min(31, Math.round(Number(cartao?.diaVencimento) || 1))),
  };
}

const chaveCartoes = (budgetId) => `servo-cartoes-${budgetId || 'padrao'}`;

function lerCartoesLocal(budgetId) {
  try {
    const arr = JSON.parse(localStorage.getItem(chaveCartoes(budgetId)) || '[]');
    return Array.isArray(arr) ? arr.map(normalizarCartao).filter((c) => c.nome) : [];
  } catch { return []; }
}
function salvarCartoesLocal(budgetId, cartoes) {
  try { localStorage.setItem(chaveCartoes(budgetId), JSON.stringify(cartoes || [])); } catch {}
}

// Sincronizado por orçamento (cartoesSync no documento do orçamento);
// localStorage é cache/migração. Todos os membros veem os mesmos cartões.
export function lerCartoes(budgetId) {
  return lerSincronizado(budgetId, 'cartoesSync', lerCartoesLocal)
    .map(normalizarCartao).filter((c) => c.nome);
}
export function salvarCartoes(budgetId, cartoes) {
  const lista = (Array.isArray(cartoes) ? cartoes : []).map(normalizarCartao);
  return salvarSincronizado(budgetId, 'cartoesSync', lista, salvarCartoesLocal);
}
export { lerCartoesLocal, salvarCartoesLocal };
