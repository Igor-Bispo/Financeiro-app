import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
describe('respiro final acima do menu + FAB', () => {
  it('espaçador real no fim da rolagem, maior que menu+FAB', () => {
    expect(html).toContain('#app-content::after');
    expect(html).toContain('152px + env(safe-area-inset-bottom');
    expect(css).toContain('--st-scroll-end-clearance:calc(112px');
    expect(css).toContain('#app-content::after');
    // camada final vence o padding de 104px do app-shell
    expect(css.lastIndexOf('--st-scroll-end-clearance')).toBeGreaterThan(css.lastIndexOf('padding-bottom:104px'));
  });
  it('roladores internos e modais com respiro próprio', () => {
    expect(css).toContain('#app-content .overflow-y-auto');
    expect(css).toContain('.modal-content,.modal>div');
  });
  it('cache novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
