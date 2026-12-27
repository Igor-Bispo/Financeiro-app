// Saldo Livre Real (2026-12-27): motor de cálculo puro, sem DOM, sem
// rede e sem gravar nada. Responde "posso gastar isso hoje?" com os
// dados que já existem no orçamento:
//
//   livre = saldo do mês até hoje
//         + entradas futuras já lançadas/previstas (recorrente receita)
//         − reservas (recorrentes ativas ainda não lançadas, parcelas
//           e vencimentos futuros já lançados, meta de guardar do mês)
//
// Regras para não reservar em dobro:
// - Lançamento com data/vencimento até hoje já está no saldo base.
// - Lançamento futuro entra uma vez só, como reserva (despesa) ou
//   entrada futura (receita), classificado pelo que ele é (parcela,
//   recorrente já lançada ou vencimento comum).
// - Recorrente ativa que já tem lançamento neste mês (por
//   recorrenteId, ou mesma descrição quando falta o id) NÃO reserva
//   de novo: o lançamento dela já foi contado acima.
// - Parcela já lançada no mês segue a mesma regra: conta uma vez.
//
// É livre DO ORÇAMENTO deste mês, não saldo do banco: o app não tem
// contas nem saldo inicial, então meses anteriores não entram.

const arredondar = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function parseValor(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let s = String(v).trim().replace(/[^0-9,.-]/g, '');
  s = s.replace(/\.(?=\d{3}(?:\D|$))/g, ''); // milhar: 1.234,56
  s = s.replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function paraData(v) {
  if (!v) return null;
  if (typeof v.toDate === 'function') {
    const d = v.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'object' && v.seconds) return new Date(v.seconds * 1000);
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12);
  }
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

const soDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mesmoMes = (d, ano, mes) => d && d.getFullYear() === ano && d.getMonth() + 1 === mes;

// Mês do lançamento: MESMA prioridade do resto do app (Transações,
// Análise/resumoMes): dataEfetivacao/dataLancamento/data/date/createdAt.
// Antes o Saldo Livre usava vencimento primeiro e o Dashboard ignorava
// dataEfetivacao: o mesmo lançamento caía em meses diferentes conforme
// a tela, e o saldo não batia entre Dashboard, Análise e Saldo Livre.
// Vencimento só marca o DIA em que cai dentro do mês do lançamento.
export function dataEfetiva(t) {
  if (!t) return null;
  return paraData(t.dataEfetivacao || t.dataLancamento || t.data || t.date ||
    t.dataTransacao || t.createdAt);
}

function diaVencimentoNoMes(t, d, ano, mes) {
  const v = paraData(t?.vencimento || t?.dataVencimento);
  return v && mesmoMes(v, ano, mes) ? v : d;
}

// Tipo explícito manda; sem tipo, o sinal do valor decide (regra que o
// Dashboard já usava). Antes, receita legada sem tipo virava despesa
// aqui e na Análise: entrou R$ 0 e saiu tudo.
const ehReceita = (t) => {
  const tipo = t?.tipo || t?.type;
  if (tipo === 'receita') return true;
  if (tipo === 'despesa') return false;
  return parseValor(t?.valor ?? t?.amount) > 0;
};
const valorAbs = (t) => Math.abs(parseValor(t?.valor ?? t?.amount));
const jaPago = (t) => t?.pago === true || t?.status === 'pago' || t?.status === 'recebido';

// Quanto guardar neste mês para a meta: mesma regra de progressoMeta
// (busca-metas): falta dividida pelos meses até o prazo. Meta sem
// prazo não tem valor mensal definido, então não reserva (a folha de
// detalhe avisa), e meta alcançada não reserva nada.
export function valorMesMeta(meta, hoje = new Date()) {
  const alvo = parseValor(meta?.alvo);
  const guardado = Math.max(0, parseValor(meta?.guardado));
  const falta = Math.max(0, alvo - guardado);
  if (!(alvo > 0) || falta <= 0 || !meta?.prazo) return 0;
  const prazo = paraData(meta.prazo);
  if (!prazo) return 0;
  if (prazo <= hoje) return falta; // prazo chegou: guardar o que falta
  const meses = Math.max(1, Math.ceil((prazo - hoje) / (30.44 * 86400000)));
  return arredondar(falta / meses);
}

// A recorrente cai neste mês? Respeita início, parcelas totais e o
// "efetivarMesAtual === false" (primeira parcela só no mês seguinte),
// igual ao serviço de recorrentes.
function recorrenteCaiNoMes(rec, ano, mes) {
  const inicio = paraData(rec?.dataInicio);
  if (!inicio) return true;
  const anoIni = inicio.getFullYear();
  const mesIni = inicio.getMonth() + 1;
  if (ano < anoIni || (ano === anoIni && mes < mesIni)) return false;
  let mesesDesde = (ano - anoIni) * 12 + (mes - mesIni);
  const depoisDoInicio = ano > anoIni || (ano === anoIni && mes > mesIni);
  if (rec?.efetivarMesAtual === false) {
    if (!depoisDoInicio) return false; // mês de início: ainda não cai
    mesesDesde -= 1;
  }
  const total = Number(rec?.parcelasTotal);
  if (Number.isFinite(total) && total > 0 && mesesDesde + 1 > total) return false;
  if (rec?.parcelasRestantes !== null && rec?.parcelasRestantes !== undefined &&
      Number(rec.parcelasRestantes) <= 0) return false;
  return true;
}

function diaDaRecorrente(rec, diasNoMes) {
  const inicio = paraData(rec?.dataInicio);
  const dia = Number(rec?.diaLancamento || rec?.diaVencimento || rec?.dia) ||
    (inicio ? inicio.getDate() : 1);
  return Math.max(1, Math.min(diasNoMes, dia));
}

const nomeDe = (x, padrao) =>
  String(x?.descricao || x?.nome || x?.description || padrao).trim() || padrao;

/**
 * Calcula o Saldo Livre Real do mês.
 * @param {object} entrada
 * @param {Array} entrada.transacoes lançamentos do orçamento (todos os meses)
 * @param {Array} entrada.recorrentes recorrentes do orçamento
 * @param {Array} entrada.metas metas de economia (nome, alvo, guardado, prazo)
 * @param {number} entrada.ano ano do mês calculado
 * @param {number} entrada.mes mês calculado (1-12)
 * @param {Date} [entrada.hoje] referência de "hoje" (testável)
 */
export function calcularSaldoLivre({
  transacoes = [], recorrentes = [], metas = [], ano, mes, hoje = new Date(),
} = {}) {
  const agora = paraData(hoje) || new Date();
  const a = Number(ano) || agora.getFullYear();
  const m = Number(mes) || agora.getMonth() + 1;
  const diasNoMes = new Date(a, m, 0).getDate();
  const ehMesCorrente = agora.getFullYear() === a && agora.getMonth() + 1 === m;
  const ehMesPassado = a < agora.getFullYear() ||
    (a === agora.getFullYear() && m < agora.getMonth() + 1);
  // Mês passado: tudo já caiu (referência = fim do mês). Mês futuro:
  // nada caiu ainda (referência = véspera do mês). Mês corrente: hoje.
  const referencia = ehMesCorrente ? soDia(agora)
    : ehMesPassado ? new Date(a, m - 1, diasNoMes)
      : new Date(a, m - 1, 0);
  const diaReferencia = ehMesCorrente ? agora.getDate()
    : ehMesPassado ? diasNoMes : 0;
  const diasRestantes = Math.max(1, diasNoMes - diaReferencia + (ehMesCorrente ? 1 : 0));

  const txs = (Array.isArray(transacoes) ? transacoes : []).filter(Boolean);
  const doMes = txs
    .map((t) => ({ t, d: dataEfetiva(t) }))
    .filter(({ d }) => mesmoMes(d, a, m))
    .map(({ t, d }) => ({ t, d: diaVencimentoNoMes(t, d, a, m) }));

  // 1) Saldo base: o que já caiu até a referência (ou já foi pago).
  let receitasAteHoje = 0;
  let despesasAteHoje = 0;
  const reservas = []; // { tipo, nome, valor, dia, detalhe }
  const entradasFuturas = [];
  const idsRecorrentesLancadas = new Set();
  const descricoesLancadas = new Set();

  for (const { t, d } of doMes) {
    if (t.recorrenteId) idsRecorrentesLancadas.add(String(t.recorrenteId));
    descricoesLancadas.add(nomeDe(t, '').toLowerCase());
    const valor = valorAbs(t);
    if (valor <= 0) continue;
    const futuro = soDia(d) > referencia && !jaPago(t);
    if (!futuro) {
      if (ehReceita(t)) receitasAteHoje += valor; else despesasAteHoje += valor;
      continue;
    }
    const dia = d.getDate();
    if (ehReceita(t)) {
      entradasFuturas.push({
        tipo: t.recorrenteId ? 'recorrente-receita' : 'receita-lancada',
        nome: nomeDe(t, 'Receita'), valor: arredondar(valor), dia,
        detalhe: 'entrada já lançada',
      });
    } else if (Number(t.parcelasTotal) > 1 &&
        (t.parcelaGrupoId || t.formaPagamento === 'cartao-credito' || t.parcelaAtual)) {
      const parc = t.parcelaAtual ? ` ${t.parcelaAtual}/${t.parcelasTotal}` : '';
      reservas.push({
        tipo: 'parcela', nome: nomeDe(t, 'Parcela'), valor: arredondar(valor), dia,
        detalhe: `parcela${parc} já lançada`,
      });
    } else if (t.recorrenteId || t.recorrenteNome) {
      reservas.push({
        tipo: 'recorrente-lancada', nome: nomeDe(t, 'Recorrente'),
        valor: arredondar(valor), dia, detalhe: 'recorrente já lançada',
      });
    } else {
      reservas.push({
        tipo: 'vencimento', nome: nomeDe(t, 'Despesa'), valor: arredondar(valor), dia,
        detalhe: 'vencimento já lançado',
      });
    }
  }

  // 2) Recorrentes ativas ainda não lançadas neste mês.
  const recs = ehMesPassado ? [] :
    (Array.isArray(recorrentes) ? recorrentes : []).filter(Boolean);
  for (const rec of recs) {
    if (rec.ativa === false) continue;
    const valor = valorAbs(rec);
    if (valor <= 0) continue;
    if (!recorrenteCaiNoMes(rec, a, m)) continue;
    const jaLancada = (rec.id && idsRecorrentesLancadas.has(String(rec.id))) ||
      descricoesLancadas.has(nomeDe(rec, '').toLowerCase());
    if (jaLancada) continue; // já contada no saldo base ou nas reservas
    const diaVencimento = diaDaRecorrente(rec, diasNoMes);
    // Venceu e ainda não lançou: o dinheiro continua reservado, caindo hoje.
    const dia = ehMesCorrente && diaVencimento < diaReferencia
      ? diaReferencia : diaVencimento;
    const item = {
      nome: nomeDe(rec, 'Recorrente'), valor: arredondar(valor), dia,
      detalhe: dia !== diaVencimento
        ? `recorrente ativa, venceu dia ${diaVencimento} e ainda não lançou`
        : 'recorrente ativa, ainda não lançada',
    };
    if ((rec.tipo || rec.type) === 'receita') entradasFuturas.push({ tipo: 'recorrente-receita', ...item });
    else reservas.push({ tipo: 'recorrente', ...item });
  }

  // 3) Meta de guardar do mês (cai no fim do mês na linha do tempo).
  // Guardar é escolha, não conta obrigatória: se o mês já está
  // negativo (ou zerado) sem a meta, ela PAUSA neste mês em vez de
  // piorar o buraco artificialmente; se sobra menos que o valor da
  // meta, reserva só o que sobra (meta parcial). Assim o livre nunca
  // fica negativo só por causa da meta.
  const metasSemReserva = [];
  const metasPausadas = [];
  if (!ehMesPassado) {
    const saldoAntesMeta = arredondar(
      receitasAteHoje - despesasAteHoje +
      entradasFuturas.reduce((x, e) => x + e.valor, 0) -
      reservas.reduce((x, r) => x + r.valor, 0));
    let disponivelMeta = Math.max(0, saldoAntesMeta);
    for (const meta of (Array.isArray(metas) ? metas : []).filter(Boolean)) {
      const valorMes = valorMesMeta(meta, referencia);
      if (valorMes > 0) {
        const reservado = Math.min(valorMes, disponivelMeta);
        if (reservado > 0) {
          reservas.push({
            tipo: 'meta', nome: `Meta: ${nomeDe(meta, 'guardar')}`,
            valor: arredondar(reservado), dia: diasNoMes,
            detalhe: reservado < valorMes
              ? `guardar neste mês (parcial: de ${valorMes.toFixed(2).replace('.', ',')}, só sobra isso sem estourar)`
              : 'guardar neste mês',
          });
          disponivelMeta = arredondar(disponivelMeta - reservado);
        }
        if (reservado < valorMes) {
          metasPausadas.push({
            nome: nomeDe(meta, 'Meta'), valorMes,
            reservado: arredondar(reservado),
            motivo: saldoAntesMeta <= 0
              ? 'mês já negativo sem a meta' : 'sobra menor que o valor da meta',
          });
        }
      } else if (parseValor(meta.alvo) > Math.max(0, parseValor(meta.guardado))) {
        metasSemReserva.push(nomeDe(meta, 'Meta'));
      }
    }
  }

  reservas.sort((x, y) => x.dia - y.dia || y.valor - x.valor);
  entradasFuturas.sort((x, y) => x.dia - y.dia || y.valor - x.valor);

  const saldoBase = arredondar(receitasAteHoje - despesasAteHoje);
  const totalReservas = arredondar(reservas.reduce((s, r) => s + r.valor, 0));
  const totalEntradasFuturas = arredondar(
    entradasFuturas.reduce((s, r) => s + r.valor, 0));
  const livre = arredondar(saldoBase + totalEntradasFuturas - totalReservas);
  const livrePorDia = arredondar(livre / diasRestantes);

  // 4) Linha do tempo: saldo projetado dia a dia até o fim do mês.
  const linhaDoTempo = [];
  let projetado = saldoBase;
  for (let dia = Math.max(1, diaReferencia); dia <= diasNoMes; dia++) {
    const caiHoje = [
      ...entradasFuturas.filter((e) => e.dia === dia)
        .map((e) => ({ ...e, sinal: 1 })),
      ...reservas.filter((r) => r.dia === dia)
        .map((r) => ({ ...r, sinal: -1 })),
    ];
    // No dia de referência, itens desse dia já estão no saldo base ou
    // vencem hoje: só somam os de hoje que ainda não caíram (reservas
    // com dia == hoje vindas de vencimento atrasado/futuro de hoje).
    for (const item of caiHoje) projetado += item.sinal * item.valor;
    linhaDoTempo.push({
      dia, saldoProjetado: arredondar(projetado),
      itens: caiHoje.map(({ nome, valor, sinal, tipo }) => ({ nome, valor, sinal, tipo })),
    });
  }
  const aperto = linhaDoTempo.reduce(
    (menor, d) => (!menor || d.saldoProjetado < menor.saldoProjetado ? d : menor), null);

  const temDados = doMes.length > 0 || reservas.length > 0 || entradasFuturas.length > 0;
  // Semáforo: vermelho se o livre estoura; amarelo se fecha no azul
  // mas aperta no caminho, sobra pouco ou ainda não há dados; verde
  // quando sobra com folga o mês inteiro.
  let semaforo = 'verde';
  if (livre < 0) semaforo = 'vermelho';
  else if (!temDados || (aperto && aperto.saldoProjetado < 0) ||
      livre < Math.max(100, receitasAteHoje * 0.1)) semaforo = 'amarelo';

  return {
    ano: a, mes: m, diasNoMes, diaReferencia, diasRestantes,
    ehMesCorrente, ehMesPassado, temDados,
    receitasAteHoje: arredondar(receitasAteHoje),
    despesasAteHoje: arredondar(despesasAteHoje),
    saldoBase, reservas, totalReservas,
    entradasFuturas, totalEntradasFuturas,
    temReceitaFutura: entradasFuturas.length > 0,
    metasSemReserva, metasPausadas,
    livre, livrePorDia, semaforo,
    linhaDoTempo,
    diaDoAperto: aperto ? {
      dia: aperto.dia, saldoProjetado: aperto.saldoProjetado, itens: aperto.itens,
    } : null,
  };
}

// "E se eu gastar?" — simula gastar hoje, sem salvar nada. Gastar hoje
// tira o valor do livre e de todos os dias projetados (o aperto cai
// junto), então dá para ver se estoura o mês ou só aperta no caminho.
export function simularGasto(resultado, valorGasto) {
  const valor = Math.max(0, parseValor(valorGasto));
  const novoLivre = arredondar((resultado?.livre || 0) - valor);
  const dias = Math.max(1, resultado?.diasRestantes || 1);
  const apertoAtual = resultado?.diaDoAperto?.saldoProjetado ?? resultado?.livre ?? 0;
  const novoAperto = arredondar(apertoAtual - valor);
  return {
    valor: arredondar(valor),
    novoLivre,
    novoLivrePorDia: arredondar(novoLivre / dias),
    novoAperto,
    diaDoAperto: resultado?.diaDoAperto?.dia ?? null,
    estoura: novoLivre < 0,
    ficaNegativoNoCaminho: novoAperto < 0,
    semaforo: novoLivre < 0 ? 'vermelho' : novoAperto < 0 ? 'amarelo' : 'verde',
  };
}
