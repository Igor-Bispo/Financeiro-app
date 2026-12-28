import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const page = fs.readFileSync('src/features/categories/CategoriesPage.js','utf8');
const css = fs.readFileSync('src/css/styles.css','utf8');
const sw = fs.readFileSync('public/service-worker.js','utf8');
describe('categorias compacto', () => {
  it('resumo em grade compacta lado a lado', () => {
    expect(page).toContain('cat-metrics-grid');
    expect(page).toContain('cat-totals-grid');
    expect(css).toContain('grid-template-columns:repeat(4,minmax(0,1fr))');
    expect(css).toContain('.cat-totals-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))');
  });
  it('valores pt-BR com vírgula e milhar, sem toFixed(2)', () => {
    expect(page).toContain("toLocaleString('pt-BR'");
    expect(page).not.toContain('.toFixed(2)');
    expect(page).toContain('fmtBRL(totalGastoDespesas)');
  });
  it('lista densa com ações claras', () => {
    expect(page).toContain('cat-item');
    expect(page).toContain('cat-actions');
    expect(css).toContain('.cat-action{width:40px');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
