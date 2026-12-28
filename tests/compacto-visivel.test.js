import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const dash = readFileSync(resolve(process.cwd(), 'src/features/dashboard/DashboardSimple.js'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
const layer = css.slice(css.lastIndexOf('COMPACTO VISÍVEL'));
describe('compacto visível', () => {
  it('dashboard lado a lado e baixo', () => {
    expect(dash).toContain('grid-cols-2 gap-4 dash-money-grid');
    expect(layer).toContain('.dash-money-grid{grid-template-columns:1fr 1fr!important');
    expect(layer).toContain('.dash-overview{padding:10px!important');
    expect(layer).toContain('min-height:36px!important;padding:5px 10px');
  });
  it('listas baixas, menu e FAB menores, toque preservado', () => {
    expect(layer).toContain('.tx-item{padding:5px 8px!important');
    expect(layer).toContain('.tx-action{min-width:40px!important;min-height:40px!important');
    expect(html).toContain('min-height:52px');
    expect(layer).toContain('width:44px!important;height:44px!important');
    expect(layer).toContain('--st-scroll-end-clearance:calc(112px');
  });
  it('cache novo', () => { expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/); });
});
