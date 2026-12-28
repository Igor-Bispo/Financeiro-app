import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');

describe('topo cortado no app instalado (print 20:00)', () => {
  it('conteúdo soma safe-area-inset-top ao respiro de 8px', () => {
    expect(css).toContain('TOPO INSTALADO SAFE-AREA');
    expect(css).toMatch(
      /#app-content,\.content-area,main\{\s*padding-top:calc\(8px \+ env\(safe-area-inset-top,0px\)\)!important;/
    );
    expect(css).toContain(
      'scroll-padding-top:calc(8px + env(safe-area-inset-top,0px))!important'
    );
  });

  it('camada do topo vem depois do padding compacto que cortava', () => {
    const compacto = css.indexOf('#app-content{padding:8px 10px 16px!important');
    const topo = css.indexOf('TOPO INSTALADO SAFE-AREA');
    expect(compacto).toBeGreaterThan(-1);
    expect(topo).toBeGreaterThan(compacto);
  });

  it('CSS crítico já nasce com o respiro superior (sem piscar cortado)', () => {
    expect(html).toContain(
      '#app-content{padding-top:calc(8px + env(safe-area-inset-top,0px))!important}'
    );
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('black-translucent');
  });

  it('login, carregamento e modais também respeitam o topo', () => {
    expect(css).toMatch(
      /#login-page,#loading-page\{\s*padding-top:calc\(20px \+ env\(safe-area-inset-top,0px\)\)!important\}/
    );
    expect(css).toContain(
      'padding-top:calc(10px + env(safe-area-inset-top,0px))!important'
    );
    expect(css).toContain(
      'padding-top:calc(18px + env(safe-area-inset-top,0px))'
    );
  });

  it('fundo atrás do relógio nos dois temas, sem bloquear toque', () => {
    expect(css).toMatch(/body::before\{content:"";position:fixed;top:0;left:0;right:0;/);
    expect(css).toContain('height:env(safe-area-inset-top,0px);z-index:8999;pointer-events:none;');
    expect(css).toContain('html[data-theme="light"] body::before{background:#eef4fb}');
    expect(css).toContain('html[data-theme="dark"] body::before{background:#040b1a}');
  });

  it('menu inferior intacto e cache novo', () => {
    expect(html).toContain('calc(2px + env(safe-area-inset-bottom,0px))');
    expect(css).toContain('#static-bottom-nav{padding:1px 1px calc(1px + env(safe-area-inset-bottom,0px))!important}');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
