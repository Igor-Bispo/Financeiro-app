// Modal de confirmação/aviso próprio do Servo Finanças.
// Substitui confirm()/alert() nativos do navegador (que mostram o nome do
// site e botão "OK" genérico) por um modal no padrão do app, claro e escuro,
// com título do que vai acontecer, consequência e botão com nome da ação.

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanActionLabel(label, fallback) {
  const text = String(label || '').trim().replace(/^sim,\s*/i, '');
  if (!text || /^ok$/i.test(text) || /^confirmar$/i.test(text)) return fallback;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isDanger(options) {
  if (options?.variant === 'danger' || options?.danger === true) return true;
  const color = String(options?.confirmColor || '');
  return /red|rose|danger/i.test(color);
}

let openCount = 0;

function buildModal({ title, message, confirmText, cancelText, danger, icon, single }) {
  const overlay = document.createElement('div');
  overlay.className = 'servo-confirm-overlay';
  overlay.setAttribute('data-servo-confirm', '1');
  const titleId = `servo-confirm-title-${++openCount}`;
  const messageId = `servo-confirm-message-${openCount}`;
  overlay.innerHTML = `
    <div class="servo-confirm-card${danger ? ' servo-confirm-card--danger' : ''}" role="alertdialog" aria-modal="true" aria-labelledby="${titleId}" aria-describedby="${messageId}">
      <span class="servo-emblema-topo servo-confirm-emblema" role="img" aria-label="Emblema da Servo"></span>
      <div class="servo-confirm-icon" aria-hidden="true">${escapeHtml(icon)}</div>
      <h2 class="servo-confirm-title" id="${titleId}">${escapeHtml(title)}</h2>
      <p class="servo-confirm-message" id="${messageId}">${escapeHtml(message)}</p>
      <div class="servo-confirm-actions">
        ${single ? '' : `<button type="button" class="servo-confirm-btn servo-confirm-btn--cancel" data-servo-cancel>${escapeHtml(cancelText)}</button>`}
        <button type="button" class="servo-confirm-btn ${danger ? 'servo-confirm-btn--danger' : 'servo-confirm-btn--primary'}" data-servo-confirm-btn>${escapeHtml(confirmText)}</button>
      </div>
    </div>`;
  return overlay;
}

/**
 * Confirmação bonita do app. Retorna Promise<boolean> e também chama
 * onConfirm/onCancel/onConfirmFn (compatível com os usos antigos).
 */
export function showConfirmationModal(options = {}) {
  const cfg = typeof options === 'string' ? { message: options } : (options || {});
  const danger = isDanger(cfg);
  const title = cfg.title || 'Confirmar ação';
  const message = cfg.message || 'Tem certeza que deseja continuar?';
  const confirmText = cleanActionLabel(cfg.confirmText, danger ? 'Excluir' : 'Continuar');
  const cancelText = cfg.cancelText || 'Cancelar';
  const icon = cfg.icon || (danger ? '⚠️' : '❔');

  if (typeof document === 'undefined' || !document.body) {
    // Sem DOM (teste/servidor): nunca executar ação destrutiva sem confirmação.
    try { cfg.onCancel?.(); } catch {}
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const overlay = buildModal({ title, message, confirmText, cancelText, danger, icon, single: false });
    const previouslyFocused = document.activeElement;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      try { previouslyFocused?.focus?.(); } catch {}
      try {
        if (result) {
          if (typeof cfg.onConfirm === 'function') cfg.onConfirm();
          if (typeof cfg.onConfirm === 'string' && typeof window !== 'undefined') {
            // Legado: "window.minhaFuncao && window.minhaFuncao()" sem eval.
            const match = cfg.onConfirm.match(/window\.([A-Za-z_$][\w$]*)\s*\(/);
            const fn = match && window[match[1]];
            if (typeof fn === 'function') fn();
          }
          if (typeof cfg.onConfirmFn === 'string' && typeof window !== 'undefined') {
            const fn = window[cfg.onConfirmFn];
            if (typeof fn === 'function') fn();
          }
        } else if (typeof cfg.onCancel === 'function') {
          cfg.onCancel();
        }
      } catch (e) {
        console.error('Erro na confirmação do Servo Finanças', e);
      }
      resolve(result);
    };

    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
      if (event.key === 'Enter' && document.activeElement?.dataset?.servoConfirmBtn !== undefined) {
        // Enter só confirma com o foco no botão da ação (segurança).
      }
    };

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(false);
    });
    overlay.querySelector('[data-servo-cancel]')?.addEventListener('click', () => finish(false));
    overlay.querySelector('[data-servo-confirm-btn]')?.addEventListener('click', () => finish(true));
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    // Foco inicial no Cancelar: ação destrutiva nunca é o padrão do teclado.
    try { overlay.querySelector('[data-servo-cancel]')?.focus(); } catch {}
  });
}

/** Aviso bonito do app (substitui alert). Botão padrão: "Entendi". */
export function showMessageModal(options = {}) {
  const cfg = typeof options === 'string' ? { message: options } : (options || {});
  const danger = cfg.variant === 'error' || cfg.variant === 'danger';
  const title = cfg.title || (danger ? 'Algo não deu certo' : 'Servo Finanças');
  const message = cfg.message || '';
  const buttonText = cleanActionLabel(cfg.buttonText || cfg.confirmText, 'Entendi');
  const icon = cfg.icon || (danger ? '⚠️' : cfg.variant === 'success' ? '✅' : 'ℹ️');

  if (typeof document === 'undefined' || !document.body) return Promise.resolve();

  return new Promise((resolve) => {
    const overlay = buildModal({
      title, message, confirmText: buttonText, cancelText: 'Cancelar', danger, icon, single: true,
    });
    const previouslyFocused = document.activeElement;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      try { previouslyFocused?.focus?.(); } catch {}
      try { cfg.onClose?.(); } catch {}
      resolve();
    };
    const onKey = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter') { event.preventDefault(); finish(); }
    };
    overlay.addEventListener('click', (event) => { if (event.target === overlay) finish(); });
    overlay.querySelector('[data-servo-confirm-btn]')?.addEventListener('click', finish);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    try { overlay.querySelector('[data-servo-confirm-btn]')?.focus(); } catch {}
  });
}

/** Modal bonito com campo de texto (criar/renomear orçamento). Retorna o texto ou null. */
export function showInputModal(options = {}) {
  const cfg = options || {};
  const title = cfg.title || 'Digite um nome';
  const message = cfg.message || '';
  const confirmText = cleanActionLabel(cfg.confirmText, 'Salvar');
  const icon = cfg.icon || '✏️';
  if (typeof document === 'undefined' || !document.body) return Promise.resolve(null);
  return new Promise((resolve) => {
    const overlay = buildModal({ title, message, confirmText, cancelText: 'Cancelar', danger: false, icon, single: false });
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'servo-input-field';
    input.placeholder = cfg.placeholder || '';
    input.value = cfg.initialValue || '';
    input.maxLength = cfg.maxLength || 60;
    input.setAttribute('aria-label', cfg.label || title);
    const actions = overlay.querySelector('.servo-confirm-actions');
    actions?.parentNode?.insertBefore(input, actions);
    const previouslyFocused = document.activeElement;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      try { previouslyFocused?.focus?.(); } catch {}
      resolve(value);
    };
    const submit = () => {
      const value = input.value.trim();
      if (!value) { input.focus(); input.classList.add('servo-input-field--error'); return; }
      finish(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
      if (event.key === 'Enter' && document.activeElement === input) { event.preventDefault(); submit(); }
    };
    overlay.addEventListener('click', (event) => { if (event.target === overlay) finish(null); });
    overlay.querySelector('[data-servo-cancel]')?.addEventListener('click', () => finish(null));
    overlay.querySelector('[data-servo-confirm-btn]')?.addEventListener('click', submit);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    try { input.focus(); input.select(); } catch {}
  });
}

/** Atalho: confirma e retorna boolean (await servoConfirm({...})). */
export const servoConfirm = showConfirmationModal;
/** Atalho: aviso e retorna Promise (await servoAlert('...')). */
export const servoAlert = showMessageModal;

/** Instala os globais usados pelas telas (inclusive onclick inline antigos). */
export function installConfirmModalGlobals() {
  if (typeof window === 'undefined') return;
  window.showConfirmationModal = showConfirmationModal;
  window.showMessageModal = showMessageModal;
  window.servoConfirm = showConfirmationModal;
  window.servoAlert = showMessageModal;
  window.showInputModal = showInputModal;
}

export default showConfirmationModal;
