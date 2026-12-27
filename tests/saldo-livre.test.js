import { describe, it, expect } from 'vitest';
import { calcularSaldoLivre, simularGasto } from '../src/features/saldo-livre/saldoLivre.js';
import { saldoLivreCardHtml } from '../src/features/saldo-livre/saldoLivreUi.js';

// Cenário base: hoje é 16/12/2026, salário já caiu e parte já saiu.
const hoje = new Date(2026, 11, 16);
const base = [
  { tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-12-05' },
  { tipo: 'despesa', valor: 1500, descricao: 'Mercado', data: '2026-12-10' },
];
const calcular = (extra = {}) => calcularSaldoLivre({
  transacoes: base, recorrentes: [], metas: [], ano: 2026, mes: 12, hoje, ...extra,
});

describe('Saldo Livre Real', () => {
  it('reserva recorrente ativa do dia 28 ainda não lançada', () => {
    const r = calcular({
      recorrentes: [{ id: 'r1', tipo: 'despesa', valor: 1200, descricao: 'Aluguel', ativa: true, diaLancamento: 28, dataInicio: '2026-01-28' }],
    });
    expect(r.saldoBase).toBe(3500);
    expect(r.reservas).toHaveLength(1);
    expect(r.reservas[0]).toMatchObject({ tipo: 'recorrente', nome: 'Aluguel', valor: 1200, dia: 28 });
    expect(r.livre).toBe(2300);
    expect(r.diaDoAperto.dia).toBe(28);
    expect(r.diaDoAperto.saldoProjetado).toBe(2300);
    expect(r.diaDoAperto.itens[0].nome).toBe('Aluguel');
    expect(r.temReceitaFutura).toBe(false);
  });

  it('reserva parcela futura já lançada e vencimento futuro', () => {
    const r = calcular({
      transacoes: [...base,
        { tipo: 'despesa', valor: 400, descricao: 'TV (3/10)', data: '2026-12-20', parcelaAtual: 3, parcelasTotal: 10, parcelaGrupoId: 'cartao-1', formaPagamento: 'cartao-credito' },
        { tipo: 'despesa', valor: 300, descricao: 'Energia', data: '2026-12-22' },
      ],
    });
    expect(r.reservas.map((x) => x.tipo)).toEqual(['parcela', 'vencimento']);
    expect(r.totalReservas).toBe(700);
    expect(r.livre).toBe(2800);
  });

  it('reserva a meta do mês (falta dividida pelos meses até o prazo)', () => {
    const r = calcular({
      metas: [{ nome: 'Reserva', alvo: 6000, guardado: 0, prazo: '2027-06-16' }],
    });
    // 6 meses até o prazo -> R$ 1.000 neste mês, caindo no fim do mês.
    expect(r.reservas[0]).toMatchObject({ tipo: 'meta', valor: 1000, dia: 31 });
    expect(r.livre).toBe(2500);
  });

  it('meta sem prazo não reserva e é sinalizada', () => {
    const r = calcular({ metas: [{ nome: 'Viagem', alvo: 3000, guardado: 500 }] });
    expect(r.totalReservas).toBe(0);
    expect(r.metasSemReserva).toEqual(['Viagem']);
    expect(r.livre).toBe(3500);
  });

  it('recorrente já lançada no mês não reserva em dobro', () => {
    const recorrentes = [{ id: 'r1', tipo: 'despesa', valor: 1200, descricao: 'Aluguel', ativa: true, diaLancamento: 28, dataInicio: '2026-01-28' }];
    // Já lançada com data futura: reserva uma vez, como lançamento.
    const futura = calcular({
      recorrentes,
      transacoes: [...base,
        { tipo: 'despesa', valor: 1200, descricao: 'Aluguel', data: '2026-12-28', recorrenteId: 'r1' }],
    });
    expect(futura.reservas).toHaveLength(1);
    expect(futura.reservas[0].tipo).toBe('recorrente-lancada');
    expect(futura.livre).toBe(2300);
    // Já lançada e vencida: está no saldo base, reserva nenhuma.
    const vencida = calcular({
      recorrentes,
      transacoes: [...base,
        { tipo: 'despesa', valor: 1200, descricao: 'Aluguel', data: '2026-12-10', recorrenteId: 'r1' }],
    });
    expect(vencida.reservas).toHaveLength(0);
    expect(vencida.saldoBase).toBe(2300);
    expect(vencida.livre).toBe(2300);
  });

  it('parcela já lançada no mês conta uma vez só', () => {
    const r = calcular({
      transacoes: [...base,
        { tipo: 'despesa', valor: 400, descricao: 'TV (3/10)', data: '2026-12-20', parcelaAtual: 3, parcelasTotal: 10, parcelaGrupoId: 'cartao-1' },
        // A parcela do mês seguinte não entra na conta deste mês.
        { tipo: 'despesa', valor: 400, descricao: 'TV (4/10)', data: '2027-01-20', parcelaAtual: 4, parcelasTotal: 10, parcelaGrupoId: 'cartao-1' },
      ],
    });
    expect(r.totalReservas).toBe(400);
    expect(r.livre).toBe(3100);
  });

  it('recorrente desativada não reserva; vencida sem lançar continua reservada', () => {
    const r = calcular({
      recorrentes: [
        { id: 'r1', tipo: 'despesa', valor: 50, descricao: 'Streaming', ativa: false, diaLancamento: 20, dataInicio: '2026-01-20' },
        { id: 'r2', tipo: 'despesa', valor: 200, descricao: 'Internet', ativa: true, diaLancamento: 10, dataInicio: '2026-01-10' },
      ],
    });
    expect(r.reservas).toHaveLength(1);
    expect(r.reservas[0]).toMatchObject({ nome: 'Internet', valor: 200, dia: 16 });
    expect(r.livre).toBe(3300);
  });

  it('entrada futura lançada e recorrente receita entram na conta', () => {
    const r = calcular({
      transacoes: [...base,
        { tipo: 'receita', valor: 1000, descricao: 'Freela', data: '2026-12-27' }],
      recorrentes: [{ id: 'r9', tipo: 'receita', valor: 500, descricao: 'Aluguel recebido', ativa: true, diaLancamento: 25, dataInicio: '2026-01-25' }],
    });
    expect(r.temReceitaFutura).toBe(true);
    expect(r.totalEntradasFuturas).toBe(1500);
    expect(r.livre).toBe(5000);
  });

  it('simulação que estoura mostra novo livre negativo, sem salvar', () => {
    const r = calcular({
      recorrentes: [{ id: 'r1', tipo: 'despesa', valor: 1200, descricao: 'Aluguel', ativa: true, diaLancamento: 28, dataInicio: '2026-01-28' }],
    });
    const s = simularGasto(r, 3000);
    expect(s.novoLivre).toBe(-700);
    expect(s.estoura).toBe(true);
    expect(s.semaforo).toBe('vermelho');
    const cabe = simularGasto(r, '1.000,00');
    expect(cabe.novoLivre).toBe(1300);
    expect(cabe.estoura).toBe(false);
    expect(cabe.novoLivrePorDia).toBeCloseTo(1300 / 16);
  });

  it('simulação que aperta no caminho avisa o dia negativo', () => {
    // Livre fecha positivo por causa da receita do dia 27, mas o
    // aluguel do dia 20 aperta antes dela entrar.
    const r = calcular({
      transacoes: [...base,
        { tipo: 'receita', valor: 2000, descricao: 'Freela', data: '2026-12-27' }],
      recorrentes: [{ id: 'r1', tipo: 'despesa', valor: 4000, descricao: 'Aluguel', ativa: true, diaLancamento: 20, dataInicio: '2026-01-20' }],
    });
    expect(r.livre).toBe(1500);
    expect(r.diaDoAperto).toMatchObject({ dia: 20, saldoProjetado: -500 });
    expect(r.semaforo).toBe('amarelo');
    const s = simularGasto(r, 1000);
    expect(s.estoura).toBe(false);
    expect(s.ficaNegativoNoCaminho).toBe(true);
    expect(s.novoAperto).toBe(-1500);
  });

  it('sem dados não quebra e avisa', () => {
    const r = calcularSaldoLivre({ transacoes: [], recorrentes: [], metas: [], ano: 2026, mes: 12, hoje });
    expect(r.temDados).toBe(false);
    expect(r.livre).toBe(0);
    expect(r.semaforo).toBe('amarelo');
    const html = saldoLivreCardHtml(r, 'Dezembro 2026');
    expect(html).toContain('Sem lançamentos neste mês ainda');
    expect(html).toContain('não é saldo do banco');
    expect(html).toContain('Sem contar entradas futuras');
  });

  it('orçamento compartilhado: mesmo cálculo para qualquer membro', () => {
    const dados = {
      transacoes: [...base,
        { tipo: 'despesa', valor: 400, descricao: 'TV (3/10)', data: '2026-12-20', parcelaAtual: 3, parcelasTotal: 10, parcelaGrupoId: 'cartao-1', userId: 'membro-a' }],
      recorrentes: [{ id: 'r1', tipo: 'despesa', valor: 1200, descricao: 'Aluguel', ativa: true, diaLancamento: 28, dataInicio: '2026-01-28' }],
      metas: [{ nome: 'Reserva', alvo: 6000, guardado: 0, prazo: '2027-06-16' }],
      ano: 2026, mes: 12, hoje,
    };
    const dono = calcularSaldoLivre(dados);
    const membro = calcularSaldoLivre({
      ...dados,
      transacoes: dados.transacoes.map((t) => ({ ...t, userId: 'membro-b' })),
    });
    expect(membro).toEqual(dono);
    expect(dono.livre).toBe(3500 - 400 - 1200 - 1000);
  });

  it('card herói mostra a frase, o aperto e o botão de simular', () => {
    const r = calcular({
      recorrentes: [{ id: 'r1', tipo: 'despesa', valor: 1200, descricao: 'Aluguel', ativa: true, diaLancamento: 28, dataInicio: '2026-01-28' }],
    });
    const html = saldoLivreCardHtml(r, 'Dezembro 2026');
    expect(html).toContain('Você pode gastar');
    expect(html).toContain('2.300');
    expect(html).toContain('Menor saldo projetado: dia 28');
    expect(html).toContain('E se eu gastar?');
    expect(html).toContain('sl-card--verde');
  });
});

describe('Saldo Livre com mês negativo (2026-12-27)', () => {
  const hojeNeg = new Date(2026, 11, 27);
  it('negativo grande sem receita: meta pausa e não piora o buraco', () => {
    const r = calcularSaldoLivre({
      transacoes: [{ tipo: 'despesa', valor: 306832.66, descricao: 'Saídas', data: '2026-12-10' }],
      recorrentes: [], metas: [{ nome: 'Viagem', alvo: 5000, guardado: 0, prazo: '2026-12-31' }],
      ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.receitasAteHoje).toBe(0);
    expect(r.livre).toBe(-306832.66); // sem os -5.000 da meta
    expect(r.reservas).toHaveLength(0);
    expect(r.metasPausadas[0]).toMatchObject({ nome: 'Viagem', reservado: 0 });
    expect(r.livrePorDia).toBeLessThan(0);
    const html = saldoLivreCardHtml(r, 'Dezembro 2026');
    expect(html).toContain('Faltam');
    expect(html).toContain('Sem margem para gastar');
    expect(html).not.toContain('Você pode gastar');
    expect(html).not.toContain('Dia do aperto');
  });

  it('negativo pequeno: livrePorDia negativo é o valor a recuperar', () => {
    const r = calcularSaldoLivre({
      transacoes: [
        { tipo: 'receita', valor: 1000, descricao: 'Salário', data: '2026-12-05' },
        { tipo: 'despesa', valor: 1100, descricao: 'Mercado', data: '2026-12-10' },
      ],
      recorrentes: [], metas: [], ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.livre).toBe(-100);
    expect(r.livrePorDia).toBe(-20); // 5 dias restantes contando hoje
    expect(r.semaforo).toBe('vermelho');
  });

  it('zero a zero não diz pode gastar', () => {
    const r = calcularSaldoLivre({
      transacoes: [
        { tipo: 'receita', valor: 1000, descricao: 'Salário', data: '2026-12-05' },
        { tipo: 'despesa', valor: 1000, descricao: 'Mercado', data: '2026-12-10' },
      ],
      recorrentes: [], metas: [], ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.livre).toBe(0);
    expect(saldoLivreCardHtml(r, 'Dezembro 2026')).toContain('zero a zero');
  });

  it('meta maior que a sobra reserva só o que sobra, sem negativar', () => {
    const r = calcularSaldoLivre({
      transacoes: [
        { tipo: 'receita', valor: 2000, descricao: 'Salário', data: '2026-12-05' },
        { tipo: 'despesa', valor: 1500, descricao: 'Mercado', data: '2026-12-10' },
      ],
      recorrentes: [], metas: [{ nome: 'Viagem', alvo: 5000, guardado: 0, prazo: '2026-12-31' }],
      ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.reservas[0]).toMatchObject({ tipo: 'meta', valor: 500 });
    expect(r.livre).toBe(0);
    expect(r.metasPausadas[0].reservado).toBe(500);
  });

  it('mês do lançamento é o mesmo do resto do app (dataEfetivacao manda)', () => {
    const r = calcularSaldoLivre({
      transacoes: [
        // Vencimento em dezembro, mas lançamento de janeiro: não é de dezembro.
        { tipo: 'despesa', valor: 9999, descricao: 'Fora do mês', dataEfetivacao: '2027-01-05', vencimento: '2026-12-20' },
        { tipo: 'receita', valor: 3000, descricao: 'Salário', dataEfetivacao: '2026-12-05' },
      ],
      recorrentes: [], metas: [], ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.despesasAteHoje).toBe(0);
    expect(r.saldoBase).toBe(3000);
  });

  it('receita legada sem tipo conta pelo sinal, não vira despesa', () => {
    const r = calcularSaldoLivre({
      transacoes: [
        { valor: 3000, descricao: 'Entrada antiga', data: '2026-12-05' },
        { valor: -800, descricao: 'Saída antiga', data: '2026-12-10' },
      ],
      recorrentes: [], metas: [], ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.receitasAteHoje).toBe(3000);
    expect(r.despesasAteHoje).toBe(800);
    expect(r.saldoBase).toBe(2200);
  });

  it('parcelas futuras de outros meses não entram neste mês', () => {
    const parcelas = Array.from({ length: 12 }, (_, i) => ({
      tipo: 'despesa', valor: 1000, descricao: `TV (${i + 1}/12)`,
      data: `2026-${String(12 + i).padStart(2, '0')}-20`.replace('2026-13', '2027-01')
        .replace(/2026-(1[4-9]|2[0-3])/, (m, mm) => `2027-${String(+mm - 12).padStart(2, '0')}`),
      parcelaAtual: i + 1, parcelasTotal: 12, parcelaGrupoId: 'c1',
    }));
    const r = calcularSaldoLivre({
      transacoes: [{ tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-12-05' }, ...parcelas],
      recorrentes: [], metas: [], ano: 2026, mes: 12, hoje: hojeNeg,
    });
    expect(r.despesasAteHoje).toBe(1000); // só a parcela de dezembro
    expect(r.livre).toBe(4000);
  });
});
