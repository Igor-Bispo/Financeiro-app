import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
const layer = css.slice(css.indexOf('MODAIS INTEIROS ACIMA DO MENU'));

describe('modais inteiros acima do menu (print 20:03)', () => {
  it('camada final vem depois do topo seguro e do ícone/identidade', () => {
    expect(layer.length).toBeGreaterThan(0);
    expect(css.indexOf('MODAIS INTEIROS ACIMA DO MENU')).toBeGreaterThan(
      css.indexOf('TOPO INSTALADO SAFE-AREA')
    );
    expect(css).toContain('padding-top:calc(8px + env(safe-area-inset-top,0px))!important');
  });

  it('fundo do modal acima do menu inferior e do FAB', () => {
    expect(layer).toContain('z-index:20000!important');
    expect(layer).toContain('.servo-confirm-overlay{align-items:center!important;z-index:100000!important}');
  });

  it('cartão termina acima do menu, somando a área segura inferior', () => {
    expect(layer).toContain(
      '--servo-modal-bottom-clearance:calc(68px + env(safe-area-inset-bottom,0px))'
    );
    expect(layer).toContain('var(--servo-modal-bottom-clearance)');
    expect(layer).toContain('max-height:100%!important');
  });

  it('corpo rola por dentro e título/fechar ficam parados', () => {
    expect(layer).toContain('#app-modal>div:has(>.modal-body)');
    expect(layer).toContain('flex-direction:column!important;overflow:hidden!important');
    expect(layer).toMatch(/#app-modal \.modal-body\{[^}]*overflow-y:auto!important/);
    expect(layer).toContain('overscroll-behavior:contain!important');
  });

  it('Atualizar/Cancelar grudados no rodapé visível do modal', () => {
    expect(layer).toContain('#app-modal form>div:last-child:has(>button)');
    expect(layer).toContain('position:sticky!important;bottom:0!important');
    expect(layer).toContain('background:var(--servo-modal-action-bg)!important');
    expect(layer).toContain('.servo-confirm-actions{flex:0 0 auto!important}');
  });

  it('FAB some com modal aberto e não cobre campo', () => {
    expect(layer).toContain('body:has(#app-modal) #fab-container-main');
    expect(layer).toContain('body:has(.servo-confirm-overlay) #fab-container');
    expect(layer).toContain('body.voice-modal-open #fab-container-main');
    expect(layer).toContain('display:none!important;visibility:hidden!important;pointer-events:none!important');
  });

  it('cache novo preservando o escudo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
