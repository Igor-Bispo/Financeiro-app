import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const css = readFileSync('src/css/styles.css', 'utf8');
const sw = readFileSync('public/service-worker.js', 'utf8');
const layer = css.slice(css.lastIndexOf('PADRÃO COMPACTO EM TODAS AS ABAS'));
describe('padrão compacto em todas as abas', () => {
  it('camada final existe depois do compacto visível', () => {
    expect(css.lastIndexOf('PADRÃO COMPACTO EM TODAS AS ABAS')).toBeGreaterThan(css.lastIndexOf('COMPACTO VISÍVEL'));
  });
  it('seções, resumo, cards e botões iguais nas abas', () => {
    expect(layer).toContain('.settings-section-head');
    expect(layer).toContain('.bg-gradient-to-br');
    expect(layer).toContain('.analytics-summary');
    expect(layer).toContain('.notifications-page button');
    expect(layer).toContain('.settings-card button');
    expect(layer).toContain('min-height:40px');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
