import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { resolve } from 'node:path';
const css = fs.readFileSync(resolve(process.cwd(), 'src/css/correcao-cabecalhos.css'), 'utf8');
const entry = fs.readFileSync(resolve(process.cwd(), 'src/app/entry.js'), 'utf8');
const sw = fs.readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');

describe('correção da tela do print (2026-12-26)', () => {
  it('título de card à esquerda vence a regra de valor .font-bold', () => {
    expect(css).toContain('#app-content .dash-summary-wrap .u-card .bg-gradient-to-r h3.font-bold');
    expect(css).toContain('#app-content .u-card h3.font-bold');
    expect(css).toContain('text-align:left!important');
  });
  it('barrinha do título de seção dentro do respiro', () => {
    expect(css).toContain('#app-content .dash-section-head');
    expect(css).toContain('padding-left:6px!important');
  });
  it('barra inferior sólida nos dois temas', () => {
    expect(css).toContain('html[data-theme="light"] body #static-bottom-nav');
    expect(css).toContain('background:#ffffff!important');
    expect(css).toContain('html[data-theme="dark"] body #static-bottom-nav');
    expect(css).toContain('background:#051226!important');
    expect(css).toContain('backdrop-filter:none!important');
  });
  it('camada importada depois de styles.css e service worker novo', () => {
    expect(entry.indexOf("import '../css/styles.css';")).toBeLessThan(
      entry.indexOf("import '../css/correcao-cabecalhos.css';")
    );
    expect(sw).toContain('v6.76.0-20261226-transacoes-categorias-notificacoes');
  });
});
