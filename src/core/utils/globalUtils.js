// Utilitários globais para substituir funções do window
import { eventBus } from '@core/events/eventBus.js';

// Atualizar título da página
export function updatePageTitle(path) {
  try {
    const routeNames = {
      '/': 'Dashboard',
      '/dashboard': 'Dashboard',
      '/transactions': 'Transações',
      '/categories': 'Categorias',
      '/analytics': 'Análises',
      '/recorrentes': 'Compromissos',
      '/notifications': 'Notificações',
      '/settings': 'Configurações'
    };
    const title = routeNames[path] || 'Dashboard';

    document.title = `Financeiro • ${title}`;
    const el = document.querySelector('.tab-title-highlight');
    if (el && !el.textContent.includes(title)) {
      const emoji = el.textContent.split(' ')[0];
      el.textContent = `${emoji} ${title}`;
    }
  } catch {
    // noop
  }
}

// Aplicar modo de compactação
export function applyCompactMode() {
  const isCompact = localStorage.getItem('compactMode') === 'true';
  const isMicro = localStorage.getItem('microMode') === 'true';
  const isNano = localStorage.getItem('nanoMode') === 'true';

  const appContainer = document.querySelector('.app-container');
  const body = document.body;

  // Remover todas as classes primeiro
  body.classList.remove('compact-mode', 'micro-mode', 'nano-mode');
  if (appContainer) {
    appContainer.classList.remove('compact-mode', 'micro-mode', 'nano-mode');
  }

  // Aplicar classes baseado no estado salvo
  if (isNano) {
    body.classList.add('compact-mode', 'micro-mode', 'nano-mode');
    if (appContainer) {
      appContainer.classList.add('compact-mode', 'micro-mode', 'nano-mode');
    }
  } else if (isMicro) {
    body.classList.add('compact-mode', 'micro-mode');
    if (appContainer) {
      appContainer.classList.add('compact-mode', 'micro-mode');
    }
  } else if (isCompact) {
    body.classList.add('compact-mode');
    if (appContainer) {
      appContainer.classList.add('compact-mode');
    }
  }
}

// Sistema de notificações
export function showNotification(message, type = 'info', duration = 3000) {
  eventBus.emit('notification:show', { message, type, duration });
}

// Sistema de modais
export function showModal(content, options = {}) {
  eventBus.emit('modal:show', { content, options });
}

export function hideModal() {
  eventBus.emit('modal:hide');
}

// Sistema de snackbar
export function showSnackbar(message, type = 'info') {
  eventBus.emit('snackbar:show', { message, type });
}

// Utilitários de formatação
export function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
}

export function formatDate(date) {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleDateString('pt-BR');
}

export function formatDateTime(date) {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleString('pt-BR');
}

// Utilitários de validação
export function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function isValidAmount(amount) {
  return !isNaN(amount) && parseFloat(amount) > 0;
}

// Utilitários de localStorage
export function getStorageItem(key, defaultValue = null) {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch {
    return defaultValue;
  }
}

export function setStorageItem(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error('Erro ao salvar no localStorage:', error);
  }
}

// Debounce para otimização
export function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Throttle para otimização
export function throttle(func, limit) {
  let inThrottle;
  return function() {
    const args = arguments;
    const context = this;
    if (!inThrottle) {
      func.apply(context, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

// Sistema de navegação
export function navigateTo(path) {
  if (window.location.hash !== `#${path}`) {
    window.location.hash = path;
  }
}

// Garantir rolagem para o topo em qualquer contexto
export function scrollToTop(forceAll = true) {
  try {
    const candidates = [];
    try {
      const main = document.getElementById('app-content');
      if (main) candidates.push(main);
      const tab = document.querySelector('.tab-content');
      if (tab) candidates.push(tab);
      const content = document.querySelector('.content-spacing');
      if (content) candidates.push(content);
    } catch {}

    // Reset candidates de forma INSTANTANEA: o CSS tinha
    // scroll-behavior:smooth no #app-content, entao scrollTop=0
    // virava animacao e a troca de aba (conteudo mais curto, depois
    // crescendo com dados) interrompia a subida, deixando a nova
    // aba no fim (relato de Igor Bispo em 2026-12-26).
    for (const el of candidates) {
      try {
        const prev = el.style ? el.style.scrollBehavior : '';
        if (el.style) el.style.setProperty('scroll-behavior', 'auto', 'important');
        if (typeof el.scrollTo === 'function') el.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        el.scrollTop = 0;
        el.scrollLeft = 0;
        if (el.style) {
          if (prev) el.style.scrollBehavior = prev;
          else el.style.removeProperty('scroll-behavior');
        }
      } catch {}
    }

    // Also reset document/window to avoid inherited scroll positions
    if (forceAll && typeof document !== 'undefined') {
      try { document.documentElement.scrollTop = 0; } catch {}
      try { document.body.scrollTop = 0; } catch {}
    }
    if (forceAll && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); } catch {}
    }
  } catch {}
}

// Sistema de estado global (substituindo window.appState)
export const globalState = {
  user: null,
  currentBudget: null,
  transactions: [],
  categories: [],
  recorrentes: [],
  selectedYear: new Date().getFullYear(),
  selectedMonth: new Date().getMonth() + 1,

  // Setters
  setUser(user) {
    this.user = user;
    eventBus.emit('user:changed', user);
  },

  setCurrentBudget(budget) {
    this.currentBudget = budget;
    eventBus.emit('budget:changed', budget);
  },

  setTransactions(transactions) {
    this.transactions = transactions;
    eventBus.emit('transactions:changed', transactions);
  },

  setCategories(categories) {
    this.categories = categories;
    eventBus.emit('categories:changed', categories);
  },

  setRecorrentes(recorrentes) {
    this.recorrentes = recorrentes;
    eventBus.emit('recorrentes:changed', recorrentes);
  },

  setSelectedPeriod(year, month) {
    this.selectedYear = year;
    this.selectedMonth = month;
    eventBus.emit('period:changed', { year, month });
  }
};

// Funções de compatibilidade para substituir window.*
export function getSelectedPeriod() {
  // Fonte única: período escolhido nesta sessão; inicial é o mês atual.
  // Não ler mês salvo/hash antigos: eles traziam mês velho (ex.: Outubro)
  // enquanto o resumo mostrava o mês atual (Dezembro).
  try {
    const y = window.appState?.selectedYear, m = window.appState?.selectedMonth;
    if (y && m >= 1 && m <= 12) return { year: y, month: m };
  } catch {}
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function setSelectedPeriod(year, month) {
  try {
    if (typeof window !== 'undefined') {
      window.appState = window.appState || globalState;
      window.appState.selectedYear = year;
      window.appState.selectedMonth = month;
      try { localStorage.setItem('selectedYM', `${year}-${String(month).padStart(2, '0')}`); } catch {}
      // Sincronizar ?ym=YYYY-MM no hash atual (idempotente)
      try {
        const raw = window.location.hash || '';
        const base = raw.split('?')[0] || '#/dashboard';
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const hasYm = /[?&]ym=\d{4}-\d{2}/.test(raw);
        const currentYm = hasYm ? (raw.match(/ym=(\d{4}-\d{2})/) || [])[1] : null;
        if (!hasYm || currentYm !== ym) {
          const newHash = `${base}?ym=${ym}`;
          // Em testes (jsdom) usar hash direto para evitar SecurityError do replaceState
          const isTestEnv = typeof navigator !== 'undefined' && navigator.userAgent && navigator.userAgent.includes('jsdom');
          if (isTestEnv) {
            window.location.hash = newHash;
          } else {
            const url = new URL(window.location.href);
            url.hash = newHash;
            if (window.history && window.history.replaceState) {
              window.history.replaceState(null, '', url.toString());
            } else {
              window.location.hash = newHash;
            }
          }
        }
      } catch {}
    }
  } catch {}
  globalState.setSelectedPeriod(year, month);
}

// Helpers de sincronização de período <-> hash
export function parseYmFromHash() {
  try {
    const raw = (typeof window !== 'undefined') ? (window.location.hash || '') : '';
    const m = raw.match(/ym=(\d{4})-(\d{2})/);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      if (y > 1900 && mo >= 1 && mo <= 12) {
        return { year: y, month: mo };
      }
    }
  } catch {}
  return null;
}

export function ensureHashHasYm(year, month) {
  try {
    const raw = window.location.hash || '';
    const base = raw.split('?')[0] || '#/dashboard';
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const m = raw.match(/ym=(\d{4}-\d{2})/);
    if (!m || m[1] !== ym) {
      const newHash = `${base}?ym=${ym}`;
      const isTestEnv = typeof navigator !== 'undefined' && navigator.userAgent && navigator.userAgent.includes('jsdom');
      if (isTestEnv) {
        window.location.hash = newHash;
      } else {
        const url = new URL(window.location.href);
        url.hash = newHash;
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', url.toString());
        } else {
          window.location.hash = newHash;
        }
      }
    }
  } catch {}
}

// Sistema de funções globais (substituindo window.*)
export const globalFunctions = {
  showAddTransactionModal: async (data) => {
    try {
      // Carregar e abrir o modal moderno diretamente
      await import('@js/showAddTransactionModal.js');
      if (typeof window.showAddTransactionModal === 'function') {
        window.showAddTransactionModal(data || {});
        return;
      }
      // Fallback: emitir evento de modal com tipo
      eventBus.emit('modal:show', { type: 'transaction', data, title: 'Nova Transação' });
    } catch (e) {
      console.warn('Falha ao abrir modal de transação via shim:', e);
      eventBus.emit('modal:show', { type: 'transaction', data, title: 'Nova Transação' });
    }
  },

  showAddCategoryModal: async (data) => {
    try {
      await import('@js/showAddCategoryModal.js');
      if (typeof window.showAddCategoryModal === 'function') {
        window.showAddCategoryModal(data || {});
        return;
      }
      eventBus.emit('modal:show', { type: 'category', data, title: 'Nova Categoria' });
    } catch (e) {
      console.warn('Falha ao abrir modal de categoria via shim:', e);
      eventBus.emit('modal:show', { type: 'category', data, title: 'Nova Categoria' });
    }
  },

  showAddRecorrenteModal: async (data) => {
    try {
      await import('@js/showAddRecorrenteModal.js');
      if (typeof window.showAddRecorrenteModal === 'function') {
        window.showAddRecorrenteModal(data || {});
        return;
      }
      eventBus.emit('modal:show', { type: 'recorrente', data, title: 'Nova Recorrente' });
    } catch (e) {
      console.warn('Falha ao abrir modal de recorrente via shim:', e);
      eventBus.emit('modal:show', { type: 'recorrente', data, title: 'Nova Recorrente' });
    }
  },

  closeModal: () => {
    try {
      // Remover o overlay padrão
      const overlay = document.getElementById('app-modal') || document.querySelector('#app-modal, .modal');
      if (overlay && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      // Restaurar FAB se aplicável
      if (window.toggleFABOnModal) {
        try { window.toggleFABOnModal(); } catch {}
      }
    } catch {}
    // Emitir evento para logging/telemetria
    try { eventBus.emit('modal:hide'); } catch {}
  }
};

// Expor funções globais para compatibilidade
if (typeof window !== 'undefined') {
  // Substituir funções do window por versões modernas
  window.getSelectedPeriod = getSelectedPeriod;
  window.setSelectedPeriod = setSelectedPeriod;
  window.showAddTransactionModal = globalFunctions.showAddTransactionModal;
  window.showAddCategoryModal = globalFunctions.showAddCategoryModal;
  window.showAddRecorrenteModal = globalFunctions.showAddRecorrenteModal;
  window.closeModal = globalFunctions.closeModal;

  // Expor estado global para compatibilidade
  window.appState = globalState;
}
