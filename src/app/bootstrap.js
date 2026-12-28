import { eventBus } from '@core/events/eventBus.js';
import { logger } from '@core/logger/logger.js';
import { setupEventListeners, cleanupEventListeners } from '@core/events/eventConfig.js';
import * as authService from '@features/auth/service.js';
import * as budgetsService from '@features/budgets/service.js';
import * as transactionsService from '@features/transactions/service.js';
import * as categoriesService from '@features/categories/service.js';
import { navigateTo } from '@core/utils/globalUtils.js';
import { registerServiceWorker, listenForControllerChange } from '@core/pwa/swUpdates.js';
import { showConfirmationModal } from '@features/ui/confirmModal.js';

// Estado global da aplicação (temporário durante transição)
export const appState = {
  user: null,
  currentBudget: null,
  transactions: [],
  categories: [],
  recorrentes: [],
  loading: false,
  error: null
};

// Inicializar serviços e listeners
export async function initializeApp() {
  try {
    logger.info('Inicializando aplicação...');

    // Registrar SW update flow cedo (não bloqueia restante)
    try {
      registerServiceWorker({
        onNewVersion: ({ skipWaiting }) => {
          try {
            const promptFn = () => skipWaiting();
            if (typeof window.Snackbar === 'function') {
              window.Snackbar({
                message: 'Nova versão disponível. Toque para atualizar.',
                type: 'info',
                action: { label: 'Atualizar', handler: promptFn },
                duration: 10000
              });
            } else {
              showConfirmationModal({
                title: 'Nova versão disponível',
                message: 'Atualizar agora para usar a versão mais nova do Servo Finanças?',
                confirmText: 'Atualizar agora',
                cancelText: 'Depois',
                icon: '🔄',
              }).then((atualizar) => { if (atualizar) promptFn(); });
            }
          } catch {}
        }
      });
      listenForControllerChange();
    } catch (e) { logger.warn('Falha ao iniciar fluxo de SW update:', e); }


    // Aguardar autenticação
    const user = await authService.waitForAuth();
    if (!user) {
      // Em dev, permitir navegação básica mesmo sem autenticação
      logger.warn('Usuário não autenticado — seguindo com modo limitado');
    }

    appState.user = user;
    // Espelhar no estado global legado para compatibilidade com módulos antigos
    try {
      if (typeof window !== 'undefined') {
        window.appState = window.appState || {};
        window.appState.currentUser = user || null;
      }
    } catch {}
    if (user) {
      logger.info('Usuário autenticado:', user.uid);
    } else {
      logger.info('Sem usuário autenticado');
    }

    
async function carregarRecorrentes(budgetId) {
  try {
    const { getRecorrentesDoOrcamento } = await import('@features/recorrentes/service.js');
    const recs = await getRecorrentesDoOrcamento(budgetId);
    appState.recorrentes = recs;
    if (typeof window !== 'undefined') { window.appState = window.appState || {}; window.appState.recorrentes = recs; }
    return recs;
  } catch { return []; }
}

// Cada leitura é independente: se categorias (ou transações) falhar,
// o resto continua e os listeners em tempo real completam depois.
// Antes, Promise.all derrubava tudo e o toast dizia "sem permissão"
// mesmo com o Dashboard carregado (print do Igor Bispo em 27/12).
// Leitura direta com teto: getDocs pendurado (rede/iOS) não pode
// prender o Dashboard em "Carregando…" para sempre (27/12 23h36).
// Estourado o prazo, cai no listener/fallback e a tela destrava.
function comTimeout(promise, ms, rotulo) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout-${rotulo}`)), ms)),
  ]);
}
async function carregarDadosOrcamento(budgetId, userId) {
  const [tx, cat] = await Promise.allSettled([
    comTimeout(transactionsService.loadTransactions(budgetId, userId), 6000, 'transacoes'),
    comTimeout(categoriesService.loadCategories(budgetId), 6000, 'categorias'),
    comTimeout(carregarRecorrentes(budgetId), 6000, 'recorrentes')
  ]);
  if (tx.status === 'rejected') logger.warn('Transações iniciais falharam; listener completa:', tx.reason?.message || tx.reason);
  if (cat.status === 'rejected') logger.warn('Categorias iniciais falharam; listener completa:', cat.reason?.message || cat.reason);
  return {
    transactions: tx.status === 'fulfilled' ? tx.value : (appState.transactions || []),
    categories: cat.status === 'fulfilled' ? cat.value : (appState.categories || []),
    ok: tx.status === 'fulfilled' || cat.status === 'fulfilled'
  };
}

// Carregar dados iniciais apenas se autenticado
    if (user) {
      try {
        await loadInitialData(user.uid);
      } catch (e) {
        // Só avisa se nada principal carregou. Se o orçamento/dados já
        // estão na tela (listeners), erro parcial não vira toast inútil.
        logger.warn('Falha ao carregar dados iniciais:', e?.message || e);
        const temDados = !!appState.currentBudget;
        if (!temDados) {
          const semPermissao = e?.code === 'permission-denied' || /missing or insufficient permissions/i.test(e?.message || '');
          try { if (window?.Snackbar) window.Snackbar({ message: semPermissao ? 'Sem permissão para ler dados. Verifique acesso ao orçamento.' : 'Não foi possível carregar seus dados agora. Confira a conexão e tente de novo.', type: 'warning' }); } catch {}
        }
      }
      // Notificações em tempo real desde o login (badge + toast em qualquer aba)
      try {
        const { startNotificationsFor } = await import('@features/notifications/notificationsController.js');
        await startNotificationsFor(user.uid, user.email);
      } catch (e) { logger.warn('Listener de notificações falhou:', e?.message || e); }
      showPendingInvitations(user);
      // Iniciar listeners em tempo real
      try {
        startRealtimeListeners(user.uid);
      } catch (e) {
        logger.warn('Falha ao iniciar listeners (possível permission-denied):', e?.message || e);
      }
    }

    // Configurar eventos globais
    setupEventListeners();
    setupGlobalEvents();

    logger.info('Aplicação inicializada com sucesso');
    eventBus.emit('app:ready', appState);

  } catch (error) {
    logger.error('Erro ao inicializar aplicação:', error);
    appState.error = error.message;
    eventBus.emit('app:error', error);
  }
}


// Convite pendente aparece logo ao entrar, com Aceitar/Recusar.
async function showPendingInvitations(user) {
  try {
    const { checkPendingInvitations } = await import('@features/budgets/invitationBanner.js');
    await checkPendingInvitations(user);
  } catch (e) { logger.warn('Convites pendentes falhou:', e?.message || e); }
}

// Carregar dados iniciais
async function loadInitialData(userId) {
  try {
    // Carregar orçamentos do usuário
    const budgets = await budgetsService.loadUserBudgets(userId);
    if (budgets.length > 0) {
      let chosen = budgets[0];
      try {
        const lastId = localStorage.getItem('currentBudgetId');
        if (lastId) {
          const found = budgets.find(b => b.id === lastId);
          if (found) chosen = found;
        }
      } catch {}
      appState.currentBudget = chosen;
      try {
        if (typeof window !== 'undefined') {
          window.appState = window.appState || {};
          window.appState.currentBudget = chosen;
        }
      } catch {}
      budgetsService.setCurrentBudget(chosen);

      const { transactions, categories } = await carregarDadosOrcamento(chosen.id, userId);

      appState.transactions = transactions;
      appState.categories = categories;

      // Notificar UI inicial
      try { eventBus.emit('transactions:updated', { budgetId: chosen.id, transactions }); } catch {}
      try { eventBus.emit('categories:updated', { budgetId: chosen.id, categories }); } catch {}
    }

    logger.info('Dados iniciais carregados');

  } catch (error) {
    logger.error('Erro ao carregar dados iniciais:', error);
    throw error;
  }
}

// Iniciar listeners em tempo real
function startRealtimeListeners(userId) {
  if (appState.currentBudget) {
    const budgetId = appState.currentBudget.id;

    // Iniciar listeners para dados em tempo real
  try { budgetsService.startBudgetsListener(userId); } catch (e) { logger.warn('Listener budgets falhou:', e?.message || e); }
  try { transactionsService.startTransactionsListener(budgetId, userId); } catch (e) { logger.warn('Listener transactions falhou:', e?.message || e); }
  try { categoriesService.startCategoriesListener(budgetId); } catch (e) { logger.warn('Listener categories falhou:', e?.message || e); }

    logger.info('Listeners em tempo real iniciados');
  }
}

// Ativar dados e listeners após login (quando a app iniciou sem usuário)
export async function activateRealtimeAfterLogin(user) {
  try {
    if (!user) return;
    appState.user = user;
    try {
      if (typeof window !== 'undefined') {
        window.appState = window.appState || {};
        window.appState.currentUser = user;
      }
    } catch {}

    // Garantir orçamento atual
    if (!appState.currentBudget) {
      try {
        const defaultBudget = await budgetsService.selectDefaultBudget(user.uid);
        if (defaultBudget) {
          appState.currentBudget = defaultBudget;
          try {
            if (typeof window !== 'undefined') {
              window.appState = window.appState || {};
              window.appState.currentBudget = defaultBudget;
            }
          } catch {}
        }
      } catch (e) {
        logger.warn('Falha ao selecionar orçamento padrão pós-login:', e?.message || e);
      }
    }

    const budgetId = appState.currentBudget?.id;
    if (budgetId) {
      try {
        if (typeof window !== 'undefined') {
          window.appState = window.appState || {};
          window.appState.currentBudget = appState.currentBudget;
        }
      } catch {}
      const { transactions, categories } = await carregarDadosOrcamento(budgetId, user.uid);

      appState.transactions = transactions;
      appState.categories = categories;

      // Notificar UI imediatamente
      try { eventBus.emit('transactions:updated', { budgetId, transactions }); } catch {}
      try { eventBus.emit('categories:updated', { budgetId, categories }); } catch {}

      // Notificações em tempo real desde o login
      try {
        const { startNotificationsFor } = await import('@features/notifications/notificationsController.js');
        await startNotificationsFor(user.uid, user.email);
      } catch (e) { logger.warn('Listener de notificações falhou:', e?.message || e); }
      showPendingInvitations(user);
      // Iniciar listeners em tempo real
      startRealtimeListeners(user.uid);
    }

    // Sinalizar app pronta com usuário autenticado
    try { eventBus.emit('app:ready', appState); } catch {}
    logger.info('Realtime ativado após login');
  } catch (error) {
    logger.error('Erro ao ativar realtime pós-login:', error);
  }
}

// Configurar eventos globais
let budgetSwitchSeq = 0;
function setupGlobalEvents() {
  // Eventos de mudança de orçamento
  eventBus.on('budget:changed', (budget) => {
    const previousId = appState.currentBudget?.id || null;
    const trocouDeOrcamento = !!previousId && !!budget?.id && previousId !== budget.id;
    const seq = ++budgetSwitchSeq;
    appState.currentBudget = budget;
    try {
      if (typeof window !== 'undefined') {
        window.appState = window.appState || {};
        window.appState.currentBudget = budget || null;
      }
    } catch {}
    logger.info('Orçamento alterado:', budget?.id);
    if (!budget?.id) return;
    const nome = String(budget.nome || '').trim() || 'orçamento';
    // Feedback imediato (relato 27/12: clicava em "Igor" e nada mostrava
    // entrando/atualizando): aviso na hora + Dashboard no topo já, sem
    // esperar a rede. Os dados entram em seguida, já no lugar certo.
    if (trocouDeOrcamento) {
      try { window.Snackbar?.({ message: `Entrando em "${nome}"… atualizando tudo.`, type: 'info', duration: 4000 }); } catch {}
      try { navigateTo('/dashboard'); } catch { try { window.location.hash = '#/dashboard'; } catch {} }
      import('@core/utils/globalUtils.js').then(({ scrollToTop }) => scrollToTop()).catch(() => {});
    }
    try {
      // Parar listeners anteriores
      try { transactionsService.stopAllListeners(); } catch {}
      try { categoriesService.stopAllListeners(); } catch {}
      // Estado carregando: Dashboard mostra "Carregando orçamento…"
      // em vez de R$ 0,00 falso enquanto os dados não chegam (27/12).
      appState.carregandoOrcamento = budget.id;
      try { window.appState.carregandoOrcamento = budget.id; } catch {}
      // Limpar dados visuais para evitar "vazamento" do orçamento anterior
      appState.transactions = [];
      appState.categories = [];
      appState.recorrentes = [];
      try {
        if (typeof window !== 'undefined') {
          window.appState.transactions = [];
          window.appState.categories = [];
          window.appState.recorrentes = [];
        }
      } catch {}
      const userId = appState.user?.uid || window?.appState?.currentUser?.uid;
      // Listeners legados do novo orçamento: documento (metas/cartões
      // sincronizados), transações, categorias, recorrentes e
      // notificações. Sem isto eles ficavam presos no orçamento antigo.
      try { window.startAllListeners?.(budget.id)?.catch?.(() => {}); } catch {}
      // Listener de serviço já, sem esperar a leitura direta: se o
      // getDocs pendurar, o listener entrega e destrava a tela.
      try { transactionsService.startTransactionsListener(budget.id, userId); } catch {}
      try { categoriesService.startCategoriesListener(budget.id); } catch {}
      // Watchdog da troca: nunca ficar em "Carregando…" — destrava,
      // redesenha e religa listeners uma vez.
      setTimeout(() => {
        if (seq !== budgetSwitchSeq) return;
        if (window.appState?.carregandoOrcamento !== budget.id && appState.carregandoOrcamento !== budget.id) return;
        appState.carregandoOrcamento = null;
        try {
          window.appState.carregandoOrcamento = null;
          window.startAllListeners?.(budget.id)?.catch?.(() => {});
          transactionsService.startTransactionsListener(budget.id, userId);
          categoriesService.startCategoriesListener(budget.id);
          window.dispatchEvent(new CustomEvent('servo:metas-updated'));
          window.renderDashboard?.();
          window.Snackbar?.({ message: `Entrei em "${nome}". Se algum dado demorar, ele entra sozinho em seguida.`, type: 'warning' });
        } catch {}
      }, 8000);
      try {
        window.dispatchEvent(new CustomEvent('servo:metas-updated'));
        window.dispatchEvent(new CustomEvent('servo:cartoes-updated'));
      } catch {}
      carregarDadosOrcamento(budget.id, userId)
        .then(async ({ transactions, categories }) => {
          if (seq !== budgetSwitchSeq) return; // troca mais nova venceu
          // Leitura pontual vazia (cache) não apaga o que o listener
          // já trouxe deste orçamento — era isso que deixava o
          // Dashboard zerado até atualizar a página (27/12).
          const txListener = (window.appState?.transactionsBudgetId === budget.id && Array.isArray(window.appState?.transactions)) ? window.appState.transactions : null;
          if ((!transactions || transactions.length === 0) && txListener && txListener.length) transactions = txListener;
          appState.transactions = transactions;
          appState.categories = categories;
          appState.carregandoOrcamento = null;
          try {
            window.appState.transactions = transactions;
            window.appState.transactionsBudgetId = budget.id;
            window.appState.categories = categories;
            window.appState.carregandoOrcamento = null;
          } catch {}
          try { eventBus.emit('transactions:updated', { budgetId: budget.id, transactions }); } catch {}
          try { eventBus.emit('categories:updated', { budgetId: budget.id, categories }); } catch {}
          try { transactionsService.startTransactionsListener(budget.id, userId); } catch {}
          try { categoriesService.startCategoriesListener(budget.id); } catch {}
          if (trocouDeOrcamento) {
            try { navigateTo('/dashboard'); } catch { try { window.location.hash = '#/dashboard'; } catch {} }
            try { const { scrollToTop } = await import('@core/utils/globalUtils.js'); scrollToTop(); } catch {}
            try { window.renderDashboard?.(); } catch {}
            try { window.Snackbar?.({ message: `Você entrou em "${nome}". Tudo atualizado.`, type: 'success' }); } catch {}
          }
        })
        .catch(err => {
          if (seq === budgetSwitchSeq) {
            appState.carregandoOrcamento = null;
            try { window.appState.carregandoOrcamento = null; window.renderDashboard?.(); } catch {}
          }
          logger.warn('Falha ao recarregar dados no budget:changed:', err);
          if (seq === budgetSwitchSeq && trocouDeOrcamento) {
            try { window.Snackbar?.({ message: `Entrei em "${nome}", mas algo não carregou. Confira a conexão e toque na aba de novo.`, type: 'warning' }); } catch {}
          }
        });
      runAutoLegacyFixForBudget(budget.id);
    } catch {}
  });

  // Eventos de transações (robusto a payload indefinido)
  eventBus.on('transactions:updated', (payload = {}) => {
    try {
      const budgetId = payload.budgetId ?? appState.currentBudget?.id;
      const transactions = payload.transactions ?? appState.transactions;
      if (budgetId && appState.currentBudget?.id === budgetId && Array.isArray(transactions)) {
        appState.transactions = transactions;
        try {
          window.appState = window.appState || {};
          window.appState.transactions = transactions;
          window.appState.transactionsBudgetId = budgetId;
          if (window.appState.carregandoOrcamento === budgetId) window.appState.carregandoOrcamento = null;
          if (appState.carregandoOrcamento === budgetId) appState.carregandoOrcamento = null;
        } catch {}
      }
    } catch (e) {
      logger.warn('transactions:updated handler skipped:', e);
    }
  });

  // Eventos de categorias (robusto a payload indefinido)
  eventBus.on('categories:updated', (payload = {}) => {
    try {
      const budgetId = payload.budgetId ?? appState.currentBudget?.id;
      const categories = payload.categories ?? appState.categories;
      if (budgetId && appState.currentBudget?.id === budgetId && Array.isArray(categories)) {
        appState.categories = categories;
      }
    } catch (e) {
      logger.warn('categories:updated handler skipped:', e);
    }
  });

  // Eventos de erro
  eventBus.on('error:transaction', (error) => {
    logger.error('Erro em transação:', error);
  });

  eventBus.on('error:budget', (error) => {
    logger.error('Erro em orçamento:', error);
  });

  eventBus.on('error:category', (error) => {
    logger.error('Erro em categoria:', error);
  });
}

// Executa correção de dados legados uma vez por orçamento e mês
async function runAutoLegacyFixForBudget(budgetId) {
  try {
    const userId = appState?.user?.uid || appState?.currentUser?.uid;
    if (!userId || !budgetId) return;
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const key = `legacyfix:${userId}:${budgetId}:${ym}`;
    if (localStorage.getItem(key) === 'done') return;

    // Importar e executar fixers compartilhados de forma silenciosa
    try {
      const fixers = await import('@core/legacy/fixers.js');
      await fixers.corrigirTudoSemBudget({ silent: true });
    } catch (e) {
      console.warn('AutoFix: falha ao importar/rodar fixers:', e);
    }

    localStorage.setItem(key, 'done');
  } catch (e) {
    console.warn('runAutoLegacyFixForBudget erro:', e);
  }
}

// Limpar recursos ao sair
export function cleanup() {
  logger.info('Limpando recursos da aplicação...');

  // Parar todos os listeners
  budgetsService.stopAllListeners();
  transactionsService.stopAllListeners();
  categoriesService.stopAllListeners();

  // Limpar eventos
  eventBus.off('budget:changed');
  eventBus.off('transactions:updated');
  eventBus.off('categories:updated');
  eventBus.off('error:transaction');
  eventBus.off('error:budget');
  eventBus.off('error:category');

  // Limpar configuração de eventos
  cleanupEventListeners();

  logger.info('Recursos limpos');
}

// Expor appState globalmente (temporário durante transição)
if (typeof window !== 'undefined') {
  window.appState = appState;
}
