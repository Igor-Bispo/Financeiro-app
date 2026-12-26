import { describe, it, expect } from 'vitest';
import {
  sugerirCategoria, acharDuplicada, resumoOrcamentoCategorias,
  proximosVencimentos, relatorioMensalTexto,
} from '../src/features/melhorias/melhorias.js';

const cats = [
  { id: 'c1', nome: 'Mercado', tipo: 'despesa', limite: 1000 },
  { id: 'c2', nome: 'Material de obra', tipo: 'despesa', limite: 500 },
  { id: 'c3', nome: 'Saúde', tipo: 'despesa' },
  { id: 'c4', nome: 'Salário', tipo: 'receita' },
];

describe('categoria automática', () => {
  it('aprende com o histórico', () => {
    const txs = [{ descricao: '1x Jogo Bits — Leroy Merlin', valor: 22.9, tipo: 'despesa', categoriaId: 'c2', data: '2026-12-20' }];
    const s = sugerirCategoria('2x Parafuso — Leroy Merlin', cats, txs, 'despesa');
    expect(s.categoriaId).toBe('c2');
    expect(s.motivo).toContain('histórico');
  });
  it('usa palavra-chave quando não há histórico', () => {
    expect(sugerirCategoria('Compras no supermercado', cats, [], 'despesa').categoriaId).toBe('c1');
    expect(sugerirCategoria('Farmácia remédio', cats, [], 'despesa').categoriaId).toBe('c3');
  });
  it('descrição genérica ou lixo de OCR não chuta categoria', () => {
    const catsAcademia = [...cats, { id: 'c5', nome: 'academia', tipo: 'despesa' }];
    const txs = [{ descricao: 'e', valor: 10, tipo: 'despesa', categoriaId: 'c5', data: '2026-12-20' }];
    expect(sugerirCategoria('POE eeeeeeeaeaoaoaoaoaooooooooooooooooooo', catsAcademia, txs, 'despesa')).toBeNull();
    expect(sugerirCategoria('Transferência Pix', catsAcademia, txs, 'despesa')).toBeNull();
    expect(sugerirCategoria('Maria Teste Silva', catsAcademia, txs, 'despesa')).toBeNull();
  });
  it('não inventa categoria que não existe', () => {
    expect(sugerirCategoria('Cinema com a família', cats, [], 'despesa')).toBeNull();
  });
});

describe('duplicada', () => {
  const txs = [{ id: 'a', descricao: 'Jogo Bits Leroy Merlin', valor: 22.9, tipo: 'despesa', data: '2026-12-25' }];
  it('acha mesmo valor e descrição perto da data', () => {
    expect(acharDuplicada({ descricao: 'jogo bits leroy merlin', valor: 22.9, tipo: 'despesa', data: '2026-12-26' }, txs)?.id).toBe('a');
  });
  it('não acusa valor diferente nem data longe', () => {
    expect(acharDuplicada({ descricao: 'Jogo Bits Leroy Merlin', valor: 30, tipo: 'despesa', data: '2026-12-26' }, txs)).toBeNull();
    expect(acharDuplicada({ descricao: 'Jogo Bits Leroy Merlin', valor: 22.9, tipo: 'despesa', data: '2027-01-20' }, txs)).toBeNull();
  });
});

describe('orçamento por categoria', () => {
  it('calcula gasto, percentual e alerta', () => {
    const txs = [
      { descricao: 'Mercado', valor: 850, tipo: 'despesa', categoriaId: 'c1', data: '2026-12-10' },
      { descricao: 'Bits', valor: 600, tipo: 'despesa', categoriaId: 'c2', data: '2026-12-11' },
      { descricao: 'Velho', valor: 999, tipo: 'despesa', categoriaId: 'c1', data: '2026-11-10' },
    ];
    const r = resumoOrcamentoCategorias(cats, txs, 2026, 12);
    expect(r[0].nome).toBe('Material de obra');
    expect(r[0].status).toBe('excedido');
    expect(r[1].percentual).toBe(85);
    expect(r[1].status).toBe('alerta');
    expect(r[1].disponivel).toBe(150);
  });
});

describe('alerta de vencimento', () => {
  const hoje = new Date(2026, 11, 26);
  it('conta com vencimento próximo e vencida', () => {
    const lista = proximosVencimentos({ transacoes: [
      { descricao: 'Energia', valor: 180, tipo: 'despesa', vencimento: '2026-12-27' },
      { descricao: 'Internet', valor: 99, tipo: 'despesa', vencimento: '2026-12-24' },
      { descricao: 'Paga', valor: 50, tipo: 'despesa', vencimento: '2026-12-27', pago: true },
      { descricao: 'Longe', valor: 50, tipo: 'despesa', vencimento: '2027-01-10' },
    ] }, { hoje });
    expect(lista.map((v) => v.descricao)).toEqual(['Internet', 'Energia']);
    expect(lista[0].diasRestantes).toBe(-2);
    expect(lista[1].diasRestantes).toBe(1);
  });
  it('recorrente vencendo e ainda não lançada no mês', () => {
    const lista = proximosVencimentos({
      transacoes: [],
      recorrentes: [{ id: 'r1', descricao: 'Aluguel', valor: 1200, ativa: true, dataInicio: '2026-01-28' }],
    }, { hoje });
    expect(lista).toHaveLength(1);
    expect(lista[0].diasRestantes).toBe(2);
    const jaLancada = proximosVencimentos({
      transacoes: [{ descricao: 'Aluguel', valor: 1200, tipo: 'despesa', recorrenteId: 'r1', data: '2026-12-28' }],
      recorrentes: [{ id: 'r1', descricao: 'Aluguel', valor: 1200, ativa: true, dataInicio: '2026-01-28' }],
    }, { hoje });
    expect(jaLancada).toHaveLength(0);
  });
});

describe('relatório mensal', () => {
  it('resume, compara com mês anterior e lista categorias', () => {
    const txs = [
      { descricao: 'Salário', valor: 5000, tipo: 'receita', categoriaId: 'c4', data: '2026-12-05' },
      { descricao: 'Mercado', valor: 800, tipo: 'despesa', categoriaId: 'c1', data: '2026-12-10' },
      { descricao: 'Bits', valor: 200, tipo: 'despesa', categoriaId: 'c2', data: '2026-12-11' },
      { descricao: 'Mercado novembro', valor: 500, tipo: 'despesa', categoriaId: 'c1', data: '2026-11-10' },
    ];
    const texto = relatorioMensalTexto(txs, cats, 2026, 12);
    expect(texto).toContain('dezembro de 2026');
    expect(texto).toContain('Saldo do mês');
    expect(texto).toContain('subiram');
    expect(texto).toContain('Mercado');
    expect(texto).toContain('Maior despesa: Mercado');
  });
});
