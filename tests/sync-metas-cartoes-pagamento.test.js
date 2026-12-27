import { describe, it, expect, beforeEach } from 'vitest';
import { mesclarSemDuplicar, chaveConteudoMeta, chaveConteudoCartao, lerSincronizado } from '../src/features/sync-orcamento/syncOrcamento.js';
import { lerMetas, salvarMetas } from '../src/features/busca-metas/buscaMetas.js';
import { lerCartoes, salvarCartoes, calcularFatura } from '../src/features/cartoes/cartoes.js';
import { dadosFormaPagamento, formaPagamentoInicial } from '../src/features/cartoes/formaPagamento.js';
import { parseComprovante } from '../src/features/importacao/fotoComprovante.js';
import fs from 'node:fs';

describe('sincronização metas/cartões', () => {
  beforeEach(() => {
    localStorage.clear();
    window.appState = { currentBudget: null, currentUser: null };
  });

  it('migração une sem duplicar por id nem conteúdo', () => {
    const nuvem = [{ id: 'm1', nome: 'Viagem', alvo: 50000, guardado: 20000, prazo: null }];
    const local = [
      { id: 'm1', nome: 'Viagem', alvo: 50000, guardado: 20000, prazo: null },
      { id: 'outro-id', nome: 'viagem', alvo: 50000, guardado: 20000, prazo: null },
      { id: 'm2', nome: 'Reserva', alvo: 5000, guardado: 0, prazo: null },
    ];
    const r = mesclarSemDuplicar(nuvem, local, chaveConteudoMeta);
    expect(r).toHaveLength(2);
    expect(r.map((m) => m.nome)).toEqual(['Viagem', 'Reserva']);
  });

  it('cartão duplicado por conteúdo não entra duas vezes', () => {
    const c = { id: 'c1', nome: 'Principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 };
    const r = mesclarSemDuplicar([c], [{ ...c, id: 'c2' }], chaveConteudoCartao);
    expect(r).toHaveLength(1);
  });

  it('leitura usa a nuvem do orçamento (mesmo número para membros)', () => {
    window.appState.currentBudget = {
      id: 'orc-1',
      metasSync: [{ id: 'm-nuvem', nome: 'Da nuvem', alvo: 1000, guardado: 10, prazo: null }],
      cartoesSync: [{ id: 'c-nuvem', nome: 'Nuvem', limite: 2000, diaFechamento: 10, diaVencimento: 20 }],
    };
    localStorage.setItem('servo-metas-orc-1', JSON.stringify([{ id: 'm-local', nome: 'Local', alvo: 1, guardado: 0 }]));
    expect(lerMetas('orc-1')[0].nome).toBe('Da nuvem');
    expect(lerCartoes('orc-1')[0].nome).toBe('Nuvem');
    // Outro orçamento não vaza
    expect(lerSincronizado('orc-2', 'metasSync', () => [])).toEqual([]);
  });

  it('salvar atualiza estado otimista e cache local', () => {
    window.appState.currentBudget = { id: 'orc-1' };
    salvarMetas('orc-1', [{ id: 'm1', nome: 'Reserva', alvo: 5000, guardado: 100, prazo: null }]);
    expect(window.appState.currentBudget.metasSync).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('servo-metas-orc-1'))).toHaveLength(1);
    salvarCartoes('orc-1', [{ id: 'c1', nome: 'Principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 }]);
    expect(window.appState.currentBudget.cartoesSync[0].nome).toBe('Principal');
  });
});

describe('forma de pagamento', () => {
  it('crédito guarda cartão; outras formas limpam vínculo; receita limpa tudo', () => {
    expect(dadosFormaPagamento('cartao-credito', 'c1', 'despesa', 'avista'))
      .toEqual({ formaPagamento: 'cartao-credito', cartaoId: 'c1' });
    expect(dadosFormaPagamento('pix', 'c1', 'despesa', 'avista'))
      .toEqual({ formaPagamento: 'pix', cartaoId: null });
    expect(dadosFormaPagamento('cartao-credito', 'c1', 'receita', 'avista'))
      .toEqual({ formaPagamento: null, cartaoId: null });
    expect(dadosFormaPagamento('pix', null, 'despesa', 'parcelada'))
      .toEqual({ formaPagamento: 'cartao-credito', cartaoId: null });
  });

  it('legado parcelado abre como crédito', () => {
    expect(formaPagamentoInicial({ parcelaGrupoId: 'g1' })).toBe('cartao-credito');
    expect(formaPagamentoInicial({})).toBe('');
  });

  it('compra à vista no cartão entra na fatura do cartão certo', () => {
    const cartao = { id: 'c1', nome: 'Principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 };
    const outro = { id: 'c2', nome: 'Outro', limite: 3000, diaFechamento: 25, diaVencimento: 5 };
    const txs = [{ descricao: 'Mercado', valor: 400, tipo: 'despesa', data: '2026-12-20', formaPagamento: 'cartao-credito', cartaoId: 'c1' }];
    const hoje = new Date(2026, 11, 21);
    expect(calcularFatura(cartao, txs, hoje).faturaAtual).toBe(400);
    expect(calcularFatura(outro, txs, hoje, { incluirSemVinculo: false }).faturaAtual).toBe(0);
  });

  it('comprovante Pix pré-preenche forma pix', () => {
    const r = parseComprovante('Pix enviado\nValor R$ 150,00\n25/12/2026');
    expect(r.formaPagamento).toBe('pix');
  });

  it('modal e foto têm selects de forma/cartão', () => {
    const modal = fs.readFileSync('src/js/showAddTransactionModal.js', 'utf8');
    const foto = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(modal).toContain('formaPagamentoHtml');
    expect(modal).toContain('dadosFormaPagamento');
    expect(foto).toContain('formaPagamentoHtml');
    expect(foto).toContain('dadosFormaPagamento');
  });
});
