// Modal acompanhando a área visível real (teclado do iPhone).
//
// Print de Igor Bispo (2026-12-17): ao editar uma categoria e abrir o
// teclado, o modal era jogado para cima e quase não dava para ver.
// Causa: só a altura do visualViewport era sincronizada (--app-height).
// No Safari do iPhone o teclado também desloca a área visível
// (visualViewport.offsetTop > 0) e o modal fixo, ancorado no topo do
// layout, ficava cortado atrás da barra de endereço, com a folga do
// menu inferior (68px) empurrando o cartão ainda mais para cima.
//
// Correção: sincronizar altura E deslocamento, marcar
// html.keyboard-open quando o teclado está aberto e rolar o campo
// focado para dentro da área rolável do modal, acima das ações.

const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
const MODAL_SELECTOR =
  '#app-modal, .modal-overlay, [id*="modal-overlay"], [class*="modal-overlay"], .servo-confirm-overlay';
const KEYBOARD_MIN_SHRINK_PX = 120;

export function isEditableElement(el) {
  if (!el || typeof el.matches !== 'function') return false;
  try {
    return el.matches(EDITABLE_SELECTOR);
  } catch {
    return false;
  }
}

export function getVisualViewportState(win, doc) {
  const vv = win?.visualViewport || null;
  const height = Math.round(vv?.height || win?.innerHeight || 0);
  const width = Math.round(vv?.width || win?.innerWidth || 0);
  const offsetTop = Math.round(vv?.offsetTop || 0);
  const offsetLeft = Math.round(vv?.offsetLeft || 0);
  const layoutHeight = Math.round(win?.innerHeight || height);
  const shrink = layoutHeight - height;
  const focused = doc?.activeElement || null;
  const keyboardOpen =
    height > 0 && shrink > KEYBOARD_MIN_SHRINK_PX && isEditableElement(focused);
  return { height, width, offsetTop, offsetLeft, layoutHeight, shrink, keyboardOpen };
}

export function syncVisualViewport(win = window, doc = document) {
  const state = getVisualViewportState(win, doc);
  try {
    const root = doc?.documentElement;
    if (root) {
      if (state.height > 0) {
        root.style.setProperty('--app-height', `${state.height}px`);
      }
      if (state.width > 0) {
        root.style.setProperty('--app-width', `${state.width}px`);
      }
      root.style.setProperty('--app-offset-top', `${state.offsetTop}px`);
      root.style.setProperty('--app-offset-left', `${state.offsetLeft}px`);
      root.classList.toggle('keyboard-open', state.keyboardOpen);
    }
  } catch {}
  return state;
}

// Rola o campo focado para dentro do corpo rolável do modal, sem ficar
// atrás da fileira de ações grudada no rodapé (Atualizar/Cancelar).
export function scrollFocusedModalField(doc = document) {
  try {
    const field = doc?.activeElement;
    if (!isEditableElement(field) || typeof field.closest !== 'function') {
      return false;
    }
    const overlay = field.closest(MODAL_SELECTOR);
    if (!overlay) return false;
    const container =
      field.closest('.modal-body') ||
      field.closest('.servo-confirm-card') ||
      overlay.firstElementChild ||
      overlay;
    if (!container || typeof container.getBoundingClientRect !== 'function') {
      return false;
    }
    const fieldRect = field.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const actions = overlay.querySelector(
      'form > div:last-child:has(> button), .modal-footer, .servo-confirm-actions'
    );
    const actionsHeight = actions
      ? actions.getBoundingClientRect().height + 12
      : 76;
    const visibleTop = containerRect.top + 12;
    const visibleBottom = containerRect.bottom - actionsHeight;
    let delta = 0;
    if (fieldRect.bottom > visibleBottom) {
      delta = fieldRect.bottom - visibleBottom;
    } else if (fieldRect.top < visibleTop) {
      delta = fieldRect.top - visibleTop;
    }
    if (delta !== 0 && typeof container.scrollTop === 'number') {
      container.scrollTop += delta;
      return true;
    }
    return delta === 0;
  } catch {
    return false;
  }
}

export function installVisualViewportModalFix(win = window, doc = document) {
  if (!win || !doc) return () => {};
  let timers = [];
  const scheduleFieldScroll = () => {
    timers.forEach((t) => win.clearTimeout(t));
    // O teclado do iPhone anima: conferir de novo quando assentar.
    timers = [60, 320].map((ms) =>
      win.setTimeout(() => {
        syncVisualViewport(win, doc);
        scrollFocusedModalField(doc);
      }, ms)
    );
  };
  const onViewportChange = () => {
    const state = syncVisualViewport(win, doc);
    if (state.keyboardOpen) scheduleFieldScroll();
  };
  const onFocusIn = (event) => {
    if (isEditableElement(event?.target)) {
      syncVisualViewport(win, doc);
      scheduleFieldScroll();
    }
  };

  syncVisualViewport(win, doc);
  try {
    win.addEventListener('resize', onViewportChange);
    win.addEventListener('orientationchange', onViewportChange);
    if (win.visualViewport) {
      win.visualViewport.addEventListener('resize', onViewportChange);
      win.visualViewport.addEventListener('scroll', onViewportChange);
    }
    doc.addEventListener('focusin', onFocusIn, true);
  } catch {}

  return () => {
    timers.forEach((t) => win.clearTimeout(t));
    try {
      win.removeEventListener('resize', onViewportChange);
      win.removeEventListener('orientationchange', onViewportChange);
      if (win.visualViewport) {
        win.visualViewport.removeEventListener('resize', onViewportChange);
        win.visualViewport.removeEventListener('scroll', onViewportChange);
      }
      doc.removeEventListener('focusin', onFocusIn, true);
    } catch {}
  };
}

export default installVisualViewportModalFix;
