import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  gerarParcelasCartao,
  resumoValorParcelas,
} from '../src/features/busca-metas/buscaMetas.js';

const modal = fs.readFileSync('src/js/showAddTransactionModal.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('transação pergunta vezes e valor parcela ou total', () => {
  it('valor total: divide pelas vezes', () => {
    expect(resumoValorParcelas(5000, 10, 'total')).toMatchObject({
      quantidade: 10, tipoValor: 'total', valorTotal: 5000, valorParcela: 500,
    });
    const parcelas = gerarParcelasCartao(
      { descricao: 'Cartao', valor: resumoValorParcelas(5000, 10, 'total').valorTotal, tipo: 'despesa', data: '2026-12-26' }, 10);
    expect(parcelas.map((p) => p.valor)).toEqual(Array(10).fill(500));
  });

  it('valor de cada parcela: multiplica pelas vezes', () => {
    expect(resumoValorParcelas(500, 10, 'parcela')).toMatchObject({
      quantidade: 10, tipoValor: 'parcela', valorTotal: 5000, valorParcela: 500,
    });
    const parcelas = gerarParcelasCartao(
      { descricao: 'Cartao', valor: resumoValorParcelas(500, 10, 'parcela').valorTotal, tipo: 'despesa', data: '2026-12-26' }, 10);
    expect(parcelas).toHaveLength(10);
    expect(parcelas.reduce((s, p) => s + p.valor, 0)).toBe(5000);
  });

  it('à vista não multiplica nem divide', () => {
    expect(resumoValorParcelas(500, 1, 'parcela')).toMatchObject({
      quantidade: 1, valorTotal: 500, valorParcela: 500,
    });
    expect(resumoValorParcelas(500, 99, 'parcela').quantidade).toBe(24);
  });

  it('modal pergunta quantas vezes e o tipo do valor', () => {
    expect(modal).toContain('Parcelada — quantas vezes?');
    expect(modal).not.toContain('Parcelado/recorrente');
    expect(modal).toContain('name="tipoValorParcelas" value="total"');
    expect(modal).toContain('Valor total da compra');
    expect(modal).toContain('name="tipoValorParcelas" value="parcela"');
    expect(modal).toContain('Valor de cada parcela');
    expect(modal).toContain('resumoValorParcelas(');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
