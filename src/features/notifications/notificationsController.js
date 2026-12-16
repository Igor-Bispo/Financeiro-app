// features/notifications/notificationsController.js
// Assina notificações do usuário atual, mantém estado em appState e exibe toasts opcionais.
import { eventBus } from '@core/events/eventBus.js';

function toMillis(createdAt) {
  try {
    if (!createdAt) {
      return 0;
    }
    if (typeof createdAt.toDate === 'function') {
      return createdAt.toDate().getTime();
    }
    if (createdAt.seconds) {
      return createdAt.seconds * 1000;
    }
    const d = new Date(createdAt);
    return Number.isFinite(d.getTime()) ? d.getTime() : 0;
  } catch { return 0; }
}

function getToastsEnabled() {
  try { const v = localStorage.getItem('notif_toasts_enabled'); return v === null ? true : v === 'true'; } catch { return true; }
}

// Web Notification helpers
function isWebNotificationSupported() {
  try { return typeof Notification !== 'undefined'; } catch { return false; }
}

async function ensureWebNotificationPermission() {
  try {
    if (!isWebNotificationSupported()) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const p = await Notification.requestPermission();
    return p === 'granted';
  } catch { return false; }
}

function showWebNotification(title, opts = {}) {
  try {
    if (!isWebNotificationSupported()) return null;
    if (Notification.permission !== 'granted') return null;
    const n = new Notification(title, opts);
    // Fallback: focus app when clicked
    n.onclick = function () {
      try { window.focus(); window.location.hash = '#/notifications'; } catch {}
    };
    return n;
  } catch (e) { console.warn('showWebNotification error', e); return null; }
}

async function getUserPrefs(uid) {
  try {
    const { getByUser } = await import('@data/repositories/userSettingsRepo.js');
    const doc = await getByUser(uid);
    return doc?.notificationPrefs || {};
  } catch { return {}; }
}

function isToastAllowed(prefs, notif) {
  try {
    // Global toggle
    const globalOn = getToastsEnabled();
    if (!globalOn) {
      return false;
    }
    const type = notif?.type;
    const budgetId = notif?.budgetId;
    if (!type || !budgetId) {
      return true; // não bloqueia se faltar dados
    }
    const perBudget = prefs?.byBudget?.[budgetId];
    if (!perBudget) {
      return true;
    }
    const allowMap = perBudget.allow || {}; // { new_transaction: true, ... }
    // Default quando não especificado: true
    return allowMap[type] !== false;
  } catch { return true; }
}

// Internal export for tests only
export { isToastAllowed as __isToastAllowedForTest, makeToastMessage as __makeToastMessageForTest };

export function formatBRL(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
}
export function updateNotificationBadge(items) {
  try {
    const list = Array.isArray(items) ? items : (window.appState?.notifications || []);
    const unread = list.filter((n) => !n.read && !n.archivedAt).length;
    const badge = document.querySelector('#static-bottom-nav .notification-badge');
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.style.display = unread > 0 ? 'flex' : 'none';
    }
    return unread;
  } catch { return 0; }
}
function makeToastMessage(n) {
  try {
    const t = n?.type || '';
    const budget = n?.budgetName ? ` (${n.budgetName})` : '';
    const who = n?.senderName || 'Alguém';
    const desc = n?.transactionDescricao || '';
    const valor = formatBRL(n?.transactionValor);
    const detalhe = [desc, valor].filter(Boolean).join(' • ');
    if (t === 'new_transaction') {
      return `${who} adicionou uma transação${budget}: ${detalhe}`;
    }
    if (t === 'updated_transaction') {
      return `${who} atualizou uma transação${budget}: ${detalhe}`;
    }
    if (t === 'deleted_transaction') {
      return `${who} excluiu uma transação${budget}: ${detalhe}`;
    }
    if (t === 'category_added') {
      return `Categoria criada${budget}: ${n.categoryNome || ''}`;
    }
    if (t === 'category_updated') {
      return `Categoria atualizada${budget}: ${n.categoryNome || ''}`;
    }
    if (t === 'category_deleted') {
      return `Categoria excluída${budget}: ${n.categoryNome || ''}`;
    }
    if (t === 'test_notification') {
      return `Teste de notificação${budget}: ${n.message || ''}`;
    }
    if (t === 'budget_invitation') {
      return n.message || `📩 ${who} convidou você para o orçamento "${n.budgetName || 'Orçamento'}". Toque para aceitar.`;
    }
    return `Nova atividade${budget}`;
  } catch { return 'Nova atividade'; }
}

// Estado interno em window para evitar múltiplas assinaturas
function getState() {
  const w = window;
  if (!w.__notifCtl) {
    w.__notifCtl = { unsub: null, uid: null, lastSeenAt: 0, lastIds: new Set(), initialized: false };
  }
  return w.__notifCtl;
}

export async function startNotificationsFor(userId, userEmail = '') {
  const st = getState();
  if (!userId) {
    return () => {};
  }
  const emailLower = String(userEmail || window.appState?.currentUser?.email || '').toLowerCase();
  if (st.unsub && st.uid === userId && st.email === emailLower) {
    return st.unsub;
  }
  if (st.unsub) { try { st.unsub(); } catch {} }

  const { listenByRecipient } = await import('@data/repositories/notificationsRepo.js');
  st.uid = userId; st.email = emailLower;
  st.initialized = false;
  st.lastIds = new Set(Array.isArray(window.appState?.notifications) ? window.appState.notifications.map(n => n.id) : []);
  st.lastSeenAt = Math.max(0, ...(Array.isArray(window.appState?.notifications) ? window.appState.notifications.map(n => toMillis(n.createdAt)) : [0]));

  const prefs = await getUserPrefs(userId);
  st.unsub = listenByRecipient(userId, (items) => {
    // Atualiza estado global
    window.appState = window.appState || {};
    window.appState.notifications = items;

    // Notificar UI sobre atualização (para badges, etc.)
    updateNotificationBadge(items);
    try { eventBus.emit('notifications:updated', items); } catch {}
    // Primeiro snapshot só semeia o estado: não dispara toast de notificações antigas.
    if (!st.initialized) {
      st.initialized = true;
      st.lastIds = new Set(items.map(n => n.id));
      st.lastSeenAt = Math.max(0, ...items.map(n => toMillis(n.createdAt)));
      return;
    }

    // Novas notificações: toasts
    if (getToastsEnabled()) {
      try {
        for (const n of items) {
          const ts = toMillis(n.createdAt);
          if (!st.lastIds.has(n.id) && ts >= st.lastSeenAt) {
            if (!isToastAllowed(prefs, n)) {
              continue;
            }
            const message = makeToastMessage(n);
            try {
              // Preferir integração por eventBus
              const isInvite = n.type === 'budget_invitation';
            eventBus.emit('snackbar:show', { message, type: 'info', duration: isInvite ? 8000 : 3500, action: { label: isInvite ? 'Aceitar' : 'Ver', onClick: () => { try { window.location.hash = isInvite ? '#/settings' : '#/notifications'; } catch {} } } });
            } catch {
              try { window.Snackbar?.({ message, type: 'info', duration: 3500 }); } catch {}
            }

            // Também exibir notificação do sistema se permitido
            (async () => {
              try {
                const allowed = await ensureWebNotificationPermission();
                if (allowed) {
                  const title = 'Financeiro • Nova notificação';
                  const body = message;
                  const icon = '/icon-192.png';
                  showWebNotification(title, { body, icon, tag: `notif-${n.id}` });
                }
              } catch { /* ignore */ }
            })();
          }
        }
      } catch {}
    }

    // Atualiza marcadores para próxima rodada
    st.lastIds = new Set(items.map(n => n.id));
    st.lastSeenAt = Math.max(0, ...items.map(n => toMillis(n.createdAt)));
  }, 100, emailLower);

  return st.unsub;
}

export function stopNotifications() {
  const st = getState();
  if (st.unsub) { try { st.unsub(); } catch {} }
  st.unsub = null; st.uid = null; st.email = ''; st.initialized = false; updateNotificationBadge([]);
}

export async function markAllAsRead() {
  const list = Array.isArray(window.appState?.notifications) ? window.appState.notifications : [];
  const ids = list.filter(n => !n.read).map(n => n.id);
  if (!ids.length) {
    return;
  }
  const { markManyAsRead } = await import('@data/repositories/notificationsRepo.js');
  await markManyAsRead(ids);
}

export async function deleteAllRead() {
  const list = Array.isArray(window.appState?.notifications) ? window.appState.notifications : [];
  const ids = list.filter(n => n.read).map(n => n.id);
  if (!ids.length) {
    return;
  }
  const { deleteMany } = await import('@data/repositories/notificationsRepo.js');
  await deleteMany(ids);
}

export async function markOneAsRead(id) {
  if (!id) {
    return;
  }
  const { markAsRead } = await import('@data/repositories/notificationsRepo.js');
  await markAsRead(id);
}

// Fixar/Desfixar
export async function pinOne(id, pinned = true) {
  if (!id) { return; }
  const { pin } = await import('@data/repositories/notificationsRepo.js');
  await pin(id, pinned);
  try { eventBus.emit('snackbar:show', { message: pinned ? 'Notificação fixada' : 'Notificação desfixada', type: 'success', duration: 1800 }); } catch {}
}

export async function pinAllRead(pinned = true) {
  const list = Array.isArray(window.appState?.notifications) ? window.appState.notifications : [];
  const ids = list.filter(n => n.read && !n.archivedAt).map(n => n.id);
  if (!ids.length) { return; }
  const { pinMany } = await import('@data/repositories/notificationsRepo.js');
  await pinMany(ids, pinned);
  try { eventBus.emit('snackbar:show', { message: pinned ? 'Lidas fixadas' : 'Lidas desfixadas', type: 'success', duration: 1800 }); } catch {}
}

// Arquivar/Desarquivar
export async function archiveOne(id, archived = true) {
  if (!id) { return; }
  const { archive } = await import('@data/repositories/notificationsRepo.js');
  await archive(id, archived);
  try { eventBus.emit('snackbar:show', { message: archived ? 'Notificação arquivada' : 'Notificação restaurada', type: 'info', duration: 1800 }); } catch {}
}

export async function archiveAllRead() {
  const list = Array.isArray(window.appState?.notifications) ? window.appState.notifications : [];
  const ids = list.filter(n => n.read && !n.archivedAt).map(n => n.id);
  if (!ids.length) { return; }
  const { archiveMany } = await import('@data/repositories/notificationsRepo.js');
  await archiveMany(ids);
  try { eventBus.emit('snackbar:show', { message: 'Notificações lidas arquivadas', type: 'info', duration: 2000 }); } catch {}
}
