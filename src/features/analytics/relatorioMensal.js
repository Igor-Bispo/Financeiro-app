// Relatório mensal: funções puras, sem DOM e sem rede.
// Usam os campos reais das transações do app (tipo, valor, categoriaId,
// dataEfetivacao/dataLancamento/data/date/createdAt).

export function dataDaTransacao(t) {
  const v = t?.dataEfetivacao || t?.dataLancamento || t?.data || t?.date || t?.createdAt;
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === 'number') {
    const d = new Date(v < 1e12 ? v * 1000 : v);
    return isNaN(d.getTime()) ? null : d;
  }
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  return null;
}

export function chaveMes(ano, mes) {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

export function transacoesDoMes(transacoes, ano, mes) {
  return (Array.isArray(transacoes) ? transacoes : []).filter((t) => {
    const d = dataDaTransacao(t);
    return d && d.getFullYear() === ano && d.getMonth() + 1 === mes;
  });
}

// Valor pode vir número ou texto pt-BR ("1.234,56"): parseFloat puro
// lia 1.234 e encolhia o lançamento. Tipo explícito manda; sem tipo,
// o sinal decide (mesma regra do Dashboard e do Saldo Livre).
export function parseValorTx(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let x = String(v ?? '').trim().replace(/[^0-9,.-]/g, '');
  x = x.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const n = parseFloat(x);
  return Number.isFinite(n) ? n : 0;
}
export const ehReceitaTx = (t) => {
  const tipo = t?.tipo || t?.type;
  if (tipo === 'receita') return true;
  if (tipo === 'despesa') return false;
  return parseValorTx(t?.valor ?? t?.amount) > 0;
};
const valor = (t) => Math.abs(parseValorTx(t?.valor ?? t?.amount));

export function resumoMes(transacoes, categorias, ano, mes) {
  const doMes = transacoesDoMes(transacoes, ano, mes);
  const receitas = doMes.filter(ehReceitaTx).reduce((s, t) => s + valor(t), 0);
  const despesasLista = doMes.filter((t) => !ehReceitaTx(t));
  const despesas = despesasLista.reduce((s, t) => s + valor(t), 0);

  const nomeCategoria = (id) =>
    (Array.isArray(categorias) ? categorias : []).find((c) => c.id === id)?.nome || 'Sem categoria';

  const porCat = new Map();
  for (const t of despesasLista) {
    const nome = nomeCategoria(t.categoriaId);
    porCat.set(nome, (porCat.get(nome) || 0) + valor(t));
  }
  const despesasPorCategoria = [...porCat.entries()]
    .map(([categoria, total]) => ({
      categoria,
      total,
      percentual: despesas > 0 ? (total / despesas) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const maiorDespesa = despesasLista.length
    ? despesasLista.reduce((maior, t) => (valor(t) > valor(maior) ? t : maior))
    : null;

  return {
    ano,
    mes,
    quantidade: doMes.length,
    receitas,
    despesas,
    saldo: receitas - despesas,
    despesasPorCategoria,
    maiorDespesa: maiorDespesa
      ? { descricao: maiorDespesa.descricao || '', valor: valor(maiorDespesa) }
      : null,
    transacoes: doMes,
  };
}

const campoCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function csvDoMes(resumo, categorias) {
  const nomeCategoria = (id) =>
    (Array.isArray(categorias) ? categorias : []).find((c) => c.id === id)?.nome || 'Sem categoria';
  const linhas = [
    `Relatório mensal;${chaveMes(resumo.ano, resumo.mes)}`,
    `Receitas;${resumo.receitas.toFixed(2).replace('.', ',')}`,
    `Despesas;${resumo.despesas.toFixed(2).replace('.', ',')}`,
    `Saldo;${resumo.saldo.toFixed(2).replace('.', ',')}`,
    '',
    'Data;Descrição;Categoria;Tipo;Valor',
    ...resumo.transacoes
      .slice()
      .sort((a, b) => (dataDaTransacao(a) || 0) - (dataDaTransacao(b) || 0))
      .map((t) => {
        const d = dataDaTransacao(t);
        const data = d
          ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
          : '';
        const sinal = ehReceitaTx(t) ? '' : '-';
        return [
          data,
          campoCsv(t.descricao || ''),
          campoCsv(nomeCategoria(t.categoriaId)),
          ehReceitaTx(t) ? 'Receita' : 'Despesa',
          `${sinal}${valor(t).toFixed(2).replace('.', ',')}`,
        ].join(';');
      }),
  ];
  return '\uFEFF' + linhas.join('\n');
}

export function formatarReais(n) {
  return (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
