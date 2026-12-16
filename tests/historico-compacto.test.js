import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const page = fs.readFileSync('src/features/transactions/TransactionsPage.js','utf8');
const css = fs.readFileSync('src/css/styles.css','utf8');
const sw = fs.readFileSync('public/service-worker.js','utf8');
describe('histórico compacto', () => {
  it('sem mojibake e sem toFixed', () => { expect(page).not.toMatch(/â–|âž/); expect(page).not.toContain('.toFixed(2)'); });
  it('valores pt-BR com vírgula', () => { expect(page).toContain("toLocaleString('pt-BR'"); });
  it('mês do grupo em destaque e item compacto', () => { expect(page).toContain('tx-month-title'); expect(page).toContain('tx-item'); expect(css).toContain('.tx-month-title{color:#fff'); });
  it('sem ponto cinza', () => { expect(page).not.toContain("categoria?.cor || '#6B7280'"); });
  it('cache novo', () => { expect(sw).toContain('compacto-performance'); });
});
