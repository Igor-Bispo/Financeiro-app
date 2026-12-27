import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FAB } from '../src/js/ui/FAB.js';
import {
  renderFilteredTransactions,
  loadMoreFilteredTransactions,
  loadMoreDayGroups,
} from '../src/features/transactions/TransactionsPage.js';

// Usabilidade (2026-12-27): + em 2 toques seguros sem esconder opções,
// valor focado + última categoria, e Transações paginada/incremental.
describe('botão + em 2 toques, sem esconder Receita/foto/falar ou escrever', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('1º toque abre o menu completo com Despesa primeiro; 2º toque abre Despesa', () => {
    window.showAddTransactionModal = vi.fn();
    document.body.appendChild(FAB());
    document.getElementById('fab-main').click(); // 1º toque: NÃO abre modal direto
    expect(window.showAddTransactionModal).not.toHaveBeenCalled();
    const ids = [...document.querySelectorAll('#fab-actions button')].map((b) => b.id);
    expect(ids).toEqual(['fab-despesa', 'fab-receita', 'fab-falar-escrever', 'fab-foto-pdf',
      'fab-colar-whatsapp', 'fab-extrato', 'fab-recorrente']);
    document.getElementById('fab-despesa').click(); // 2º toque
    expect(window.showAddTransactionModal).toHaveBeenCalledWith({ tipo: 'despesa' });
  });
});

describe('modal novo: valor focado e última categoria', () => {
  const categories = [
    { id: 'cat-mercado', nome: 'Mercado' },
    { id: 'cat-transporte', nome: 'Transporte' },
    { id: 'cat-salario', nome: 'Salário' },
  ];
  beforeEach(async () => {
    document.body.innerHTML = '';
    localStorage.clear();
    window.appState = {
      categories,
      transactions: [
        { id: 't1', descricao: 'Ônibus', tipo: 'despesa', valor: 10, categoriaId: 'cat-transporte', data: '2026-12-20' },
        { id: 't2', descricao: 'Feira', tipo: 'despesa', valor: 50, categoriaId: 'cat-mercado', data: '2026-12-26' },
        { id: 't3', descricao: 'Pagamento', tipo: 'receita', valor: 100, categoriaId: 'cat-salario', data: '2026-12-25' },
      ],
      currentBudget: { id: 'b1' }, currentUser: { uid: 'u1' },
    };
    await import('../src/js/showAddTransactionModal.js');
  });

  it('Despesa nova abre com valor focado (teclado decimal) e última categoria de despesa', () => {
    window.showAddTransactionModal({ tipo: 'despesa' });
    const valor = document.querySelector('#valor');
    expect(document.activeElement).toBe(valor);
    expect(valor.getAttribute('inputmode')).toBe('decimal');
    expect(document.querySelector('#categoriaId').value).toBe('cat-mercado');
  });

  it('categoria guardada no aparelho vence o histórico; trocar o tipo reaplica a do tipo', () => {
    localStorage.setItem('servo-ultima-categoria-v1', JSON.stringify({ despesa: 'cat-transporte' }));
    window.showAddTransactionModal({ tipo: 'despesa' });
    expect(document.querySelector('#categoriaId').value).toBe('cat-transporte');
    const tipo = document.querySelector('#tipo');
    tipo.value = 'receita';
    tipo.dispatchEvent(new Event('change'));
    expect(document.querySelector('#categoriaId').value).toBe('cat-salario');
  });

  it('categoria explícita (foto/voz) e edição não são sobrescritas nem roubam o foco', () => {
    window.showAddTransactionModal({ tipo: 'despesa', descricao: 'Uber', valor: 30, categoriaId: 'cat-transporte' });
    expect(document.querySelector('#categoriaId').value).toBe('cat-transporte');
    document.querySelector('.modal')?.remove();
    document.body.innerHTML = '';
    window.showAddTransactionModal({ id: 't2', tipo: 'despesa', descricao: 'Feira', valor: 50, categoriaId: 'cat-mercado' });
    expect(document.activeElement).not.toBe(document.querySelector('#valor'));
  });
});

describe('Transações: busca paginada e render incremental', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.appState = { categories: [], transactions: [] };
  });

  const makeTxs = (n) => Array.from({ length: n }, (_, i) => ({
    id: `tx-${i}`, descricao: `Item ${i}`, tipo: 'despesa', valor: 1, data: '2026-12-01',
  }));

  it('busca rende só o 1º lote (30) e o botão mostra os restantes', () => {
    document.body.innerHTML = `<div id="transactions-list">${renderFilteredTransactions(makeTxs(75))}</div>`;
    expect(document.querySelectorAll('.tx-filtered-list .list-item')).toHaveLength(30);
    expect(document.getElementById('tx-filtered-more').textContent).toContain('45 restantes');
  });

  it('mostrar mais acrescenta sem redesenhar os itens já na tela', () => {
    document.body.innerHTML = `<div id="transactions-list">${renderFilteredTransactions(makeTxs(75))}</div>`;
    const primeiroAntes = document.querySelector('.tx-filtered-list .list-item');
    loadMoreFilteredTransactions();
    expect(document.querySelectorAll('.tx-filtered-list .list-item')).toHaveLength(60);
    // mesmo nó de antes: incremental, não remontou a lista
    expect(document.querySelector('.tx-filtered-list .list-item')).toBe(primeiroAntes);
    expect(document.getElementById('tx-filtered-more').textContent).toContain('15 restantes');
    loadMoreFilteredTransactions();
    expect(document.querySelectorAll('.tx-filtered-list .list-item')).toHaveLength(75);
    expect(document.getElementById('tx-filtered-more')).toBeNull();
    loadMoreFilteredTransactions(); // além do fim: nada quebra
    expect(document.querySelectorAll('.tx-filtered-list .list-item')).toHaveLength(75);
  });

  it('carregar mais dias entra antes do botão/sentinel, não depois', () => {
    const ym = '2026-12';
    document.body.innerHTML = `
      <div id="tx-day-items-${ym}">
        <div class="tx-day-group">dia inicial</div>
        <div class="mt-3 flex justify-center"><button id="more-days-${ym}">Carregar mais dias</button></div>
        <div id="scroll-sentinel-${ym}"></div>
      </div>`;
    const keys = ['2026-12-03', '2026-12-02', '2026-12-01'];
    const groups = Object.fromEntries(keys.map((k) => [k,
      [{ t: { id: `t-${k}`, descricao: `TX ${k}`, tipo: 'despesa', valor: 10 }, d: new Date(k) }]]));
    window.__txGroupCache = { [ym]: { keys, groups, nextIndex: 1, ano: 2026, mes: 12 } };
    loadMoreDayGroups(ym);
    const filhos = [...document.getElementById(`tx-day-items-${ym}`).children];
    const idxBotao = filhos.findIndex((el) => el.querySelector?.(`#more-days-${ym}`));
    const idxSentinel = filhos.findIndex((el) => el.id === `scroll-sentinel-${ym}`);
    const idxUltimoDia = filhos.map((el) => el.className).lastIndexOf('tx-day-group');
    expect(idxUltimoDia).toBeGreaterThan(0);
    expect(idxUltimoDia).toBeLessThan(idxBotao);
    expect(idxBotao).toBeLessThan(idxSentinel);
  });
});
