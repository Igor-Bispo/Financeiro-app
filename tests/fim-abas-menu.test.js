import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');

// Regressão 2026-12-17: após a padronização (menu 52px, FAB 56px), o menu
// inferior cobria o fim das abas ao rolar até o fim. A reserva antiga de
// 112px era da era compacta (menu ~46px, FAB 44px).
describe('fim das abas acima do menu inferior', () => {
  it('reserva final maior que menu (57px) + FAB (topo a 120px) + respiro', () => {
    expect(css).toContain('--sv-scroll-end-clearance:calc(152px + env(safe-area-inset-bottom,0px))');
    expect(css).toContain('height:var(--sv-scroll-end-clearance)!important');
    expect(css).toContain('scroll-padding-bottom:var(--sv-scroll-end-clearance)!important');
  });

  it('padding inferior real dentro do conteúdo de todas as abas', () => {
    expect(css).toContain('#app-content .content-spacing{padding-bottom:16px!important}');
    expect(css).toContain('padding-bottom:16px!important');
  });

  it('camada do fim das abas é a última e vence a padronização', () => {
    expect(css.lastIndexOf('--sv-scroll-end-clearance')).toBeGreaterThan(
      css.lastIndexOf('PADRONIZAÇÃO VISUAL ÚNICA')
    );
    expect(css.lastIndexOf('--sv-scroll-end-clearance')).toBeGreaterThan(
      css.lastIndexOf('--st-scroll-end-clearance:calc(112px')
    );
  });

  it('CSS crítico do index já nasce com a reserva nova', () => {
    expect(html).toContain('height:calc(152px + env(safe-area-inset-bottom,0px))');
    expect(html).toContain('scroll-padding-bottom:calc(152px + env(safe-area-inset-bottom,0px))');
    expect(html).not.toContain('112px + env(safe-area-inset-bottom');
  });

  it('menu continua com 7 itens e FAB de 56px', () => {
    expect((html.match(/data-route=/g) || []).length).toBe(7);
    expect(css).toContain('#fab-main{width:56px!important;height:56px!important');
  });

  it('Configurações: Remover compacto não espreme nome/e-mail do membro', () => {
    expect(css).toContain('#app-content .budget-member-info{flex:1 1 auto!important;min-width:0!important}');
    expect(css).toContain('button.budget-member-remove');
    expect(css).toContain('width:auto!important;flex:0 0 auto!important;min-height:40px!important');
  });

  it('Configurações: convite e ações do orçamento em colunas iguais', () => {
    expect(css).toContain('#app-content .received-invitation-actions{');
    expect(css).toContain('#app-content .budget-row-actions{');
    expect(css).toContain('grid-template-columns:repeat(2,minmax(0,1fr))!important');
  });

  it('cache novo do fim das abas', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
