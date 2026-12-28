import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getVisualViewportState,
  syncVisualViewport,
  scrollFocusedModalField,
} from '../src/features/ui/visualViewportModal.js';

const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const entry = readFileSync(resolve(process.cwd(), 'src/app/entry.js'), 'utf8');
const sw = readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
const layer = css.slice(css.indexOf('MODAL COM TECLADO ABERTO'));

function fakeInput() {
  return {
    matches: (sel) => sel.includes('input'),
    closest: () => null,
    getBoundingClientRect: () => ({ top: 0, bottom: 40, height: 40 }),
  };
}

function fakeWinDoc({ vvHeight, offsetTop = 0, innerHeight = 844, focused = null }) {
  const classes = new Set();
  const props = {};
  const doc = {
    activeElement: focused,
    documentElement: {
      style: { setProperty: (k, v) => { props[k] = v; } },
      classList: {
        toggle: (name, force) => { force ? classes.add(name) : classes.delete(name); },
        contains: (name) => classes.has(name),
      },
    },
  };
  const win = {
    innerHeight,
    innerWidth: 390,
    visualViewport: { height: vvHeight, width: 390, offsetTop, offsetLeft: 0 },
  };
  return { win, doc, classes, props };
}

describe('modal com teclado aberto no iPhone (print 2026-12-17)', () => {
  it('teclado aberto: altura encolhe, deslocamento entra e keyboard-open liga', () => {
    const { win, doc, classes, props } = fakeWinDoc({
      vvHeight: 460, offsetTop: 180, focused: fakeInput(),
    });
    const state = syncVisualViewport(win, doc);
    expect(state.keyboardOpen).toBe(true);
    expect(props['--app-height']).toBe('460px');
    expect(props['--app-offset-top']).toBe('180px');
    expect(classes.has('keyboard-open')).toBe(true);
  });

  it('sem teclado: sem keyboard-open e deslocamento zerado', () => {
    const { win, doc, classes, props } = fakeWinDoc({
      vvHeight: 844, offsetTop: 0, focused: fakeInput(),
    });
    const state = syncVisualViewport(win, doc);
    expect(state.keyboardOpen).toBe(false);
    expect(props['--app-offset-top']).toBe('0px');
    expect(classes.has('keyboard-open')).toBe(false);
  });

  it('barra do navegador encolhendo sem campo focado nao vira teclado', () => {
    const { win, doc } = fakeWinDoc({ vvHeight: 700, focused: null });
    expect(getVisualViewportState(win, doc).keyboardOpen).toBe(false);
  });

  it('campo focado fora da area visivel rola para dentro, acima das acoes', () => {
    const container = {
      scrollTop: 0,
      getBoundingClientRect: () => ({ top: 100, bottom: 500, height: 400 }),
    };
    const actions = { getBoundingClientRect: () => ({ height: 52 }) };
    const overlay = {
      firstElementChild: container,
      querySelector: () => actions,
    };
    const field = {
      matches: (sel) => sel.includes('input'),
      closest: (sel) => (sel === '.modal-body' ? container : overlay),
      getBoundingClientRect: () => ({ top: 470, bottom: 510, height: 40 }),
    };
    const doc = { activeElement: field };
    expect(scrollFocusedModalField(doc)).toBe(true);
    // fundo visivel = 500 - (52+12) = 436; campo termina em 510 -> rola 74
    expect(container.scrollTop).toBe(74);
  });

  it('entry instala a correcao no lugar da sincronizacao so de altura', () => {
    expect(entry).toContain('installVisualViewportModalFix');
    expect(entry).not.toContain('function syncAppHeight');
  });

  it('CSS ancora o modal na area visivel, nao no topo do layout', () => {
    expect(layer.length).toBeGreaterThan(0);
    expect(layer).toContain('top:var(--app-offset-top,0px)!important');
    expect(layer).toContain('height:var(--app-height,100dvh)!important');
    expect(layer).toContain('width:var(--app-width,100%)!important');
  });

  it('com teclado, folga do menu sai e o cartao usa a area acima dele', () => {
    expect(layer).toContain('html.keyboard-open{--servo-modal-bottom-clearance:10px}');
    expect(layer).toContain('align-items:flex-end!important');
    expect(layer).toContain('max-height:100%!important');
    expect(layer).toContain('scroll-padding-bottom:84px!important');
  });

  it('cache novo para o iPhone pegar a correcao', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });

  it('acoes do modal de confirmacao ficam grudadas acima do teclado', () => {
    expect(layer).toContain('html.keyboard-open .servo-confirm-actions');
    expect(layer).toContain('position:sticky!important;bottom:0!important');
  });
});
