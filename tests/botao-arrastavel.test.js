import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const fab = readFileSync(resolve(process.cwd(), 'src/js/ui/FAB.js'), 'utf8');
const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');

// Pedido do Igor Bispo em 2026-12-26: botão + arrastável, toque curto
// abre o menu, soltar encosta na lateral mais próxima dentro da área
// segura, posição lembrada no aparelho e menu sempre visível.
describe('botão + arrastável', () => {
  it('limiar separa toque de arrasto e clique pós-arrasto é suprimido', () => {
    expect(fab).toContain('const DRAG_THRESHOLD = 8;');
    expect(fab).toContain('suppressClickUntil = Date.now() + 350;');
    expect(fab).toContain('if (Date.now() < suppressClickUntil) return;');
  });

  it('arrasto por Pointer Events com captura e sem rolar a página', () => {
    expect(fab).toContain("mainButton.addEventListener('pointerdown', onPointerDown);");
    expect(fab).toContain("mainButton.addEventListener('pointermove', onPointerMove);");
    expect(fab).toContain('setPointerCapture');
    expect(css).toContain('#fab-main{touch-action:none!important');
  });

  it('snap na lateral mais próxima, fora do menu inferior', () => {
    expect(fab).toContain('function snapFab()');
    expect(fab).toContain('const FAB_NAV_CLEAR = 66;');
    expect(fab).toContain("placeFab(onLeft ? lim.minX : lim.maxX, rect.top)");
  });

  it('posição lembrada no aparelho e reaplicada ao girar a tela', () => {
    expect(fab).toMatch(/const FAB_POS_KEY = 'servo-fab-pos(-v\d+)?';/);
    expect(fab).toContain('localStorage.setItem(FAB_POS_KEY');
    expect(fab).toContain('applySavedFabPos();');
    expect(fab).toContain("window.addEventListener('orientationchange', onResize);");
  });

  it('menu ancorado ao botão e inteiro na tela, em qualquer lateral/altura', () => {
    // Menu fora do fluxo: posição do retângulo real do botão + clamp x/y.
    expect(fab).toContain('function positionMenu()');
    expect(fab).toContain('position: fixed !important;');
    expect(fab).toContain('let x = onLeft ? btn.left : btn.right - menuW;');
    expect(fab).toContain('const fitsAbove = btn.top - GAP - menuH >= EDGE;');
    expect(fab).toContain('const fitsBelow = btn.bottom + GAP + menuH <= bottomLimit;');
    expect(fab).toContain('Math.max(EDGE, w - menuW - EDGE)');
    expect(fab).toContain('Math.max(EDGE, bottomLimit - menuH)');
    expect(fab).toContain('positionMenu();');
    expect(css).toContain('#fab-actions{max-height:calc(100dvh - 140px)!important');
  });

  it('cache novo do menu do + na tela', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
