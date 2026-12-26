import { describe, it, expect } from 'vitest';
import {
  buscarLancamentos, resumoBusca, gerarParcelasCartao,
  validarMeta, progressoMeta, deveFazerBackupAutomatico, montarSnapshotBackup,
} from '../src/features/busca-metas/buscaMetas.js';

const cats = [{ id: 'c2', nome: 'Material de obra' }, { id: 'c1', nome: 'Mercado' }];
const txs = [
  { id: '1', descricao: '1x Jogo Bits — Leroy Merlin', valor: 22.9, tipo: 'despesa', categoriaId: 'c2', data: '2026-11-20' },
  { id: '2', descricao: 'Compras Ferreira Costa', valor: 452.5, tipo: 'despesa', categoriaId: 'c2', data: '2026-12-25' },
  { id: '3', descricao: 'Mercado do mês', valor: 800, tipo: 'despesa', categoriaId: 'c1', data: '2026-10-05' },
  { id: '4', descricao: 'Serviço cliente', valor: 1500, tipo: 'receita', data: '2026-12-10' },
];

describe('busca em todos os meses', () => {
  it('acha lançamento de outro mês pela descrição', () => {
    expect(buscarLancamentos('leroy', txs, cats).map((t) => t.id)).toEqual(['1']);
  });
  it('acha por categoria, valor com vírgula e data', () => {
    expect(buscarLancamentos('material obra', txs, cats)).toHaveLength(2);
    expect(buscarLancamentos('452,50', txs, cats).map((t) => t.id)).toEqual(['2']);
    expect(buscarLancamentos('12/2026', txs, cats).map((t) => t.id)).toEqual(['2', '4']);
  });
  it('resumo soma receitas e despesas do resultado', () => {
    const r = resumoBusca(buscarLancamentos('12/2026', txs, cats));
    expect(r).toMatchObject({ quantidade: 2, receitas: 1500, despesas: 452.5 });
  });
});

describe('parcelas de cartão', () => {
  it('divide o total em meses fechando os centavos', () => {
    const parcelas = gerarParcelasCartao(
      { descricao: 'Furadeira', valor: 100, tipo: 'despesa', data: '2026-12-26' }, 3);
    expect(parcelas).toHaveLength(3);
    expect(parcelas.map((p) => p.valor)).toEqual([33.33, 33.33, 33.34]);
    expect(parcelas.map((p) => p.descricao)).toEqual(['Furadeira (1/3)', 'Furadeira (2/3)', 'Furadeira (3/3)']);
    expect(parcelas.map((p) => p.data)).toEqual(['2026-12-26', '2027-01-26', '2027-02-26']);
    expect(parcelas[0].parcelasTotal).toBe(3);
    // createdAt acompanha o mês de cada parcela (o app agrupa por ele):
    // nada de lançar todas de uma vez no mês da compra.
    expect(parcelas.map((p) => `${p.createdAt.getFullYear()}-${p.createdAt.getMonth() + 1}`))
      .toEqual(['2026-12', '2027-1', '2027-2']);
  });
  it('à vista não muda o lançamento', () => {
    const base = { descricao: 'Bits', valor: 22.9, data: '2026-12-26' };
    expect(gerarParcelasCartao(base, 1)).toEqual([base]);
  });
});

describe('metas', () => {
  it('valida nome e alvo', () => {
    expect(validarMeta({ nome: '', alvo: 100 })).toBeTruthy();
    expect(validarMeta({ nome: 'Reserva', alvo: 0 })).toBeTruthy();
    expect(validarMeta({ nome: 'Reserva', alvo: 5000, guardado: 100 })).toBeNull();
  });
  it('progresso, falta e valor por mês até o prazo', () => {
    const p = progressoMeta(
      { nome: 'Reserva', alvo: 1200, guardado: 300, prazo: '2027-03-26' },
      new Date(2026, 11, 26));
    expect(p.percentual).toBe(25);
    expect(p.falta).toBe(900);
    expect(p.porMes).toBeCloseTo(300, 0);
    expect(progressoMeta({ alvo: 100, guardado: 150 }).concluida).toBe(true);
  });
});

describe('backup automático', () => {
  it('só uma vez por dia', () => {
    const hoje = new Date(2026, 11, 26, 10);
    expect(deveFazerBackupAutomatico(null, hoje)).toBe(true);
    expect(deveFazerBackupAutomatico(new Date(2026, 11, 26, 1).toISOString(), hoje)).toBe(false);
    expect(deveFazerBackupAutomatico(new Date(2026, 11, 25, 23).toISOString(), hoje)).toBe(true);
  });
  it('snapshot tira o anexo embutido para caber no aparelho', () => {
    const snap = montarSnapshotBackup({
      transactions: [{ id: '1', descricao: 'Bits', anexoNome: 'nota.jpg', anexoDados: 'data:image/jpeg;base64,xxx' }],
      categories: cats, budgets: [], recorrentes: [],
    });
    expect(snap.automatico).toBe(true);
    expect(snap.transactions[0].anexoDados).toBeUndefined();
    expect(snap.transactions[0].anexoNome).toBe('nota.jpg');
  });
});
