let modalSeq = 0;

export function Modal({ title = '', content = '', onClose = null }) {
  // Não empilha: um modal com o mesmo id por vez (o novo substitui o antigo).
  document.getElementById('app-modal')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'app-modal';
  overlay.className =
    'modal fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50';
  const titleId = `app-modal-title-${++modalSeq}`;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', titleId);

  const focoAnterior = document.activeElement;
  let fechado = false;
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    document.removeEventListener('keydown', onKey, true);
    try { onClose?.(); } catch {}
    overlay.remove(); // garante fechar mesmo se onClose só fez limpeza
    try { focoAnterior?.focus?.(); } catch {}
    if (window.toggleFABOnModal) {
      try { window.toggleFABOnModal(); } catch {}
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && overlay.isConnected &&
        !document.querySelector('[data-servo-confirm]')) {
      e.preventDefault();
      fechar();
    }
  };
  document.addEventListener('keydown', onKey, true);

  overlay.onclick = e => {
    if (e.target === overlay) fechar();
  };

  const modal = document.createElement('div');
  modal.className =
    'bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 max-w-md w-full relative';
  modal.innerHTML = `
    <button type="button" class="absolute top-2 right-2 text-gray-400 hover:text-gray-700 dark:text-gray-200 text-2xl" aria-label="Fechar" id="modal-close-btn">&times;</button>
    <h2 class="text-xl font-bold mb-4" id="${titleId}">${title}</h2>
    <div class="modal-body">${content}</div>
  `;

  overlay.appendChild(modal);

  modal.querySelector('#modal-close-btn').onclick = e => {
    e.stopPropagation();
    fechar();
  };

  if (window.toggleFABOnModal) {
    window.toggleFABOnModal();
  }

  // Quem chama anexa o overlay depois: foca o botão Fechar no próximo
  // tick (sem abrir teclado no celular) e só se ainda estiver aberto.
  setTimeout(() => {
    if (!fechado && overlay.isConnected && !overlay.contains(document.activeElement)) {
      try { modal.querySelector('#modal-close-btn')?.focus(); } catch {}
    }
  }, 0);

  // Provide a safe global fallback for closeModal if not present
  try {
    if (typeof window !== 'undefined' && typeof window.closeModal !== 'function') {
      window.closeModal = function() {
        try {
          const el = document.getElementById('app-modal') || overlay;
          if (el && el.parentNode) el.parentNode.removeChild(el);
        } catch {}
        if (window.toggleFABOnModal) {
          try { window.toggleFABOnModal(); } catch {}
        }
      };
    }
  } catch {}

  return overlay;
}
