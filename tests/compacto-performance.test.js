import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
const layer = css.slice(css.lastIndexOf('COMPACTO + PERFORMANCE'));
describe('compacto + performance celular', () => {
  it('cabeçalho, cards e listas densos com toque >=40px', () => {
    expect(layer).toContain('min-height:44px!important;padding:8px 12px');
    expect(layer).toContain('padding:12px!important;border-radius:16px');
    expect(layer).toContain('.tx-action{min-width:40px!important;min-height:40px!important}');
    expect(layer).toContain('#app-content .mb-8{margin-bottom:12px!important}');
  });
  it('menu compacto e FAB menor', () => {
    expect(html).toContain('min-height:52px');
    expect(layer).toContain('width:44px!important;height:44px!important');
    expect(layer).toContain('--st-scroll-end-clearance:calc(112px');
  });
  it('performance: sem blur pesado nem will-change', () => {
    expect(layer).toContain('backdrop-filter:none!important');
    expect(layer).toContain('will-change:auto!important');
    expect(layer).toContain('content-visibility:auto');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
