import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = read('src/css/correcao-transacoes-categorias.css');
const tx = read('src/features/transactions/TransactionsPage.js');
const cat = read('src/features/categories/CategoriesPage.js');
const notif = read('src/features/notifications/NotificationsPage.js');
const filters = read('src/features/notifications/utils/filters.js');
const entry = read('src/app/entry.js');
const sw = read('public/service-worker.js');

test('camada de correcao importada por ultimo e SW novo', () => {
  assert.ok(entry.indexOf('correcao-transacoes-categorias.css') > entry.indexOf('correcao-cabecalhos.css'));
  assert.ok(sw.includes('v6.76.0-20261226-transacoes-categorias-notificacoes'));
});

test('barrinha de secao dentro do respiro nas tres abas', () => {
  assert.ok(css.includes('.flex.items-center.gap-2.mb-4:has(>.w-1.h-6)'));
  assert.ok(css.includes('.notif-section-head'));
  assert.ok(css.includes('padding-left:6px'));
});

test('transacoes: busca legivel, grade sem buraco, singular/plural', () => {
  assert.ok(tx.includes('placeholder="Buscar descrição, categoria, valor ou data"'));
  assert.ok(tx.includes('tx-actions-buttons'));
  assert.ok(css.includes('.tx-actions-buttons>button:nth-child(3)'));
  assert.ok(tx.includes("'transação registrada' : 'transações registradas'"));
  assert.ok(tx.includes("'transação' : 'transações'"));
  assert.ok(!tx.includes('${transacoesMes.length} transações'));
});

test('categorias: valor formatado, acoes com rotulo, migrar/corrigir claros', () => {
  assert.ok(cat.includes('<span>R$ ${fmtBRL(0)}</span>'));
  assert.ok(!cat.includes('<span>R$ 0</span>'));
  assert.ok(cat.includes('cat-action-label'));
  assert.ok(!cat.includes('hidden sm:inline'));
  assert.ok(cat.includes('Migrar antigas') && cat.includes('Corrigir tipos'));
  assert.ok(cat.includes('Reparo de dados antigos'));
});

test('notificacoes: portugues claro, caixa de entrada, data pt-BR', () => {
  for (const s of ['Nova transação','Transação atualizada','Transação excluída','Categoria criada','Categoria atualizada','Categoria excluída','Caixa de entrada']) {
    assert.ok(notif.includes(s), s);
  }
  assert.ok(!notif.includes("'Nova Tx'") && !notif.includes('📬 Inbox') && !notif.includes('Inbox vazia'));
  assert.ok(filters.includes("weekday: 'long'") && filters.includes("'Hoje'") && filters.includes("'Ontem'"));
  assert.ok(css.includes('.notif-filter-chip'));
});
