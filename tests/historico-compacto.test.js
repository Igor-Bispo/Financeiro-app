import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const page = fs.readFileSync('src/features/transactions/TransactionsPage.js','utf8');
const css = fs.readFileSync('src/css/styles.css','utf8');
const sw = fs.readFileSync('public/service-worker.js','utf8');
describe('histórico compacto de verdade', () => {
  it('sem mojibake e sem toFixed', () => { expect(page).not.toMatch(/â–|âž/); expect(page).not.toContain('.toFixed(2)'); });
  it('valores pt-BR com vírgula', () => { expect(page).toContain("toLocaleString('pt-BR'"); });
  it('mês e dia em cabeçalhos compactos de uma linha', () => {
    expect(page).toContain('tx-history-head');
    expect(page).toContain('tx-month-head-row');
    expect(page).toContain('tx-day-label');
    expect(css).toContain('HISTÓRICO COMPACTO DE VERDADE');
    expect(css).toContain('#transactions-list .tx-day-header{display:grid!important;grid-template-columns:auto minmax(0,1fr)!important');
    expect(css).toContain('#transactions-list .tx-day-summary{display:flex!important;flex-wrap:nowrap!important');
  });
  it('transação em grade horizontal, sem empilhar em coluna', () => {
    expect(css).toContain('#app-content #transactions-list .list-item.tx-item{display:grid!important;grid-template-columns:30px minmax(0,1fr) auto!important;flex-direction:row!important');
    expect(css).toContain('#app-content #transactions-list .tx-item-side{display:flex!important;flex-direction:row!important');
    expect(css).toContain('#app-content #transactions-list .tx-action{width:34px!important;height:34px!important');
    expect(page).toContain("style=\"display: ${collapsed ? 'none' : 'flex'}\"");
  });
  it('busca usa a mesma linha compacta do histórico', () => {
    expect(page).toContain('tx-filtered-list');
    expect(page).toContain('transacoesMes.map(t => renderTransactionItemHTML(t, ano, mes))');
  });
  it('legível nos dois temas', () => {
    expect(css).toContain('html[data-theme="light"] #transactions-list .tx-month-count');
    expect(css).toContain('html[data-theme="dark"] #transactions-list .tx-month-count');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
