import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');

// Regressão 2026-12-26 (print do Igor Bispo): Categorias & Limites no
// iPhone com cards encostando/cortando nas laterais, título colado na
// borda, botão + cobrindo valor e conteúdo atrás do menu inferior.
describe('dashboard na medida do celular', () => {
  it('camada final existe e vence as anteriores', () => {
    expect(css).toContain('DASHBOARD NA MEDIDA (2026-12-26');
    expect(css.lastIndexOf('DASHBOARD NA MEDIDA')).toBeGreaterThan(
      css.lastIndexOf('Metas no Dashboard/Transações')
    );
  });

  it('sem overflow horizontal e com respiro lateral', () => {
    expect(css).toContain('html,body{overflow-x:clip!important;max-width:100%!important}');
    expect(css).toContain('padding-left:max(14px,env(safe-area-inset-left,0px))!important');
    expect(css).toContain('padding-right:max(14px,env(safe-area-inset-right,0px))!important');
  });

  it('grade de categorias encolhível e cards dentro da margem', () => {
    expect(css).toContain('grid-template-columns:minmax(0,1fr)!important');
    expect(css).toContain('#app-content .dash-summary-wrap .u-card{');
    expect(css).toContain('width:auto!important;max-width:100%!important');
  });

  it('nome encolhe e valor fica inteiro à direita', () => {
    expect(css).toContain('#app-content .dash-summary-wrap .u-card .font-medium{');
    expect(css).toContain('overflow-wrap:anywhere!important');
    expect(css).toContain('flex:0 0 auto!important;white-space:nowrap!important;text-align:right!important');
  });

  it('respiro final maior que menu + botão +, sem cobrir valor', () => {
    expect(css).toContain('--sv-scroll-end-clearance:calc(184px + env(safe-area-inset-bottom,0px))');
    expect(css).toContain('bottom:calc(66px + env(safe-area-inset-bottom,0px))!important');
    expect(css).toContain('#fab-main{width:52px!important;height:52px!important');
  });

  it('cache novo do dashboard na medida', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
