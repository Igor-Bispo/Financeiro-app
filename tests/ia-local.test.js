import { describe, it, expect } from 'vitest';
import {
  categoriaAprendida, lancamentosSuspeitos, resumoIaTexto,
  sugestoesIa, responderAjuda, conferirComprovante,
} from '../src/features/ia-local/iaLocal.js';

const categorias = [
  { id: 'mercado', nome: 'Mercado', tipo: 'despesa' },
  { id: 'transporte', nome: 'Transporte', tipo: 'despesa' },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa' },
];
const historico = [
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `m${i}`, descricao: 'Atacadão compra do mês', valor: 300 + i, tipo: 'despesa',
    categoriaId: 'mercado', data: `2026-0${i + 1}-10`,
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `t${i}`, descricao: 'Posto gasolina carro', valor: 150 + i, tipo: 'despesa',
    categoriaId: 'transporte', data: `2026-0${i + 1}-12`,
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    id: `s${i}`, descricao: 'Farmácia remédio', valor: 80 + i, tipo: 'despesa',
    categoriaId: 'saude', data: `2026-0${i + 1}-15`,
  })),
];

describe('IA local — categoria aprendida', () => {
  it('aprende do histórico no aparelho', () => {
    const r = categoriaAprendida('compra atacadao', categorias, historico, 'despesa');
    expect(r?.categoriaId).toBe('mercado');
    expect(r.confianca).toBeGreaterThanOrEqual(55);
  });
  it('sem histórico suficiente não chuta', () => {
    expect(categoriaAprendida('compra atacadao', categorias, historico.slice(0, 3), 'despesa')).toBeNull();
  });
  it('palavra desconhecida não chuta', () => {
    expect(categoriaAprendida('xyzabc qwerty', categorias, historico, 'despesa')).toBeNull();
  });
});

describe('IA local — suspeitos', () => {
  it('aponta valor muito acima do normal e sem categoria', () => {
    const tx = [...historico,
      { id: 'x1', descricao: 'Atacadão compra do mês', valor: 306832.66, tipo: 'despesa', categoriaId: 'mercado', data: '2026-12-10' },
      { id: 'x2', descricao: 'Coisa estranha', valor: 90, tipo: 'despesa', categoriaId: null, data: '2026-12-11' },
    ];
    const s = lancamentosSuspeitos(tx, categorias, 2026, 12);
    expect(s.some((i) => i.id === 'x1')).toBe(true);
    expect(s.some((i) => i.id === 'x2' && i.motivos.join(' ').includes('sem categoria'))).toBe(true);
  });
  it('mês normal sem suspeito', () => {
    const tx = [{ id: 'n1', descricao: 'Atacadão', valor: 310, tipo: 'despesa', categoriaId: 'mercado', data: '2026-12-10' }];
    expect(lancamentosSuspeitos([...historico, ...tx], categorias, 2026, 12)).toEqual([]);
  });
});

describe('IA local — resumo e sugestões', () => {
  it('resumo usa só números calculados, inclusive negativo', () => {
    const texto = resumoIaTexto({
      nomeMes: 'dezembro de 2026',
      resumo: { receitas: 0, despesas: 1000, saldo: -1000, quantidade: 3, despesasPorCategoria: [{ categoria: 'Mercado', total: 700, percentual: 70 }] },
      analise: { comparacao: { temBase: false }, ritmo: { ehMesCorrente: true, livre: -1200, recuperarPorDia: 240 } },
    });
    expect(texto).toContain('Faltou');
    expect(texto).toContain('Mercado');
    expect(texto).toContain('recupere');
  });
  it('sugestões vêm da análise', () => {
    const s = sugestoesIa({ recomendacoes: ['Corte X'], alertas: [{ nivel: 'critico', texto: 'Alerta Y' }, { nivel: 'ok', texto: 'ok' }] });
    expect(s).toEqual(['Corte X', 'Alerta Y']);
  });
});

describe('IA local — ajuda e comprovante', () => {
  it('responde pergunta do guia localmente', () => {
    expect(responderAjuda('como funciona o saldo livre?').resposta).toContain('Análise');
    expect(responderAjuda('xyz').resposta).toContain('Aprender a usar');
  });
  it('confere comprovante com valor de saldo e duplicada', () => {
    const r = conferirComprovante(
      { descricao: 'Atacadão compra do mês', valor: 100000, tipo: 'despesa' }, historico, categorias);
    expect(r.avisos.join(' ')).toContain('saldo ou limite');
    const dup = conferirComprovante(
      { descricao: 'Atacadão compra do mês', valor: 300, tipo: 'despesa' },
      [{ id: 'd1', descricao: 'Atacadão compra do mês', valor: 300, tipo: 'despesa', categoriaId: 'mercado', data: new Date().toISOString().slice(0, 10) }],
      categorias);
    expect(dup.avisos.join(' ')).toContain('já existe');
  });
});
