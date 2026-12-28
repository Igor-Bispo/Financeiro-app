import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const page = fs.readFileSync('src/features/recorrentes/RecorrentesPage.js','utf8');
const css = fs.readFileSync('src/css/styles.css','utf8');
const sw = fs.readFileSync('public/service-worker.js','utf8');
describe('recorrentes compacto', () => {
  it('resumo em 3 colunas', () => {
    expect(page).toContain('rec-summary-grid');
    expect(css).toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
  });
  it('status sem quebrar letra', () => {
    expect(page).toContain('rec-status rec-status--applied');
    expect(css).toContain('.rec-status{white-space:nowrap');
    expect(css).toContain('word-break:normal');
  });
  it('lista densa com ações', () => {
    expect(page).toContain('rec-item-actions');
    expect(css).toContain('.rec-action{width:40px');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
