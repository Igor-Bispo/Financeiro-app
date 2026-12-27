import { describe, it, expect } from 'vitest';
import { analiseAvancada } from '../src/features/analytics/analiseAvancada.js';

const categorias = [{ id: 'c1', nome: 'Mercado' }, { id: 'c2', nome: 'Moradia' }];
const tx = [
  { tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-12-05' },
  { tipo: 'despesa', valor: 1500, descricao: 'Aluguel', categoriaId: 'c2', data: '2026-12-10' },
  { tipo: 'despesa', valor: 900, descricao: 'Compras', categoriaId: 'c1', data: '2026-12-12' },
  { tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-11-05' },
  { tipo: 'despesa', valor: 400, descricao: 'Compras', categoriaId: 'c1', data: '2026-11-12' },
];
const hoje = new Date(2026, 11, 16);

describe('análise avançada mensal', () => {
  it('diagnóstico, comparação, categorias e ritmo', () => {
    const a = analiseAvancada(tx, categorias, [{ tipo: 'despesa', valor: 1500, ativa: true }], 2026, 12, hoje);
    expect(a.situacao).toBe('saudavel'); // saldo 2600 = 52% da receita
    expect(a.taxaPoupanca).toBeCloseTo(52);
    expect(a.comprometimento).toBeCloseTo(48);
    expect(a.comparacao.despesas).toBeCloseTo(500); // 400 -> 2400
    expect(a.categoriasAnalise[0].categoria).toBe('Moradia');
    expect(a.categoriasAnalise[0].percentualRenda).toBeCloseTo(30);
    expect(a.queMaisCresceram[0].categoria).toBe('Moradia');
    expect(a.ritmo.diasRestantes).toBe(15);
    // Saldo Livre: 2600 - 1500 da recorrente ativa ainda não lançada.
    expect(a.ritmo.podeGastarPorDia).toBeCloseTo(1100 / 16); // 16 dias contando hoje, igual ao Saldo Livre
    expect(a.recorrentes.pesoRenda).toBeCloseTo(30);
    expect(a.recomendacoes.length).toBeGreaterThan(0);
  });

  it('mês crítico gera alerta de gasto acima da receita', () => {
    const a = analiseAvancada([
      { tipo: 'receita', valor: 1000, data: '2026-12-05' },
      { tipo: 'despesa', valor: 1800, categoriaId: 'c1', data: '2026-12-06' },
    ], categorias, [], 2026, 12, hoje);
    expect(a.situacao).toBe('critica');
    expect(a.alertas.some((x) => x.nivel === 'critico')).toBe(true);
  });

  it('mês negativo sem receita: pode gastar zero e recuperar por dia', () => {
    const a = analiseAvancada([
      { tipo: 'despesa', valor: 306832.66, descricao: 'Saídas', data: '2026-12-10' },
    ], categorias, [], 2026, 12, new Date(2026, 11, 27),
    [{ nome: 'Viagem', alvo: 5000, guardado: 0, prazo: '2026-12-31' }]);
    expect(a.situacao).toBe('critica');
    expect(a.ritmo.podeGastarPorDia).toBe(0);
    expect(a.ritmo.recuperarPorDia).toBeCloseTo(306832.66 / 5);
    expect(a.ritmo.projecaoSaldo).toBeCloseTo(-306832.66); // meta pausada não piora
    expect(a.recomendacoes.some((r) => r.includes('Sem margem para gastar'))).toBe(true);
    expect(a.recomendacoes.some((r) => r.includes('segure os gastos'))).toBe(false);
  });

  it('mês vazio não quebra e orienta registrar', () => {
    const a = analiseAvancada([], categorias, [], 2026, 12, hoje);
    expect(a.situacao).toBe('sem-dados');
    expect(a.recomendacoes[0]).toContain('Registre');
  });
});
