// Busca de lançamentos (todos os meses), parcelas de cartão, metas de
// economia e backup automático diário. Sem duplicar o que já existe:
// a busca da aba Transações só olhava o mês atual, parcelas só existiam
// via recorrentes e o backup era só manual (BackupService).
// Funções puras aqui; quem grava lançamento continua sendo o fluxo
// normal (addTransactionWithNotifications).

import { normalizarTexto, dataTx, fmtReais } from '../melhorias/melhorias.js';
import { parseValor as parseValorTx } from '../saldo-livre/saldoLivre.js';
import { lerSincronizado, salvarSincronizado } from '../sync-orcamento/syncOrcamento.js';

export { fmtReais };

// ---------- 1) Busca em todos os meses ----------
// Casa descrição, categoria, valor (452,50 / 452.50 / 452), data
// (25/12/2026, 12/2026) e tipo. Vários termos = todos precisam casar.
export function buscarLancamentos(termo, transacoes = [], categorias = []) {
  const termos = normalizarTexto(termo).split(' ').filter(Boolean);
  const lista = [...(transacoes || [])];
  if (!termos.length) return lista;
  const nomeCat = (id) => (categorias || []).find((c) => c.id === id)?.nome || '';
  const casa = (t) => {
    const d = dataTx(t);
    const valor = Math.abs(parseValorTx(t?.valor));
    const campos = [
      normalizarTexto(t?.descricao),
      normalizarTexto(nomeCat(t?.categoriaId)),
      normalizarTexto(t?.tipo),
      valor.toFixed(2).replace('.', ','),
      valor.toFixed(2),
      String(Math.round(valor)),
      d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '',
      d ? `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '',
      t?.anexoNome ? normalizarTexto(t.anexoNome) : '',
    ].join(' ');
    return termos.every((tk) => campos.includes(tk));
  };
  return lista.filter(casa).sort((a, b) => (dataTx(b) || 0) - (dataTx(a) || 0));
}

export function resumoBusca(resultados = []) {
  const receitas = resultados.filter((t) => t.tipo === 'receita')
    .reduce((s, t) => s + Math.abs(parseValorTx(t.valor)), 0);
  const despesas = resultados.filter((t) => t.tipo !== 'receita')
    .reduce((s, t) => s + Math.abs(parseValorTx(t.valor)), 0);
  return { quantidade: resultados.length, receitas, despesas, saldo: receitas - despesas };
}

// ---------- 2) Parcelas de cartão ----------
// A transação pergunta quantas vezes e se o valor digitado é o TOTAL
// da compra ou o valor de CADA parcela (igual à recorrente).
export function resumoValorParcelas(valorInformado, totalParcelas, tipoValor = 'total') {
  const n = Math.min(24, Math.max(1, parseInt(totalParcelas, 10) || 1));
  const valor = Math.max(0, parseFloat(valorInformado) || 0);
  const valorTotal = n > 1 && tipoValor === 'parcela'
    ? Math.round(valor * n * 100) / 100
    : Math.round(valor * 100) / 100;
  return {
    quantidade: n,
    tipoValor: tipoValor === 'parcela' ? 'parcela' : 'total',
    valorInformado: valor,
    valorTotal,
    valorParcela: n > 0 ? valorTotal / n : valorTotal,
  };
}

// Valor informado aqui é o TOTAL da compra; gera N lançamentos mensais
// com centavos fechando no total (última parcela absorve a diferença).
export function gerarParcelasCartao(base, totalParcelas) {
  const n = Math.min(24, Math.max(1, parseInt(totalParcelas, 10) || 1));
  const total = Math.round((parseFloat(base?.valor) || 0) * 100);
  if (n === 1 || total <= 0) return [{ ...base }];
  const inicio = dataTx(base) || new Date();
  const porParcela = Math.floor(total / n);
  const grupo = `cartao-${Date.now()}`;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(inicio.getFullYear(), inicio.getMonth() + i,
      Math.min(inicio.getDate(), new Date(inicio.getFullYear(), inicio.getMonth()+i+1, 0).getDate()), 12);
    const centavos = i === n - 1 ? total - porParcela * (n - 1) : porParcela;
    const { dataEfetivacao, dataLancamento, vencimento, dataVencimento, ...baseLimpa } = base;
    return {
      ...baseLimpa,
      descricao: `${base.descricao} (${i + 1}/${n})`,
      valor: centavos / 100,
      data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      // O app agrupa por mês usando createdAt: sem isto todas as
      // parcelas caíam no mês da compra, de uma vez.
      createdAt: d,
      parcelaAtual: i + 1,
      parcelasTotal: n,
      parcelaGrupoId: grupo,
      formaPagamento: 'cartao-credito',
    };
  });
}

// Parcelas de cartão que vencem/caem num mês, para a aba Compromissos
// mostrar quanto a pessoa tem a pagar naquele mês. Parcela gerada por
// uma recorrente fica de fora: ela já aparece na lista de recorrentes,
// então contar de novo duplicaria o total.
export function parcelasCartaoDoMes(transacoes = [], ano, mes) {
  const agora = new Date();
  const a = Number(ano) || agora.getFullYear();
  const m = Number(mes) || agora.getMonth() + 1;
  return (transacoes || [])
    .filter((t) => t && !t.recorrenteId && t.tipo !== 'receita')
    .filter((t) => Number(t.parcelasTotal) > 1)
    .filter((t) => t.parcelaGrupoId || t.formaPagamento === 'cartao-credito')
    .filter((t) => {
      const d = dataTx(t);
      return d && d.getFullYear() === a && d.getMonth() + 1 === m;
    })
    .sort((x, y) => (dataTx(x) || 0) - (dataTx(y) || 0) ||
      String(x.descricao || '').localeCompare(String(y.descricao || '')));
}

export function resumoParcelasCartaoDoMes(transacoes = [], ano, mes) {
  const parcelas = parcelasCartaoDoMes(transacoes, ano, mes);
  return {
    parcelas,
    quantidade: parcelas.length,
    total: parcelas.reduce((s, t) => s + Math.abs(parseValorTx(t.valor)), 0),
  };
}

// ---------- 3) Metas de economia ----------
// Sincronizadas por orçamento no Firestore (metasSync, regra de
// membro já existente): nome, alvo, guardado e prazo opcional.
export function validarMeta(meta) {
  if (!String(meta?.nome || '').trim()) return 'Dê um nome para a meta.';
  if (!(parseFloat(meta?.alvo) > 0)) return 'Informe quanto quer juntar (maior que zero).';
  if (parseFloat(meta?.guardado) < 0) return 'O valor guardado não pode ser negativo.';
  return null;
}

export function progressoMeta(meta, hoje = new Date()) {
  const alvo = parseFloat(meta?.alvo) || 0;
  const guardado = Math.max(0, parseFloat(meta?.guardado) || 0);
  const percentual = alvo > 0 ? Math.min(100, (guardado / alvo) * 100) : 0;
  const falta = Math.max(0, alvo - guardado);
  let porMes = null;
  if (meta?.prazo && falta > 0) {
    const p = dataTx({ data: meta.prazo });
    if (p && p > hoje) {
      const meses = Math.max(1, Math.ceil((p - hoje) / (30.44 * 86400000)));
      porMes = falta / meses;
    }
  }
  return { alvo, guardado, falta, percentual, concluida: alvo > 0 && guardado >= alvo, porMes };
}

const chaveMetas = (budgetId) => `servo-metas-${budgetId || 'padrao'}`;

function lerMetasLocal(budgetId) {
  try {
    const arr = JSON.parse(localStorage.getItem(chaveMetas(budgetId)) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function salvarMetasLocal(budgetId, metas) {
  try { localStorage.setItem(chaveMetas(budgetId), JSON.stringify(metas || [])); } catch {}
}

// Sincronizado por orçamento (metasSync no documento do orçamento);
// localStorage é cache/migração. Todos os membros veem a mesma lista.
export function lerMetas(budgetId) {
  return lerSincronizado(budgetId, 'metasSync', lerMetasLocal);
}
export function salvarMetas(budgetId, metas) {
  return salvarSincronizado(budgetId, 'metasSync', metas || [], salvarMetasLocal);
}
export { lerMetasLocal, salvarMetasLocal };

// ---------- 4) Backup automático diário ----------
// Um snapshot por dia no próprio aparelho (o manual continua igual).
// Anexo embutido sai do snapshot para não estourar o espaço local.
export function deveFazerBackupAutomatico(ultimoISO, hoje = new Date()) {
  if (!ultimoISO) return true;
  const ultimo = new Date(ultimoISO);
  if (isNaN(ultimo.getTime())) return true;
  return ultimo.toDateString() !== hoje.toDateString();
}

export function montarSnapshotBackup(estado = {}, agora = new Date()) {
  const semAnexo = (t) => {
    if (!t || !t.anexoDados) return t;
    const { anexoDados, ...resto } = t;
    return { ...resto, anexoOmitidoNoBackupAutomatico: true };
  };
  return {
    automatico: true,
    geradoEm: agora.toISOString(),
    transactions: (estado.transactions || []).map(semAnexo),
    categories: estado.categories || [],
    budgets: estado.budgets || [],
    recorrentes: estado.recorrentes || [],
  };
}

export const CHAVE_BACKUP_AUTO = 'servo-backup-automatico';
export const CHAVE_BACKUP_AUTO_DATA = 'servo-backup-automatico-data';
