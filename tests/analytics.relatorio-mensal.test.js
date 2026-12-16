import { describe, it, expect } from 'vitest';
import { resumoMes, csvDoMes } from '../src/features/analytics/relatorioMensal.js';

const categorias = [
  { id: 'c1', nome: 'Mercado' },
  { id: 'c2', nome: 'Transporte' },
];
const transacoes = [
  { tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-12-05' },
  { tipo: 'despesa', valor: 800, descricao: 'Compras', categoriaId: 'c1', data: '2026-12-10' },
  { tipo: 'despesa', valor: 200, descricao: 'Combustível', categoriaId: 'c2', data: '2026-12-12' },
  { tipo: 'despesa', valor: 999, descricao: 'Mês passado', categoriaId: 'c1', data: '2026-11-30' },
];

describe('relatório mensal', () => {
  it('soma só o mês pedido e separa por categoria', () => {
    const r = resumoMes(transacoes, categorias, 2026, 12);
    expect(r.receitas).toBe(5000);
    expect(r.despesas).toBe(1000);
    expect(r.saldo).toBe(4000);
    expect(r.despesasPorCategoria[0]).toMatchObject({ categoria: 'Mercado', total: 800, percentual: 80 });
    expect(r.maiorDespesa.descricao).toBe('Compras');
  });

  it('mês vazio não quebra', () => {
    const r = resumoMes([], categorias, 2026, 12);
    expect(r.saldo).toBe(0);
    expect(r.maiorDespesa).toBeNull();
  });

  it('CSV traz totais e lançamentos', () => {
    const csv = csvDoMes(resumoMes(transacoes, categorias, 2026, 12), categorias);
    expect(csv).toContain('Saldo;4000,00');
    expect(csv).toContain('"Compras"');
    expect(csv).not.toContain('Mês passado');
  });
});
