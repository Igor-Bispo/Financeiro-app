// Análise financeira avançada mensal: regras locais, sem rede e sem API externa.
// Usa somente os dados já carregados do orçamento (transações, categorias e recorrentes).
import { dataDaTransacao, resumoMes, formatarReais, parseValorTx, ehReceitaTx } from './relatorioMensal.js';
import { calcularSaldoLivre } from '../saldo-livre/saldoLivre.js';

const valor = (t) => Math.abs(parseValorTx(t?.valor ?? t?.amount));
const pct = (parte, total) => (total > 0 ? (parte / total) * 100 : null);
const variacao = (atual, anterior) => {
  if (!anterior) return atual ? null : 0; // null = sem base de comparação
  return ((atual - anterior) / Math.abs(anterior)) * 100;
};

function mesAnterior(ano, mes) {
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}

export function analiseAvancada(transacoes, categorias, recorrentes, ano, mes, hoje = new Date(), metas = []) {
  const atual = resumoMes(transacoes, categorias, ano, mes);
  const ant = mesAnterior(ano, mes);
  const anterior = resumoMes(transacoes, categorias, ant.ano, ant.mes);

  const diasNoMes = new Date(ano, mes, 0).getDate();
  const ehMesCorrente = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes;
  const ehMesPassado = ano < hoje.getFullYear() || (ano === hoje.getFullYear() && mes < hoje.getMonth() + 1);
  const diasDecorridos = ehMesCorrente ? hoje.getDate() : diasNoMes;
  const diasRestantes = ehMesCorrente ? Math.max(0, diasNoMes - hoje.getDate()) : 0;

  const taxaPoupanca = pct(atual.saldo, atual.receitas);
  const comprometimento = pct(atual.despesas, atual.receitas);

  let situacao = 'sem-dados';
  let situacaoTexto = 'Sem lançamentos neste mês para diagnosticar.';
  if (atual.quantidade > 0) {
    if (atual.receitas === 0 && atual.despesas > 0) {
      situacao = 'critica';
      situacaoTexto = 'Há despesas sem receita registrada no mês. Registre a receita ou reduza os gastos para fechar no azul.';
    } else if (atual.saldo < 0 || (comprometimento ?? 0) > 100) {
      situacao = 'critica';
      situacaoTexto = `Os gastos passaram da receita em ${formatarReais(Math.abs(atual.saldo))}. É preciso cortar ou adiar despesas.`;
    } else if ((taxaPoupanca ?? 0) >= 20) {
      situacao = 'saudavel';
      situacaoTexto = `Você guardou ${taxaPoupanca.toFixed(0)}% da receita do mês, acima da meta de referência de 20%.`;
    } else if ((taxaPoupanca ?? 0) >= 10) {
      situacao = 'atencao';
      situacaoTexto = `Você guardou ${taxaPoupanca.toFixed(0)}% da receita. Está positivo, mas abaixo da meta de referência de 20%.`;
    } else {
      situacao = 'atencao';
      situacaoTexto = `Sobra pouca margem: só ${(taxaPoupanca ?? 0).toFixed(0)}% da receita. Qualquer imprevisto aperta o mês.`;
    }
  }

  // Categorias enriquecidas: % da renda, variação vs mês anterior
  const mapaAnterior = new Map(anterior.despesasPorCategoria.map((c) => [c.categoria, c.total]));
  const categoriasAnalise = atual.despesasPorCategoria.map((c) => ({
    ...c,
    percentualRenda: pct(c.total, atual.receitas),
    totalAnterior: mapaAnterior.get(c.categoria) || 0,
    variacao: variacao(c.total, mapaAnterior.get(c.categoria) || 0),
    diferenca: c.total - (mapaAnterior.get(c.categoria) || 0),
  }));
  const concentracaoTop3 = pct(
    categoriasAnalise.slice(0, 3).reduce((s, c) => s + c.total, 0), atual.despesas);
  const queMaisCresceram = categoriasAnalise
    .filter((c) => c.diferenca > 0)
    .sort((a, b) => b.diferenca - a.diferenca)
    .slice(0, 3);

  // Ritmo do mês a partir do Saldo Livre Real (mesma conta do
  // Dashboard). Antes a projeção extrapolava TODAS as despesas do mês
  // — inclusive parcelas/vencimentos futuros já lançados — pelo ritmo
  // diário, inflando o fechamento; e "pode gastar" dividia por dias
  // diferentes dos do Saldo Livre. Agora: gasto médio só do que já
  // caiu, projeção = livre + meta reservada (guardar não é despesa) e
  // pode-gastar é o livrePorDia do Saldo Livre (0 quando negativo,
  // com o valor a recuperar por dia em recuperarPorDia).
  const saldoLivre = ehMesCorrente
    ? calcularSaldoLivre({ transacoes, recorrentes, metas, ano, mes, hoje }) : null;
  const gastoMedioDia = ehMesCorrente && saldoLivre
    ? saldoLivre.despesasAteHoje / Math.max(1, diasDecorridos)
    : diasDecorridos > 0 ? atual.despesas / diasDecorridos : 0;
  const reservaMeta = saldoLivre
    ? saldoLivre.reservas.filter((r) => r.tipo === 'meta')
      .reduce((x, r) => x + r.valor, 0) : 0;
  const projecaoSaldo = ehMesCorrente && saldoLivre
    ? Math.round((saldoLivre.livre + reservaMeta) * 100) / 100
    : atual.saldo;
  const receitasPrevistas = saldoLivre
    ? saldoLivre.receitasAteHoje + saldoLivre.totalEntradasFuturas
    : atual.receitas;
  const projecaoDespesas = ehMesCorrente && saldoLivre
    ? Math.round((receitasPrevistas - projecaoSaldo) * 100) / 100
    : atual.despesas;
  const podeGastarPorDia = ehMesCorrente && saldoLivre
    ? Math.max(0, saldoLivre.livrePorDia) : null;
  const recuperarPorDia = ehMesCorrente && saldoLivre && saldoLivre.livre < 0
    ? Math.abs(saldoLivre.livrePorDia) : 0;

  // Recorrentes ativas: compromissos fixos
  const recAtivas = (Array.isArray(recorrentes) ? recorrentes : []).filter((r) => r?.ativa !== false);
  const recDespesas = recAtivas.filter((r) => r.tipo !== 'receita');
  const totalRecorrentes = recDespesas.reduce((s, r) => s + valor(r), 0);
  const pesoRecorrentesRenda = pct(totalRecorrentes, atual.receitas);
  const pesoRecorrentesDespesas = pct(totalRecorrentes, atual.despesas);

  // Vencimentos próximos: transações futuras do mês ainda não vencidas (se houver data futura)
  const vencimentosProximos = ehMesCorrente
    ? (Array.isArray(transacoes) ? transacoes : [])
      .filter((t) => !ehReceitaTx(t))
      .map((t) => ({ t, d: dataDaTransacao(t) }))
      .filter(({ d }) => d && d > hoje && d.getFullYear() === ano && d.getMonth() + 1 === mes)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5)
      .map(({ t, d }) => ({ descricao: t.descricao || 'Despesa', valor: valor(t), dia: d.getDate() }))
    : [];

  // Alertas inteligentes locais
  const alertas = [];
  if (atual.quantidade > 0 && atual.despesas > atual.receitas && atual.receitas > 0) {
    alertas.push({ nivel: 'critico', texto: `Gasto acima da receita: despesas de ${formatarReais(atual.despesas)} contra receita de ${formatarReais(atual.receitas)}.` });
  }
  const dominante = categoriasAnalise[0];
  if (dominante && dominante.percentual >= 40) {
    alertas.push({ nivel: 'atencao', texto: `Categoria dominante: ${dominante.categoria} concentra ${dominante.percentual.toFixed(0)}% dos gastos (${formatarReais(dominante.total)}).` });
  }
  for (const c of queMaisCresceram) {
    if (c.totalAnterior > 0 && c.variacao >= 50 && c.diferenca >= 100) {
      alertas.push({ nivel: 'atencao', texto: `Aumento anormal em ${c.categoria}: +${c.variacao.toFixed(0)}% vs mês anterior (+${formatarReais(c.diferenca)}).` });
    }
  }
  if (ehMesCorrente && projecaoSaldo < 0 && atual.quantidade > 0) {
    alertas.push({ nivel: 'critico', texto: `No ritmo atual, o mês fecha negativo em ${formatarReais(Math.abs(projecaoSaldo))} (projeção de despesas de ${formatarReais(projecaoDespesas)}).` });
  }
  if (atual.quantidade > 0 && atual.receitas > 0 && (taxaPoupanca ?? 0) < 10) {
    alertas.push({ nivel: 'atencao', texto: `Reserva fraca: sobra de ${(taxaPoupanca ?? 0).toFixed(0)}% da receita. A referência saudável é guardar 20% (${formatarReais(atual.receitas * 0.2)} neste mês).` });
  }
  if (pesoRecorrentesRenda !== null && pesoRecorrentesRenda >= 50) {
    alertas.push({ nivel: 'atencao', texto: `Compromissos fixos pesam ${pesoRecorrentesRenda.toFixed(0)}% da receita (${formatarReais(totalRecorrentes)} em recorrentes). Pouca folga para imprevistos.` });
  }
  if (vencimentosProximos.length) {
    const totalVenc = vencimentosProximos.reduce((s, v) => s + v.valor, 0);
    alertas.push({ nivel: 'info', texto: `${vencimentosProximos.length} despesa(s) ainda vencem neste mês, somando ${formatarReais(totalVenc)}.` });
  }
  if (atual.quantidade > 0 && !alertas.length) {
    alertas.push({ nivel: 'ok', texto: 'Nenhum alerta neste mês: gastos dentro da receita e sem categoria dominante.' });
  }

  // Recomendações práticas com valores reais
  const recomendacoes = [];
  if (atual.quantidade === 0) {
    recomendacoes.push('Registre receitas e despesas do mês para a análise identificar seu padrão de gastos.');
  } else {
    if (atual.saldo < 0) {
      recomendacoes.push(`Corte ou adie pelo menos ${formatarReais(Math.abs(atual.saldo))} em despesas para o mês fechar no zero a zero.`);
    }
    if (dominante && dominante.percentual >= 30) {
      const corte10 = dominante.total * 0.1;
      recomendacoes.push(`Reduzir ${dominante.categoria} em 10% libera ${formatarReais(corte10)} por mês (${formatarReais(corte10 * 12)} no ano).`);
    }
    if (atual.receitas > 0 && (taxaPoupanca ?? 0) < 20 && atual.saldo >= 0) {
      const falta = atual.receitas * 0.2 - atual.saldo;
      if (falta > 0) recomendacoes.push(`Para guardar 20% da receita, faltam ${formatarReais(falta)} neste mês. Separe esse valor assim que a receita entrar.`);
    }
    if (ehMesCorrente && saldoLivre && saldoLivre.livre < 0) {
      recomendacoes.push(`Sem margem para gastar: faltam ${formatarReais(Math.abs(saldoLivre.livre))} para fechar o mês já reservando recorrentes, parcelas e vencimentos futuros. Para zerar até o fim do mês, recupere cerca de ${formatarReais(recuperarPorDia)} por dia (cortando, adiando ou registrando receita que ainda não entrou).`);
    } else if (ehMesCorrente && podeGastarPorDia !== null) {
      recomendacoes.push(`Nos ${saldoLivre.diasRestantes} dia(s) restantes (contando hoje), segure os gastos variáveis em até ${formatarReais(podeGastarPorDia)} por dia: esse valor já reserva recorrentes, parcelas, vencimentos futuros e a meta do mês (Saldo Livre Real, no topo desta aba).`);
    }
    const crescimento = queMaisCresceram.find((c) => c.totalAnterior > 0);
    if (crescimento) {
      recomendacoes.push(`Confira ${crescimento.categoria}: subiu ${formatarReais(crescimento.diferenca)} vs mês anterior. Se não foi algo pontual, ajuste o limite da categoria.`);
    }
    if (totalRecorrentes > 0) {
      recomendacoes.push(`Revise os compromissos fixos de ${formatarReais(totalRecorrentes)}/mês: cancelar um serviço pouco usado vira economia todo mês.`);
    }
    if (!recomendacoes.length) {
      recomendacoes.push('Mantenha o ritmo e direcione a sobra do mês para uma reserva de emergência de 3 a 6 meses de despesas.');
    }
  }

  return {
    atual, anterior,
    comparacao: {
      receitas: variacao(atual.receitas, anterior.receitas),
      despesas: variacao(atual.despesas, anterior.despesas),
      saldo: variacao(atual.saldo, anterior.saldo),
      temBase: anterior.quantidade > 0,
    },
    taxaPoupanca, comprometimento, situacao, situacaoTexto,
    categoriasAnalise, concentracaoTop3, queMaisCresceram,
    ritmo: { diasNoMes, diasDecorridos, diasRestantes, ehMesCorrente, ehMesPassado, gastoMedioDia, projecaoDespesas, projecaoSaldo, podeGastarPorDia, recuperarPorDia, livre: saldoLivre ? saldoLivre.livre : null },
    recorrentes: { quantidade: recDespesas.length, total: totalRecorrentes, pesoRenda: pesoRecorrentesRenda, pesoDespesas: pesoRecorrentesDespesas },
    vencimentosProximos, alertas, recomendacoes,
  };
}
