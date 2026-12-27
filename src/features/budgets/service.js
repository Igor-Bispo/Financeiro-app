import * as budgetsRepo from '@data/repositories/budgetsRepo.js';
import { eventBus } from '@core/events/eventBus.js';
import { createStore } from '@core/store/createStore.js';
import { mensagemErroAcesso } from '@core/errors/accessError.js';

// Store local para orçamentos
export const budgetsStore = createStore({
  budgets: [],
  currentBudget: null,
  loading: false,
  error: null
});

// Listeners ativos
let listeners = new Map();

// Carregar orçamentos do usuário
export async function loadUserBudgets(userId) {
  try {
    budgetsStore.setState({ loading: true, error: null });

    // Carregar orçamentos próprios e compartilhados
    // Próprios e compartilhados independentes: se uma consulta falhar
    // (ex.: permission-denied transitório), a outra ainda carrega.
    const [ownR, sharedR] = await Promise.allSettled([
      budgetsRepo.listOwn(userId),
      budgetsRepo.listShared(userId)
    ]);
    if (ownR.status === 'rejected' && sharedR.status === 'rejected') throw ownR.reason;
    const own = ownR.status === 'fulfilled' ? ownR.value : [];
    const shared = sharedR.status === 'fulfilled' ? sharedR.value : [];

    // Anotar propriedade de dono; desduplicar por id e ordenar por createdAt desc.
    // Dono é só userId/criadoPor (igual à regra fechada): um isOwner
    // gravado no documento é legado e não pode marcar dono errado.
    const normalize = (arr) =>
      (arr || []).map(b => ({ ...b, isOwner: b.userId === userId || b.criadoPor === userId }));

    const ownNorm = normalize(own);
    const sharedNorm = normalize(shared);

    const byId = new Map();
    [...ownNorm, ...sharedNorm].forEach(b => {
      const existing = byId.get(b.id);
      // Se já existe, priorizar a versão que marca o usuário como dono (isOwner = true)
      if (!existing || (b.isOwner && !existing.isOwner)) {
        byId.set(b.id, b);
      }
    });

    const toDate = (v) => v?.toDate ? v.toDate() : (v?.seconds ? new Date(v.seconds * 1000) : (v ? new Date(v) : new Date(0)));
    const combined = Array.from(byId.values()).sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));

    // Atualizar stores e estado global legado
    budgetsStore.setState({ budgets: combined, loading: false });
    if (typeof window !== 'undefined') {
      window.appState = window.appState || {};
      window.appState.budgets = combined;
    }

    return combined;
  } catch (error) {
    budgetsStore.setState({ budgets: [], error: mensagemErroAcesso(error, 'carregar seus orçamentos'), loading: false });
    throw error;
  }
}

// Carregar orçamentos compartilhados
export async function loadSharedBudgets(userId) {
  try {
    const budgets = await budgetsRepo.listShared(userId);
    return budgets;
  } catch (error) {
    eventBus.emit('error:budget', error);
    throw error;
  }
}

// Iniciar listener para orçamentos
export function startBudgetsListener(userId) {
  if (listeners.has(userId)) return;

  const unsubscribe = budgetsRepo.listenToChanges(userId, (budgets) => {
    budgetsStore.setState({ budgets, error: null });
    eventBus.emit('budgets:updated', { budgets });
  }, (error) => {
    budgetsStore.setState({ error: mensagemErroAcesso(error, 'carregar seus orçamentos') });
    eventBus.emit('error:budget', error);
  });

  listeners.set(userId, unsubscribe);
}

// Parar listener
export function stopBudgetsListener(userId) {
  const unsubscribe = listeners.get(userId);
  if (unsubscribe) {
    unsubscribe();
    listeners.delete(userId);
  }
}

// Definir orçamento atual
export function setCurrentBudget(budget) {
  budgetsStore.setState({ currentBudget: budget });
  eventBus.emit('budget:changed', budget);
  try { if (budget?.id) localStorage.setItem('currentBudgetId', budget.id); } catch {}
}

// CRUD operations
export async function createBudget(data) {
  try {
    const result = await budgetsRepo.create(data);
    eventBus.emit('budget:created', result);
    return result;
  } catch (error) {
    eventBus.emit('error:budget', error);
    throw error;
  }
}

export async function updateBudget(id, data) {
  try {
    await budgetsRepo.update(id, data);
    eventBus.emit('budget:updated', { id, data });
  } catch (error) {
    eventBus.emit('error:budget', error);
    throw error;
  }
}

export async function deleteBudget(id) {
  try {
    await budgetsRepo.remove(id);
    eventBus.emit('budget:deleted', { id });
  } catch (error) {
    eventBus.emit('error:budget', error);
    throw error;
  }
}

// Parar todos os listeners
export function stopAllListeners() {
  listeners.forEach(unsubscribe => unsubscribe());
  listeners.clear();
}

// Função para selecionar orçamento padrão (primeiro da lista ou criar um novo)
export async function selectDefaultBudget(userId) {
  try {
    // Só cria orçamento padrão quando a consulta termina com sucesso e
    // retorna vazia. Erro de acesso/conexão propaga e nunca vira criação.
    const budgets = await loadUserBudgets(userId);

    if (budgets && budgets.length > 0) {
      // Selecionar o primeiro orçamento disponível
      const defaultBudget = budgets[0];
      setCurrentBudget(defaultBudget);

      // Atualizar estado global da aplicação
      if (window.appState) {
        window.appState.currentBudget = defaultBudget;
      }

      console.log('✅ Orçamento padrão selecionado:', defaultBudget.nome);
      return defaultBudget;
    } else {
      // Se não há orçamentos, criar um padrão
      const defaultBudgetData = {
        nome: 'Orçamento Principal',
        descricao: 'Orçamento padrão criado automaticamente',
        userId: userId,
        tipo: 'pessoal',
        createdAt: new Date(),
        usuariosPermitidos: [userId]
      };

      const budgetId = await createBudget(defaultBudgetData);
      const newBudget = await getById(budgetId);
      // Primeiro acesso: orçamento recém-criado automaticamente.
      // Marca boas-vindas pendentes (uma vez); usuário antigo, que já
      // tinha orçamento, nunca passa por aqui e nunca vê a tela.
      try {
        const { marcarBoasVindasPendente } = await import('@features/onboarding/boasVindas.js');
        marcarBoasVindasPendente(userId);
      } catch {}

      if (newBudget) {
        setCurrentBudget(newBudget);

        // Atualizar estado global da aplicação
        if (window.appState) {
          window.appState.currentBudget = newBudget;
        }

        console.log('✅ Novo orçamento padrão criado:', newBudget.nome);
        return newBudget;
      }
    }

    return null;
  } catch (error) {
    console.error('❌ Erro ao selecionar orçamento padrão:', error);
    throw error;
  }
}

// Função para obter orçamento por ID
export async function getById(id) {
  const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
  return getBudgetById(id);
}

// Função global para compatibilidade com código legado
export function setCurrentBudgetGlobal(budget) {
  setCurrentBudget(budget);

  // Atualizar estado global da aplicação
  if (window.appState) {
    window.appState.currentBudget = budget;
  }
  try { if (budget?.id) localStorage.setItem('currentBudgetId', budget.id); } catch {}

  return budget;
}

// Criar orçamento com nome: gera o ID (documento) e já devolve o orçamento
// completo para entrar nele e compartilhar o ID.
export async function createNamedBudget(user, nome) {
  const name = String(nome || '').trim();
  if (!name) throw new Error('Digite um nome para o orçamento.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para criar um orçamento.');
  const data = {
    nome: name,
    descricao: '',
    userId: user.uid,
    criadoPor: user.uid,
    tipo: 'pessoal',
    usuariosPermitidos: [user.uid],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const id = await createBudget(data);
  return { id, ...data, isOwner: true };
}

// Excluir orçamento: só o dono (userId/criadoPor, igual à regra
// fechada), apagando junto lançamentos, categorias e recorrentes.
// Quem compartilhava perde o acesso porque o orçamento deixa de existir.
export async function deleteOwnedBudget(budget, user) {
  if (!budget?.id) throw new Error('Selecione um orçamento para excluir.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para excluir um orçamento.');
  if (budget.userId !== user.uid && budget.criadoPor !== user.uid) {
    throw new Error('Só o dono pode excluir este orçamento. Se ele foi compartilhado com você, use "Sair".');
  }
  const resultado = await budgetsRepo.removeWithData(budget.id, user.uid);
  eventBus.emit('budget:deleted', { id: budget.id });
  return resultado;
}

// Resetar o orçamento do zero: só o dono. Apaga lançamentos,
// categorias, recorrentes/parcelas e as metas deste aparelho,
// mantendo orçamento, nome/ID, dono, membros e convites. Depois
// avisa os membros; falha de notificação não desfaz o reset.
export async function resetOwnedBudget(budget, user) {
  if (!budget?.id) throw new Error('Selecione um orçamento para resetar.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para resetar um orçamento.');
  if (budget.userId !== user.uid && budget.criadoPor !== user.uid) {
    throw new Error('Só o dono pode resetar este orçamento do zero.');
  }
  const resultado = await budgetsRepo.resetData(budget.id, user.uid);
  try { localStorage.removeItem(`servo-metas-${budget.id}`); localStorage.removeItem(`servo-cartoes-${budget.id}`); } catch {}
  eventBus.emit('budget:reset', { id: budget.id });
  try {
    const { sendBudgetResetNotification } = await import('@features/notifications/NotificationService.js');
    await sendBudgetResetNotification(budget, user);
  } catch {}
  return resultado;
}

// Renomear orçamento (só o nome; dados e membros ficam como estão).
export async function renameBudget(id, nome) {
  const name = String(nome || '').trim();
  if (!id) throw new Error('Selecione um orçamento para renomear.');
  if (!name) throw new Error('Digite um nome para o orçamento.');
  await updateBudget(id, { nome: name, updatedAt: new Date() });
  return name;
}
