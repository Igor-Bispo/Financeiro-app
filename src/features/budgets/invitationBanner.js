// Convite pendente óbvio logo ao entrar: banner fixo com Aceitar/Recusar,
// sem precisar caçar em Configurações. Também continua em
// Configurações → Orçamentos → Convites recebidos.

export function inviterLabel(inv) {
  return String(inv?.invitedByUserName || '').trim()
    || String(inv?.invitedByUserEmail || '').trim()
    || 'Alguém';
}

export function invitationText(inv) {
  const budget = String(inv?.budgetName || '').trim() || 'orçamento';
  return `${inviterLabel(inv)} convidou você para o orçamento "${budget}".`;
}

export function removeInvitationBanner() {
  document.getElementById('pending-invitation-banner')?.remove();
}

export function renderPendingInvitationBanner(invitations, { onAccept, onDecline } = {}) {
  removeInvitationBanner();
  const list = Array.isArray(invitations) ? invitations.filter(Boolean) : [];
  if (!list.length || typeof document === 'undefined') return null;
  const inv = list[0];

  const banner = document.createElement('section');
  banner.id = 'pending-invitation-banner';
  banner.className = 'pending-invitation-banner';
  banner.setAttribute('role', 'alert');
  banner.setAttribute('aria-label', 'Convite de orçamento pendente');

  const text = document.createElement('div');
  text.className = 'pending-invitation-text';
  const title = document.createElement('strong');
  title.textContent = list.length > 1
    ? `📩 Você tem ${list.length} convites de orçamento`
    : '📩 Convite de orçamento para você';
  const detail = document.createElement('span');
  detail.textContent = invitationText(inv);
  const status = document.createElement('span');
  status.className = 'pending-invitation-status';
  status.setAttribute('role', 'status');
  text.append(title, detail, status);

  const actions = document.createElement('div');
  actions.className = 'pending-invitation-actions';
  const accept = document.createElement('button');
  accept.type = 'button';
  accept.className = 'pending-invitation-accept';
  accept.textContent = 'Aceitar e entrar';
  const decline = document.createElement('button');
  decline.type = 'button';
  decline.className = 'pending-invitation-decline';
  decline.textContent = 'Recusar';
  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'pending-invitation-later';
  later.textContent = 'Agora não';
  actions.append(accept, decline, later);
  banner.append(text, actions);
  document.body.appendChild(banner);

  const busy = (label) => {
    accept.disabled = true; decline.disabled = true; later.disabled = true;
    status.textContent = label;
  };
  const fail = (e, fallback) => {
    accept.disabled = false; decline.disabled = false; later.disabled = false;
    status.textContent = e?.message || fallback;
  };
  accept.addEventListener('click', async () => {
    busy('Aceitando e entrando no orçamento…');
    try { await onAccept?.(inv); } catch (e) { fail(e, 'Não foi possível aceitar o convite.'); }
  });
  decline.addEventListener('click', async () => {
    busy('Recusando o convite…');
    try { await onDecline?.(inv); } catch (e) { fail(e, 'Não foi possível recusar o convite.'); }
  });
  later.addEventListener('click', () => {
    removeInvitationBanner();
    try { window.Snackbar?.({ message: 'Convite guardado em Configurações → Orçamentos → Convites recebidos.', type: 'info' }); } catch {}
  });
  return banner;
}

// Chamado ao entrar (bootstrap e pós-login). Não bloqueia a abertura:
// se a consulta falhar, o convite continua visível em Configurações.
export async function checkPendingInvitations(user) {
  if (!user?.uid || typeof document === 'undefined') return [];
  const sharing = await import('./sharing.js');
  const invitations = await sharing.listReceivedInvitations(user);
  await Promise.all(invitations.map((inv) => sharing.ensureInvitationNotification?.(inv, user)));
  if (!invitations.length) { removeInvitationBanner(); return invitations; }

  const showNext = (rest) => renderPendingInvitationBanner(rest, {
    onAccept: async (inv) => {
      await sharing.acceptInvitation(inv.id, user);
      await sharing.markInvitationNotificationRead?.(inv.id, user);
      const budgetsService = await import('./service.js');
      const budgets = await budgetsService.loadUserBudgets(user.uid);
      const joined = budgets.find((b) => b.id === inv.budgetId)
        || { id: inv.budgetId, nome: inv.budgetName || 'Orçamento' };
      removeInvitationBanner();
      // budget:changed recarrega tudo e abre o Dashboard já neste orçamento.
      budgetsService.setCurrentBudgetGlobal(joined);
      try { window.Snackbar?.({ message: `Convite aceito. Você entrou em "${joined.nome || inv.budgetName || 'orçamento'}".`, type: 'success' }); } catch {}
      const restAfter = rest.filter((i) => i.id !== inv.id);
      if (restAfter.length) showNext(restAfter);
    },
    onDecline: async (inv) => {
      await sharing.declineInvitation(inv.id, user);
      await sharing.markInvitationNotificationRead?.(inv.id, user);
      try { window.Snackbar?.({ message: 'Convite recusado.', type: 'info' }); } catch {}
      showNext(rest.filter((i) => i.id !== inv.id));
    },
  });
  showNext(invitations);
  return invitations;
}
