import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  gerarParcelasCartao,
  parcelasCartaoDoMes,
  resumoParcelasCartaoDoMes,
} from '../src/features/busca-metas/buscaMetas.js';

const page = fs.readFileSync('src/features/recorrentes/RecorrentesPage.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('parcelas do cartão na aba Recorrentes', () => {
  const parcelas = gerarParcelasCartao(
    { descricao: 'Cartao', valor: 50000, tipo: 'despesa', data: '2026-12-26' }, 10);

  it('mostra só a parcela do mês selecionado', () => {
    expect(parcelasCartaoDoMes(parcelas, 2026, 12).map((t) => t.descricao))
      .toEqual(['Cartao (1/10)']);
    expect(parcelasCartaoDoMes(parcelas, 2027, 1).map((t) => t.descricao))
      .toEqual(['Cartao (2/10)']);
    expect(resumoParcelasCartaoDoMes(parcelas, 2027, 1))
      .toMatchObject({ quantidade: 1, total: 5000 });
  });

  it('não duplica parcela nascida de recorrente nem conta receita', () => {
    const txs = [
      ...parcelas,
      {
        id: 'rec-1', descricao: 'Internet (2/10)', valor: 100, tipo: 'despesa',
        data: '2027-01-10', recorrenteId: 'r1', parcelaAtual: 2, parcelasTotal: 10,
        formaPagamento: 'cartao-credito',
      },
      {
        id: 'rec-2', descricao: 'Venda (2/10)', valor: 200, tipo: 'receita',
        data: '2027-01-10', parcelaAtual: 2, parcelasTotal: 10,
        parcelaGrupoId: 'cartao-x', formaPagamento: 'cartao-credito',
      },
      {
        id: 'avista', descricao: 'Bits', valor: 22.9, tipo: 'despesa',
        data: '2027-01-10', formaPagamento: 'cartao-credito',
      },
    ];
    expect(parcelasCartaoDoMes(txs, 2027, 1).map((t) => t.descricao))
      .toEqual(['Cartao (2/10)']);
  });

  it('aba mostra total a pagar somando recorrentes e cartão', () => {
    expect(page).toContain('Parcelas do cartão neste mês');
    expect(page).toContain('Total a pagar no mês');
    expect(page).toContain('valorRecorrentesPagarMes + cartaoMes.total');
    expect(page).toContain('resumoParcelasCartaoDoMes(transacoes, selYear, selMonth)');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
