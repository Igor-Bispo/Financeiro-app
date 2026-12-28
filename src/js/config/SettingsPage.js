import '../../css/grupo-servo-contatos.css';
// settings page - minimal, stable shim
/* eslint-disable no-console */
/* global window, localStorage, Notification */
import * as authService from '@features/auth/service.js';
import { logout as authLogout } from '@features/auth/service.js';
import { getThemePreference, getResolvedTheme, setThemePreference } from '@features/theme/ThemeService.js';
import { showConfirmationModal, showMessageModal, showInputModal } from '@features/ui/confirmModal.js';
import { buildBudgetMembers, isBudgetOwner } from '@features/budgets/members.js';
import { settingsCartoesHtml, setupSettingsCartoes } from '@features/cartoes/cartoesUi.js';

// Orçamentos: lista com nome + ID, criar, trocar, renomear, sair e
// compartilhar. Serviços importados sob demanda para não pesar a tela.
function setupSharing() {
  const status = document.getElementById('sharing-status');
  const current = document.getElementById('sharing-current');
  const listBox = document.getElementById('budgets-list');
  const user = window?.appState?.currentUser || null;
  const say = (msg) => { if (status) status.textContent = msg; };
  // Aviso curto na tela alem do texto de status (que fica no fim da secao).
  const toast = (msg, type = 'success') => { try { window.Snackbar?.show?.(msg, type); } catch {} };
  const loadSharing = () => import('../../features/budgets/sharing.js');
  const loadBudgets = () => import('../../features/budgets/service.js');
  const activeBudget = () => window?.appState?.currentBudget || null;
  const budgetName = (b) => String(b?.nome || '').trim() || 'Orçamento sem nome';
  // Dono de verdade é só userId/criadoPor, igual à regra fechada e à
  // lista de membros. Um campo isOwner gravado no documento (legado)
  // não manda: era ele que dizia "Você é o dono" sem botão Remover
  // quando o dono real era outra conta (print de 2026-12-17).
  const isOwner = (b) => isBudgetOwner(b, user?.uid);
  let budgets = Array.isArray(window?.appState?.budgets) ? [...window.appState.budgets] : [];
  let membersByBudget = new Map();

  const paintCurrent = () => {
    const budget = activeBudget();
    if (current) {
      current.textContent = budget
        ? `Você está em: ${budgetName(budget)} · ID: ${budget.id}`
        : 'Nenhum orçamento selecionado.';
    }
    const leaveBtn = document.getElementById('sharing-leave');
    if (leaveBtn) leaveBtn.textContent = budget ? `Sair de "${budgetName(budget)}"` : 'Sair do orçamento atual';
    const copyBtn = document.getElementById('sharing-copy-id');
    if (copyBtn) copyBtn.textContent = budget ? `Copiar ID de "${budgetName(budget)}"` : 'Copiar ID do orçamento atual';
    const inviteBtn = document.getElementById('sharing-invite');
    if (inviteBtn) inviteBtn.textContent = budget ? `Convidar para "${budgetName(budget)}"` : 'Convidar para o orçamento atual';
  };

  const copyId = async (budget) => {
    if (!budget?.id) return say('Selecione um orçamento primeiro.');
    try {
      await navigator.clipboard.writeText(budget.id);
      say(`ID de "${budgetName(budget)}" copiado. Quem tiver o ID pode pedir acesso; só entra depois que o dono aprovar.`);
    } catch { say(`ID de "${budgetName(budget)}": ${budget.id}`); }
  };

  // Trocar de orçamento sem sair da conta: budget:changed recarrega
  // transações/categorias/listeners e abre o Dashboard já no novo orçamento.
  const switchTo = async (budget, btn) => {
    if (!budget?.id) return;
    if (activeBudget()?.id === budget.id) { say(`Você já está em "${budgetName(budget)}".`); toast(`Você já está em "${budgetName(budget)}"`); return; }
    // Feedback no próprio botão + aviso na tela: o texto de status fica
    // no fim da seção e o usuário não via nada acontecer (27/12).
    if (btn) { btn.disabled = true; btn.textContent = `Entrando em "${budgetName(budget)}"…`; }
    say(`Entrando em "${budgetName(budget)}"… atualizando tudo.`);
    toast(`Entrando em "${budgetName(budget)}"…`, 'info');
    try {
      const { setCurrentBudgetGlobal } = await loadBudgets();
      // budget:changed recarrega tudo e abre o Dashboard no topo.
      setCurrentBudgetGlobal(budget);
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = `Entrar em "${budgetName(budget)}"`; }
      throw e;
    }
  };

  const leaveOne = async (budget) => {
    if (!budget?.id) return;
    if (isOwner(budget)) {
      say(`Você é o dono de "${budgetName(budget)}": o dono não sai do próprio orçamento.`);
      return;
    }
    const sair = await showConfirmationModal({
      title: `Sair de "${budgetName(budget)}"?`,
      message: `Você perde o acesso a "${budgetName(budget)}". Para voltar, precisará de um novo convite ou pedir acesso pelo ID e o dono aprovar. Os outros orçamentos continuam na sua conta.`,
      confirmText: `Sair de "${budgetName(budget)}"`,
      variant: 'danger',
      icon: '🚪',
    });
    if (!sair) return;
    const { leaveBudget } = await loadSharing();
    await leaveBudget(budget, user);
    const wasActive = activeBudget()?.id === budget.id;
    budgets = budgets.filter((b) => b.id !== budget.id);
    if (window.appState) window.appState.budgets = budgets;
    paintList();
    if (wasActive && budgets.length) {
      toast(`Você saiu de "${budgetName(budget)}"`); say(`Você saiu de "${budgetName(budget)}". Entrando em "${budgetName(budgets[0])}"…`);
      await switchTo(budgets[0]);
    } else if (wasActive) {
      if (window.appState) window.appState.currentBudget = null;
      paintCurrent();
      toast(`Você saiu de "${budgetName(budget)}"`); say(`Você saiu de "${budgetName(budget)}". Crie um novo orçamento ou entre pelo ID.`);
    } else {
      toast(`Você saiu de "${budgetName(budget)}"`); say(`Você saiu de "${budgetName(budget)}".`);
    }
  };

  const renameOne = async (budget) => {
    const nome = await showInputModal({
      title: 'Renomear orçamento',
      message: `Novo nome para "${budgetName(budget)}":`,
      placeholder: 'Ex.: Casa, Empresa, Viagem',
      initialValue: budgetName(budget),
      confirmText: 'Salvar nome',
      icon: '✏️',
      label: 'Nome do orçamento',
    });
    if (!nome) return;
    try {
      const { renameBudget } = await loadBudgets();
      await renameBudget(budget.id, nome);
      budget.nome = nome;
      const active = activeBudget();
      if (active?.id === budget.id) active.nome = nome;
      paintCurrent(); paintList();
      say(`Orçamento renomeado para "${nome}".`); toast(`Orçamento renomeado para "${nome}"`);
    } catch (e) { say(e.message || 'Não foi possível renomear o orçamento.'); }
  };

  // Excluir orçamento: só o dono, com confirmação dupla (aviso do que
  // apaga + digitar o nome). Não exclui o último orçamento da conta:
  // sem nenhum, o app fica sem onde lançar — crie outro antes.
  const deleteOne = async (budget) => {
    if (!isOwner(budget)) {
      say(`Só o dono pode excluir "${budgetName(budget)}". Para sair dele, use o botão Sair.`);
      return;
    }
    if (budgets.length <= 1) {
      say(`"${budgetName(budget)}" é seu único orçamento. Crie um novo antes de excluir este, para o app não ficar sem orçamento.`);
      return;
    }
    const membros = (membersByBudget.get(budget.id) || buildBudgetMembers(budget, user)).length;
    const confirmar = await showConfirmationModal({
      title: `Excluir "${budgetName(budget)}"?`,
      message: `Isso apaga o orçamento "${budgetName(budget)}" inteiro: lançamentos, categorias e recorrentes dele somem para todo mundo${membros > 1 ? `, e as ${membros} pessoas com acesso perdem o acesso` : ''}.\n\nNão tem volta. Os outros orçamentos continuam na sua conta.`,
      confirmText: 'Continuar para excluir',
      variant: 'danger',
      icon: '🗑️',
    });
    if (!confirmar) return;
    const digitado = await showInputModal({
      title: 'Confirme a exclusão',
      message: `Para excluir de vez, digite o nome do orçamento: ${budgetName(budget)}`,
      placeholder: budgetName(budget),
      confirmText: `Excluir "${budgetName(budget)}"`,
      icon: '⚠️',
      label: 'Nome do orçamento',
    });
    if (!digitado) return;
    if (String(digitado).trim().toLowerCase() !== budgetName(budget).toLowerCase()) {
      say(`O nome digitado não confere. "${budgetName(budget)}" NÃO foi excluído.`);
      return;
    }
    const wasActive = activeBudget()?.id === budget.id;
    const { deleteOwnedBudget } = await loadBudgets();
    say(`Excluindo "${budgetName(budget)}"…`);
    await deleteOwnedBudget(budget, user);
    budgets = budgets.filter((b) => b.id !== budget.id);
    membersByBudget.delete(budget.id);
    if (window.appState) window.appState.budgets = budgets;
    try {
      if (localStorage.getItem('currentBudgetId') === budget.id) localStorage.removeItem('currentBudgetId');
    } catch {}
    paintList();
    if (wasActive && budgets.length) {
      toast(`Orçamento "${budgetName(budget)}" excluído com sucesso`); say(`"${budgetName(budget)}" foi excluído. Entrando em "${budgetName(budgets[0])}"…`);
      await switchTo(budgets[0]);
    } else {
      paintCurrent();
      toast(`Orçamento "${budgetName(budget)}" excluído com sucesso`); say(`"${budgetName(budget)}" foi excluído.`);
    }
  };

  // Resetar do zero: só o dono, com modal de certeza + digitar o nome.
  // Apaga lançamentos, categorias, recorrentes/parcelas e metas;
  // mantém orçamento, nome/ID, dono, membros e convites.
  const resetOne = async (budget) => {
    if (!isOwner(budget)) {
      say(`Só o dono pode resetar "${budgetName(budget)}" do zero.`);
      return;
    }
    const confirmar = await showConfirmationModal({
      title: `Resetar "${budgetName(budget)}" do zero?`,
      message: `Tem certeza que quer resetar do zero o orçamento "${budgetName(budget)}"?\n\nApaga: lançamentos, categorias, recorrentes/parcelas e metas.\nMantém: o orçamento, o nome/ID, o dono, os membros e os convites.\n\nNão tem volta. Os outros orçamentos não são afetados.`,
      confirmText: 'Continuar para resetar',
      variant: 'danger',
      icon: '🧹',
    });
    if (!confirmar) return;
    const digitado = await showInputModal({
      title: 'Confirme o reset',
      message: `Para resetar de vez, digite o nome do orçamento: ${budgetName(budget)}`,
      placeholder: budgetName(budget),
      confirmText: 'Resetar do zero',
      icon: '⚠️',
      label: 'Nome do orçamento',
    });
    if (!digitado) return;
    if (String(digitado).trim().toLowerCase() !== budgetName(budget).toLowerCase()) {
      say(`O nome digitado não confere. "${budgetName(budget)}" NÃO foi resetado.`);
      return;
    }
    const { resetOwnedBudget } = await loadBudgets();
    say(`Resetando "${budgetName(budget)}"…`);
    const resultado = await resetOwnedBudget(budget, user);
    toast(`Orçamento "${budgetName(budget)}" resetado do zero`);
    say(`"${budgetName(budget)}" foi resetado do zero (${resultado?.apagados ?? 0} itens apagados). Membros e convites continuam.`);
    if (activeBudget()?.id === budget.id) {
      const { setCurrentBudgetGlobal } = await loadBudgets();
      setCurrentBudgetGlobal({ ...budget });
    }
  };

  // Remover uma pessoa: só o dono, nunca o dono nem a si mesmo.
  // Confirmação bonita nomeando a pessoa e o orçamento.
  const removeOne = async (budget, member, btn) => {
    const quem = member.email && member.name ? `${member.name} (${member.email})` : member.label;
    const remover = await showConfirmationModal({
      title: `Remover ${member.label}?`,
      message: `${quem} perde o acesso a "${budgetName(budget)}" e para de receber as notificações deste orçamento.\n\nSe a pessoa guardar o ID, ela só volta se pedir acesso de novo e você aprovar.`,
      confirmText: 'Remover pessoa',
      variant: 'danger',
      icon: '👤',
    });
    if (!remover) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Removendo…'; }
    try {
      const { removeBudgetMember } = await loadSharing();
      await removeBudgetMember(budget, member, user);
      budget.usuariosPermitidos = (budget.usuariosPermitidos || []).filter((id) => id !== member.uid);
      budget.membros = (budget.membros || []).filter((id) => id !== member.uid);
      membersByBudget.set(budget.id,
        (membersByBudget.get(budget.id) || []).filter((m) => m.uid !== member.uid));
      paintList();
      say(`${member.label} foi removido(a) de "${budgetName(budget)}".`); toast(`${member.label} removido(a) de "${budgetName(budget)}"`);
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Remover'; }
      say(e.message || 'Não foi possível remover essa pessoa.');
    }
  };

  // Com quem este orçamento está compartilhado: dono identificado,
  // nome/e-mail quando dá para saber e botão Remover só para o dono.
  function paintMembers(budget) {
    const members = membersByBudget.get(budget.id) || buildBudgetMembers(budget, user);
    const section = document.createElement('div');
    section.className = 'budget-members';
    const title = document.createElement('div');
    title.className = 'budget-members-title';
    title.textContent = members.length > 1
      ? `👥 Compartilhado com (${members.length} pessoas)`
      : '👥 Só o dono tem acesso';
    section.appendChild(title);
    members.forEach((member) => {
      const row = document.createElement('div');
      row.className = 'budget-member-row';
      row.dataset.memberUid = member.uid;
      const info = document.createElement('div');
      info.className = 'budget-member-info';
      const nameLine = document.createElement('div');
      nameLine.className = 'budget-member-name';
      const name = document.createElement('strong');
      name.textContent = member.label;
      nameLine.appendChild(name);
      if (member.isOwner) {
        const badge = document.createElement('span');
        badge.className = 'budget-row-badge';
        badge.textContent = 'Dono';
        nameLine.appendChild(badge);
      }
      if (member.isCurrentUser) {
        const badge = document.createElement('span');
        badge.className = 'budget-row-badge';
        badge.textContent = 'Você';
        nameLine.appendChild(badge);
      }
      info.appendChild(nameLine);
      if (member.detail) {
        const detail = document.createElement('div');
        detail.className = 'budget-member-detail';
        detail.textContent = member.detail;
        info.appendChild(detail);
      }
      row.appendChild(info);
      if (member.canRemove) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'budget-member-remove';
        btn.textContent = 'Remover';
        btn.setAttribute('aria-label', `Remover ${member.label} de "${budgetName(budget)}"`);
        btn.addEventListener('click', () => {
          removeOne(budget, member, btn).catch((e) => say(e.message || 'Algo não deu certo.'));
        });
        row.appendChild(btn);
      }
      section.appendChild(row);
    });
    const note = document.createElement('p');
    note.className = 'budget-members-note';
    note.textContent = isOwner(budget)
      ? 'Você é o dono: pode remover quem não deve mais acessar.'
      : 'Só o dono do orçamento pode remover pessoas.';
    section.appendChild(note);
    return section;
  }

  function paintList() {
    if (!listBox) return;
    listBox.innerHTML = '';
    if (!budgets.length) {
      const empty = document.createElement('p');
      empty.className = 'budgets-empty';
      empty.textContent = user?.uid
        ? 'Nenhum orçamento encontrado. Crie um novo ou entre pelo ID.'
        : 'Entre com sua conta Google para ver seus orçamentos.';
      listBox.appendChild(empty);
      return;
    }
    const activeId = activeBudget()?.id;
    budgets.forEach((budget) => {
      const active = budget.id === activeId;
      const row = document.createElement('div');
      row.className = `budget-row${active ? ' budget-row--active' : ''}`;
      row.dataset.budgetId = budget.id;

      const head = document.createElement('div');
      head.className = 'budget-row-head';
      const name = document.createElement('strong');
      name.className = 'budget-row-name';
      name.textContent = budgetName(budget);
      head.appendChild(name);
      const badges = [];
      if (active) badges.push('✅ Ativo');
      badges.push(isOwner(budget) ? 'Dono' : 'Compartilhado');
      badges.forEach((text) => {
        const badge = document.createElement('span');
        badge.className = 'budget-row-badge';
        badge.textContent = text;
        head.appendChild(badge);
      });
      row.appendChild(head);

      const idLine = document.createElement('div');
      idLine.className = 'budget-row-id';
      idLine.textContent = `ID: ${budget.id}`;
      row.appendChild(idLine);
      row.appendChild(paintMembers(budget));

      const actions = document.createElement('div');
      actions.className = 'budget-row-actions';
      const addBtn = (label, fn, cls) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        if (cls) btn.className = cls;
        btn.addEventListener('click', () => { Promise.resolve(fn(btn)).catch((e) => say(e.message || 'Algo não deu certo.')); });
        actions.appendChild(btn);
        return btn;
      };
      if (!active) addBtn(`Entrar em "${budgetName(budget)}"`, (btn) => switchTo(budget, btn), 'budget-row-use');
      addBtn('Copiar ID', () => copyId(budget));
      addBtn('Renomear', () => renameOne(budget));
      if (!isOwner(budget)) addBtn(`Sair de "${budgetName(budget)}"`, () => leaveOne(budget), 'budget-row-leave');
      if (isOwner(budget)) addBtn('🧹 Resetar orçamento do zero', () => resetOne(budget), 'budget-row-reset');
      if (isOwner(budget)) addBtn(`🗑️ Excluir "${budgetName(budget)}"`, () => deleteOne(budget), 'budget-row-delete');
      row.appendChild(actions);
      listBox.appendChild(row);
    });
  }


  async function paintAccessRequests() {
    const box = document.getElementById('sharing-access-requests');
    if (!box || !user?.uid) return;
    const { listPendingAccessRequests, approveAccessRequest, denyAccessRequest } = await loadSharing();
    const requests = await listPendingAccessRequests(budgets, user);
    if (!requests.length) { box.textContent = 'Nenhum pedido aguardando aprovação.'; return; }
    box.innerHTML = '';
    requests.forEach((req) => {
      const budget = budgets.find((b) => b.id === req.budgetId);
      const row = document.createElement('div');
      row.className = 'received-invitation-row';
      const label = document.createElement('div');
      label.className = 'received-invitation-label';
      const title = document.createElement('strong');
      title.textContent = `🔐 ${req.requesterName || req.requesterEmail || 'Alguém'} pediu acesso`;
      const from = document.createElement('span');
      from.textContent = `${req.requesterEmail || ''} quer entrar em "${req.budgetName}". Aprove só se for pessoa da sua confiança.`;
      label.append(title, from);
      const actions = document.createElement('div');
      actions.className = 'received-invitation-actions';
      const approve = document.createElement('button');
      approve.type = 'button'; approve.className = 'received-invitation-accept';
      approve.textContent = 'Aprovar e liberar';
      approve.addEventListener('click', async () => {
        approve.disabled = true; deny.disabled = true;
        try {
          await approveAccessRequest(req, budget, user);
          say(`Acesso aprovado para ${req.requesterEmail || 'a pessoa'} em "${req.budgetName}".`);
          toast('Acesso aprovado');
          await refreshBudgets();
        } catch (e) { approve.disabled = false; deny.disabled = false; say(e.message || 'Não foi possível aprovar.'); }
      });
      const deny = document.createElement('button');
      deny.type = 'button'; deny.className = 'received-invitation-decline';
      deny.textContent = 'Recusar';
      deny.addEventListener('click', async () => {
        approve.disabled = true; deny.disabled = true;
        try {
          await denyAccessRequest(req, budget, user);
          say(`Pedido de ${req.requesterEmail || 'acesso'} recusado.`);
          await refreshBudgets();
        } catch (e) { approve.disabled = false; deny.disabled = false; say(e.message || 'Não foi possível recusar.'); }
      });
      actions.append(approve, deny);
      row.append(label, actions);
      box.appendChild(row);
    });
  }

  const refreshBudgets = async () => {
    paintCurrent(); paintList();
    if (!user?.uid) return;
    try {
      const { loadUserBudgets } = await loadBudgets();
      budgets = await loadUserBudgets(user.uid);
      paintCurrent(); paintList();
      // Nome/e-mail de quem compartilha: enriquece a lista já pintada.
      try {
        const { loadBudgetMembers } = await loadSharing();
        membersByBudget = await loadBudgetMembers(budgets, user);
        paintList();
      } catch { /* lista com dono/você continua visível */ }
      paintAccessRequests().catch(() => {});
    } catch (e) {
      say(e.message || 'Não foi possível carregar seus orçamentos.');
    }
  };

  document.getElementById('budget-create')?.addEventListener('click', async () => {
    const nome = await showInputModal({
      title: 'Novo orçamento',
      message: 'Dê um nome ao orçamento. Ele ganha um ID próprio para compartilhar.',
      placeholder: 'Ex.: Casa, Empresa, Viagem',
      confirmText: 'Criar orçamento',
      icon: '👛',
      label: 'Nome do novo orçamento',
    });
    if (!nome) return;
    try {
      const { createNamedBudget } = await loadBudgets();
      const created = await createNamedBudget(user, nome);
      budgets = [created, ...budgets.filter((b) => b.id !== created.id)];
      if (window.appState) window.appState.budgets = budgets;
      paintList();
      await showMessageModal({
        title: `Orçamento "${created.nome}" criado`,
        message: `ID: ${created.id}

O ID sozinho não entra: quem tiver o ID pode pedir acesso, e só entra depois que você aprovar em Configurações → Orçamentos → Pedidos de acesso.

Você vai entrar nele agora.`,
        buttonText: `Entrar em "${created.nome}"`,
        icon: '✅',
        variant: 'success',
      });
      await switchTo(created);
    } catch (e) { say(e.message || 'Não foi possível criar o orçamento.'); }
  });

  document.getElementById('sharing-copy-id')?.addEventListener('click', () => copyId(activeBudget()));

  document.getElementById('sharing-invite')?.addEventListener('click', async () => {
    try {
      const { inviteToBudget } = await loadSharing();
      const emailInput = document.getElementById('share-email');
      const email = emailInput?.value || '';
      const budget = activeBudget();
      await inviteToBudget({ budget, user, email });
      if (emailInput) emailInput.value = '';
      say(`Convite enviado para ${email.trim()}.`);
      await showMessageModal({
        title: 'Convite enviado 📩',
        message: `Avise ${email.trim()} para abrir o Servo Finanças e entrar com esse mesmo e-mail do Google.\n\nLogo ao entrar, aparece um aviso na tela com “Aceitar e entrar”. Também fica em Configurações → Orçamentos → Convites recebidos.\n\nAo aceitar, a pessoa entra direto em "${budgetName(budget)}".`,
        buttonText: 'Entendi',
        icon: '✅',
        variant: 'success',
      });
    } catch (e) { say(e.message || 'Não foi possível enviar o convite.'); }
  });

  document.getElementById('sharing-enter')?.addEventListener('click', async () => {
    try {
      const { requestBudgetAccessById } = await loadSharing();
      const id = document.getElementById('sharing-enter-id')?.value || '';
      const result = await requestBudgetAccessById(id, user);
      if (result.status === 'member' && result.budget) {
        budgets = [result.budget, ...budgets.filter((b) => b.id !== result.budget.id)];
        if (window.appState) window.appState.budgets = budgets;
        paintList();
        say(`Você já tem acesso a "${budgetName(result.budget)}".`);
        await switchTo(result.budget);
        return;
      }
      say(result.already
        ? 'Seu pedido já está aguardando aprovação do dono deste orçamento.'
        : 'Pedido enviado. Você só entra depois que o dono aprovar em Configurações → Orçamentos → Pedidos de acesso.');
      toast('Pedido de acesso enviado', 'info');
    } catch (e) { say(e.message || 'Não foi possível pedir acesso pelo ID.'); }
  });

  document.getElementById('sharing-leave')?.addEventListener('click', () => {
    const budget = activeBudget();
    if (!budget) return say('Selecione um orçamento primeiro.');
    leaveOne(budget).catch((e) => say(e.message || 'Não foi possível sair do orçamento.'));
  });

  // Convites recebidos (aceitar/recusar) — destaque no topo de Orçamentos
  const box = document.getElementById('sharing-invitations');
  if (box && user?.uid) {
    loadSharing().then(async ({ listReceivedInvitations, acceptInvitation, declineInvitation, markInvitationNotificationRead }) => {
      const invitations = await listReceivedInvitations(user);
      if (!invitations.length) { box.textContent = 'Nenhum convite pendente para você.'; return; }
      box.innerHTML = '';
      invitations.forEach((inv) => {
        const row = document.createElement('div');
        row.className = 'received-invitation-row';
        const label = document.createElement('div');
        label.className = 'received-invitation-label';
        const title = document.createElement('strong');
        title.textContent = `📩 Convite para "${inv.budgetName || 'orçamento'}"`;
        const from = document.createElement('span');
        const inviter = String(inv.invitedByUserName || '').trim()
          || String(inv.invitedByUserEmail || '').trim() || 'Alguém';
        from.textContent = `${inviter} convidou você. Toque em Aceitar para entrar neste orçamento.`;
        label.append(title, from);
        const actions = document.createElement('div');
        actions.className = 'received-invitation-actions';
        const accept = document.createElement('button');
        accept.type = 'button'; accept.className = 'received-invitation-accept';
        accept.textContent = 'Aceitar e entrar';
        accept.addEventListener('click', async () => {
          accept.disabled = true; decline.disabled = true;
          try {
            await acceptInvitation(inv.id, user);
            await markInvitationNotificationRead?.(inv.id, user);
            row.remove();
            if (!box.querySelector('.received-invitation-row')) box.textContent = 'Nenhum convite pendente para você.';
            await refreshBudgets();
            const joined = budgets.find((b) => b.id === inv.budgetId);
            say(`Convite aceito: "${inv.budgetName || 'orçamento'}".`); toast(`Convite aceito. Você entrou em "${inv.budgetName || 'orçamento'}"`);
            if (joined) await switchTo(joined);
          } catch (e) {
            accept.disabled = false; decline.disabled = false;
            say(e.message || 'Não foi possível aceitar o convite.');
          }
        });
        const decline = document.createElement('button');
        decline.type = 'button'; decline.className = 'received-invitation-decline';
        decline.textContent = 'Recusar';
        decline.addEventListener('click', async () => {
          accept.disabled = true; decline.disabled = true;
          try {
            await declineInvitation(inv.id, user);
            await markInvitationNotificationRead?.(inv.id, user);
            say('Convite recusado.'); toast('Convite recusado', 'info'); row.remove();
            if (!box.querySelector('.received-invitation-row')) box.textContent = 'Nenhum convite pendente para você.';
          } catch (e) {
            accept.disabled = false; decline.disabled = false;
            say(e.message || 'Não foi possível recusar o convite.');
          }
        });
        actions.append(accept, decline);
        row.append(label, actions);
        box.appendChild(row);
      });
    }).catch((e) => { box.textContent = e.message || 'Não foi possível carregar os convites.'; });
  }
  refreshBudgets();
}

// Segurança: biometria (Face ID/digital) como trava local deste aparelho.
// O login continua sendo o Google; a biometria desbloqueia a sessão que
// já existe aqui ao abrir o app de novo.
function setupBiometricSettings() {
  const status = document.getElementById('biometric-status');
  const enableBtn = document.getElementById('biometric-enable');
  const disableBtn = document.getElementById('biometric-disable');
  if (!status || !enableBtn || !disableBtn) return;
  const user = window?.appState?.currentUser || null;
  const say = (msg) => { status.textContent = msg; };

  const paint = async () => {
    const bio = await import('../biometric-auth.js');
    const config = bio.loadBiometricConfig();
    const support = await bio.biometricSupport();
    if (!support.supported) {
      enableBtn.disabled = true;
      disableBtn.style.display = config ? '' : 'none';
      say('Este navegador não oferece Face ID/digital para o app. Abra o Servo Finanças no Safari para ativar a biometria.');
      return;
    }
    enableBtn.disabled = false;
    if (config && user?.uid && config.uid === user.uid) {
      enableBtn.textContent = '🔐 Biometria ativada neste aparelho';
      enableBtn.disabled = true;
      disableBtn.style.display = '';
      say(`Ativa para ${config.email || 'sua conta'}. Trava após 1 minuto sem usar o app e pede Face ID/digital para continuar, sem deslogar do Google. Qualquer toque ou rolagem reinicia a contagem.`);
    } else if (config) {
      enableBtn.textContent = '🔐 Ativar biometria para esta conta';
      disableBtn.style.display = '';
      say('A biometria deste aparelho foi ativada para outra conta. Ative para esta conta para trocar.');
    } else {
      enableBtn.textContent = '🔐 Ativar biometria (Face ID/digital)';
      disableBtn.style.display = 'none';
      say('Desligada. Ative para o app travar após 1 minuto sem usar e pedir Face ID/digital para continuar. O login continua sendo o Google.');
    }
  };

  enableBtn.addEventListener('click', async () => {
    if (!user?.uid) { say('Entre com sua conta Google primeiro para ativar a biometria.'); return; }
    enableBtn.disabled = true;
    say('Confirme com Face ID/digital para ativar…');
    try {
      const bio = await import('../biometric-auth.js');
      await bio.registerBiometric(user);
      try {
        const { markBiometricUnlocked } = await import('../../features/auth/AuthService.js');
        markBiometricUnlocked(user.uid);
      } catch {}
      say('Biometria ativada. Após 1 minuto sem tocar no app, ele trava e pede Face ID/digital para continuar.');
    } catch (e) {
      const bio = await import('../biometric-auth.js').catch(() => null);
      say(bio ? bio.biometricErrorMessagePT(e) : 'Não foi possível ativar a biometria. Tente de novo.');
    }
    paint().catch(() => {});
  });

  disableBtn.addEventListener('click', async () => {
    const desligar = await showConfirmationModal({
      title: 'Desativar biometria?',
      message: 'O app deixa de travar após 1 minuto sem usar neste aparelho. Você continua entrando com Google normalmente.',
      confirmText: 'Desativar biometria',
      variant: 'danger',
      icon: '🔓',
    });
    if (!desligar) return;
    try {
      const bio = await import('../biometric-auth.js');
      bio.removeBiometricConfig();
      say('Biometria desativada neste aparelho.');
    } catch { say('Não foi possível desativar agora. Tente de novo.'); }
    paint().catch(() => {});
  });

  paint().catch(() => say('Não foi possível verificar a biometria agora.'));
}


export function renderSettings(container) {
  const root = container || document.getElementById('app-root') || document.body;
  let el = document.getElementById('settings-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'settings-root';
    root.appendChild(el);
  }

  el.innerHTML = `
<div class="tab-container settings-page">
  <div class="tab-header"><h2 class="tab-title-highlight">⚙️ Configurações</h2></div>
  <div class="tab-content"><div class="content-spacing">
    <nav aria-label="Atalhos de Configurações" style="display:flex;gap:8px;overflow-x:auto;padding:2px 2px 10px">
      ${[['Orçamentos','cfg-orcamentos'],['Cartões','cfg-cartoes'],['Backup','cfg-aplicativo'],['Segurança','cfg-seguranca'],['IA local','cfg-ia'],['Guia','cfg-guia']].map(([t,id])=>`<button type="button" data-cfg-jump="${id}" style="flex:0 0 auto;min-height:44px;padding:0 16px;border-radius:999px">${t}</button>`).join('')}
    </nav>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>🎨 Aparência</h2></div>
      <div class="u-card settings-card">
        <p>Tema do aplicativo. No automático, acompanha o celular: claro de dia, escuro à noite.</p>
        <div class="theme-choice" role="group" aria-label="Tema do aplicativo">
          <button type="button" data-theme-choice="auto">Automático</button>
          <button type="button" data-theme-choice="light">Claro</button>
          <button type="button" data-theme-choice="dark">Escuro</button>
        </div>
        <p id="theme-status" role="status"></p>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>🔔 Notificações</h2></div>
      <div class="u-card settings-card">
        <label class="settings-check"><input id="notif-toasts-enabled" type="checkbox" /> Mostrar notificações do sistema</label>
        <p id="notif-perm-status" role="status"></p>
        <button id="notif-perm-btn" type="button">🔔 Ativar notificações neste aparelho</button>
        <button id="notif-test-btn" type="button">Testar notificação</button>
        <button id="btn-open-notifications">Abrir feed de Notificações</button>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2 id="cfg-orcamentos">👥 Orçamentos</h2></div>
      <div class="u-card settings-card" id="sharing-section">
        <div class="received-invitations-box">
          <h3>📩 Convites recebidos</h3>
          <p>Se alguém convidar você, o convite aparece aqui e também num aviso logo ao entrar no app. Toque em “Aceitar e entrar”.</p>
          <div id="sharing-invitations">Carregando convites…</div>
        </div>
        <div class="received-invitations-box">
          <h3>🔐 Pedidos de acesso</h3>
          <p>Quem colar o ID do seu orçamento aparece aqui. Só entra depois que você aprovar.</p>
          <div id="sharing-access-requests">Carregando pedidos…</div>
        </div>
        <p id="sharing-current"></p>
        <div id="budgets-list" aria-label="Seus orçamentos"></div>
        <button id="budget-create" type="button">➕ Criar novo orçamento</button>
        <p>O ID sozinho não dá acesso: quem tiver o ID pode pedir para entrar, e só entra depois que o dono aprovar.</p>
        <button id="sharing-copy-id" type="button">Copiar ID do orçamento atual</button>
        <label>E-mail para convidar<input id="share-email" type="email" placeholder="email@exemplo.com" /></label>
        <button id="sharing-invite" type="button">Convidar para o orçamento atual</button>
        <p>Depois de convidar, a outra pessoa abre o Servo Finanças, entra com esse mesmo e-mail do Google e aceita no aviso que aparece logo ao entrar — ou em Configurações → Orçamentos → Convites recebidos.</p>
        <label>Pedir acesso pelo ID do orçamento<input id="sharing-enter-id" type="text" placeholder="Cole o ID recebido" /></label>
        <button id="sharing-enter" type="button">Pedir acesso pelo ID</button>
        <button id="sharing-leave" type="button">Sair do orçamento atual</button>
        <p id="sharing-status" role="status"></p>
      </div>
    </div>
    ${settingsCartoesHtml()}
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2 id="cfg-aplicativo">🛠️ Aplicativo e backup</h2></div>
      <div class="u-card settings-card">
        <p id="backup-auto-status">💾 Backup automático: um por dia, guardado neste aparelho.</p>
        <button id="btn-backup-baixar" type="button">💾 Baixar backup completo (JSON)</button>
        <button id="btn-backup-restaurar" type="button">♻️ Restaurar backup (arquivo JSON)</button>
        <button id="btn-backup-auto" type="button">Baixar último backup automático</button>
        <button id="btn-backup-auto-restaurar" type="button">♻️ Restaurar backup automático deste aparelho</button>
        <p>Restaurar mostra antes o que vai entrar e pede confirmação. Tudo entra no orçamento atual, sem apagar nada, sem duplicar o que já existe e sem importar membros ou dono de outro orçamento.</p>
        <button id="btn-update" type="button">Atualizar aplicativo</button>
        <button id="btn-changelog" type="button">O que mudou</button>
        <button id="btn-about" type="button">Sobre o app</button>
        <p id="settings-app-status" role="status"></p>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2 id="cfg-seguranca">🔐 Segurança</h2></div>
      <div class="u-card settings-card" id="biometric-section">
        <p>Biometria (Face ID/digital) é a trava deste aparelho: com ela ativada, o app trava após <strong>1 minuto</strong> sem usar e pede Face ID/digital para continuar, sem deslogar do Google. Qualquer toque ou rolagem reinicia a contagem. Ela não substitui o login com Google.</p>
        <button id="biometric-enable" type="button">🔐 Ativar biometria (Face ID/digital)</button>
        <button id="biometric-disable" type="button" style="display:none">Desativar biometria</button>
        <p id="biometric-status" role="status"></p>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>👤 Conta</h2></div>
      <div class="u-card settings-card"><button id="btn-logout">Sair da conta</button></div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2 id="cfg-guia">📚 Aprender a usar</h2></div>
      <div class="u-card settings-card">
        <button type="button" class="aprender-usar-btn" id="aprender-usar-btn">
          <span aria-hidden="true" style="font-size:24px">🎓</span>
          <span>Guia passo a passo do aplicativo<small>Lançar, foto do comprovante, compartilhar orçamento e tudo mais, explicado simples</small></span>
          <span aria-hidden="true" style="margin-left:auto;font-size:24px;opacity:.65">›</span>
        </button>
        <div style="margin-top:14px;border-top:1px solid rgba(127,127,127,.3);padding-top:12px">
          <strong style="font-size:14px">📷 Foto do WhatsApp no iPhone (grátis, sem Atalho)</strong>
          <p style="margin:6px 0 0;font-size:13.5px;line-height:1.55">Colar foto copiada do WhatsApp: no WhatsApp, abra a foto do comprovante, toque em <strong>Compartilhar</strong> e depois em <strong>Copiar</strong>. Volte ao Servo Finanças, toque no botão <strong>+</strong> e em <strong>“Colar do WhatsApp”</strong>, aceitando o aviso de colar do iPhone se ele aparecer. O app lê o comprovante neste aparelho e mostra a prévia: confira valor, descrição e categoria — nada é salvo antes de você confirmar. Se não colar, use no <strong>+</strong> a opção “Adicionar foto/PDF” e escolha a imagem salva.</p>
        </div>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2 id="cfg-ia">🤖 IA local</h2></div>
      <div class="u-card settings-card">
        <p style="margin:0 0 10px;font-size:14px;line-height:1.5">Falar ou escrever, categoria aprendida, alerta de suspeito, resumo do mês e ajuda. A <strong>interpretação e o aprendizado rodam neste aparelho</strong>, grátis e sem baixar modelo pesado. Já o <strong>ditado por voz</strong> (microfone do navegador ou do teclado) <strong>segue as regras do aparelho/sistema</strong> e pode usar o serviço de ditado dele. Nada salva sem sua confirmação.</p>
        <label style="display:flex;align-items:center;gap:10px;font-size:15px;min-height:44px">
          <input type="checkbox" id="ia-local-ativa" style="width:22px;height:22px">
          <span>IA local ativa neste aparelho</span>
        </label>
        <label style="display:flex;align-items:center;gap:10px;font-size:15px;min-height:44px">
          <input type="checkbox" id="ia-voz-ativa" style="width:22px;height:22px">
          <span>Usar voz (microfone/ditado) em Falar ou escrever</span>
        </label>
        <p id="ia-local-status" style="margin:8px 0 0;font-size:13px;opacity:.75" aria-live="polite"></p>
        <div style="margin-top:14px;border-top:1px solid rgba(127,127,127,.3);padding-top:12px">
          <strong style="font-size:14px">O que a IA guarda neste aparelho</strong>
          <p id="ia-dados-status" style="margin:6px 0 0;font-size:13.5px;line-height:1.55"></p>
          <button type="button" id="ia-apagar-aprendizado" class="u-btn u-btn--outline" style="margin-top:10px;min-height:48px">Apagar aprendizado da IA</button>
          <p style="margin:8px 0 0;font-size:12.5px;opacity:.75">Apaga correções de categoria aprendidas, frases recentes e suspeitos dispensados. Seus lançamentos não são tocados.</p>
        </div>
      </div>
    </div>
    <div class="settings-section grupo-servo-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>🛡️ Grupo Servo</h2></div>
      <div class="u-card settings-card grupo-servo-card">
        <a class="grupo-servo-link" href="https://wa.me/5571992003106" target="_blank" rel="noopener noreferrer" aria-label="Contato de suporte no WhatsApp (71) 99200-3106">
          <span class="grupo-servo-icon grupo-servo-icon--whatsapp" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2Z"/></svg></span>
          <span class="grupo-servo-text"><strong>Contato de suporte</strong><small>(71) 99200-3106</small></span><span class="grupo-servo-arrow" aria-hidden="true">›</span>
        </a>
        <a class="grupo-servo-link" href="https://www.instagram.com/servotechservicos/" target="_blank" rel="noopener noreferrer" aria-label="Instagram da Servotech @servotechservicos">
          <span class="grupo-servo-icon grupo-servo-icon--instagram" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M12 2.2c3.2 0 3.6 0 4.9.1 3.3.1 4.8 1.7 4.9 4.9 0 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3 0-1.6.1-4.9.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9 0-1.3-.1-1.6-.1-4.8s0-3.6.1-4.8C2.4 4 4 2.4 7.2 2.3c1.2-.1 1.6-.1 4.8-.1ZM12 0C8.7 0 8.3 0 7.1.1 2.7.3.3 2.7.1 7.1 0 8.3 0 8.7 0 12s0 3.7.1 4.9c.2 4.4 2.6 6.8 7 7 1.2.1 1.6.1 4.9.1s3.7 0 4.9-.1c4.4-.2 6.8-2.6 7-7 .1-1.2.1-1.6.1-4.9s0-3.7-.1-4.9c-.2-4.4-2.6-6.8-7-7C15.7 0 15.3 0 12 0Zm0 5.9A6.1 6.1 0 1 0 18.1 12 6.1 6.1 0 0 0 12 5.9Zm0 10.1A4 4 0 1 1 16 12a4 4 0 0 1-4 4Zm7.9-10.4a1.4 1.4 0 1 1-1.4-1.4 1.4 1.4 0 0 1 1.4 1.4Z"/></svg></span>
          <span class="grupo-servo-text"><strong>Instagram da Servotech</strong><small>@servotechservicos</small></span><span class="grupo-servo-arrow" aria-hidden="true">›</span>
        </a>
        <a class="grupo-servo-link" href="https://servotechservicos.com.br" target="_blank" rel="noopener noreferrer" aria-label="Site da Servotech servotechservicos.com.br">
          <span class="grupo-servo-icon grupo-servo-icon--site" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm7.9 6h-3.1a15.6 15.6 0 0 0-1.5-3.3A8 8 0 0 1 19.9 8ZM12 4.1c.8 1 1.6 2.3 2.1 3.9H9.9C10.4 6.4 11.2 5.1 12 4.1ZM4.1 8a8 8 0 0 1 4.6-3.3A15.6 15.6 0 0 0 7.2 8H4.1ZM4 13.8a8.2 8.2 0 0 1 0-3.6h2.7a17.4 17.4 0 0 0 0 3.6H4Zm.1 2.2h3.1c.3 1.2.8 2.3 1.5 3.3A8 8 0 0 1 4.1 16ZM12 19.9c-.8-1-1.6-2.3-2.1-3.9h4.2c-.5 1.6-1.3 2.9-2.1 3.9Zm2.5-6.1h-5a15.4 15.4 0 0 1 0-3.6h5a15.4 15.4 0 0 1 0 3.6Zm.8 5.5c.7-1 1.2-2.1 1.5-3.3h3.1a8 8 0 0 1-4.6 3.3Zm1.9-5.5a17.4 17.4 0 0 0 0-3.6H20a8.2 8.2 0 0 1 0 3.6h-2.8Z"/></svg></span>
          <span class="grupo-servo-text"><strong>Site da Servotech</strong><small>servotechservicos.com.br</small></span><span class="grupo-servo-arrow" aria-hidden="true">›</span>
        </a>
        <p class="grupo-servo-footer">Grupo Servo</p>
      </div>
    </div>
  </div></div>
</div>
  `;


  // Tema: Automático (segue o celular) / Claro / Escuro, salvo no aparelho
  try {
    const themeStatus = document.getElementById('theme-status');
    const paintThemeChoice = () => {
      const pref = getThemePreference();
      document.querySelectorAll('[data-theme-choice]').forEach((b) => {
        const active = b.getAttribute('data-theme-choice') === pref;
        b.classList.toggle('theme-choice--active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (themeStatus) {
        const resolved = getResolvedTheme() === 'dark' ? 'escuro' : 'claro';
        themeStatus.textContent = pref === 'auto'
          ? `Automático: agora está ${resolved}, igual ao celular.`
          : `Tema ${resolved} fixo neste aparelho.`;
      }
    };
    document.querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.addEventListener('click', () => { setThemePreference(b.getAttribute('data-theme-choice')); paintThemeChoice(); });
    });
    window.addEventListener('theme:changed', paintThemeChoice);
    paintThemeChoice();
  } catch {}

  document.querySelectorAll('[data-cfg-jump]').forEach((b)=>b.addEventListener('click',()=>document.getElementById(b.dataset.cfgJump)?.scrollIntoView({behavior:'smooth',block:'start'})));
  try { setupSharing(); } catch { /* seção de compartilhamento é complementar */ }
  try { setupSettingsCartoes(el); } catch { /* cadastro de cartões é complementar */ }
  import('../../features/ia-local/iaLocal.js').then((ia) => {
    const iaCheck = document.getElementById('ia-local-ativa');
    const vozCheck = document.getElementById('ia-voz-ativa');
    const iaStatus = document.getElementById('ia-local-status');
    const dadosStatus = document.getElementById('ia-dados-status');
    const pintarIa = () => {
      if (iaCheck) iaCheck.checked = ia.iaAtiva();
      if (vozCheck) { vozCheck.checked = ia.iaVozAtiva(); vozCheck.disabled = !ia.iaAtiva(); }
      if (iaStatus) iaStatus.textContent = ia.iaAtiva()
        ? (ia.iaVozAtiva()
          ? 'Ativa: Falar ou escrever no botão +, resumo e alertas na Análise e categoria aprendida.'
          : 'Ativa sem voz: Falar ou escrever aceita só texto/ditado do teclado desligado aqui; o microfone fica desligado.')
        : 'Desligada neste aparelho: some do botão + e da Análise. O lançamento manual e o resto do app funcionam igual.';
      if (dadosStatus) {
        const dados = ia.resumoDadosIaLocal();
        const aprendidos = dados.aprendizado.slice(0, 5)
          .map((a) => `“${a.descricao}” → ${a.categoriaNome || 'categoria'}`).join('; ');
        dadosStatus.textContent =
          `${dados.aprendizado.length} correção(ões) de categoria aprendida(s)` +
          (aprendidos ? `: ${aprendidos}${dados.aprendizado.length > 5 ? '…' : ''}. ` : '. ') +
          `${dados.frasesRecentes.length} frase(s) recente(s) e ${dados.suspeitosOcultos} suspeito(s) dispensado(s). ` +
          'Tudo só neste aparelho; o histórico que ensina a categoria é o do orçamento aberto (compartilhado, se o orçamento for compartilhado).';
      }
    };
    iaCheck?.addEventListener('change', () => { ia.definirIaAtiva(iaCheck.checked); pintarIa(); });
    vozCheck?.addEventListener('change', () => { ia.definirIaVozAtiva(vozCheck.checked); pintarIa(); });
    document.getElementById('ia-apagar-aprendizado')?.addEventListener('click', () => {
      const apagado = ia.apagarDadosIaLocal();
      pintarIa();
      if (iaStatus) iaStatus.textContent =
        `Aprendizado apagado neste aparelho: ${apagado.aprendizado} correção(ões), ${apagado.frasesRecentes} frase(s) recente(s) e ${apagado.suspeitosOcultos} suspeito(s) dispensado(s). Lançamentos intactos.`;
    });
    pintarIa();
  }).catch(() => {});
  document.getElementById('aprender-usar-btn')?.addEventListener('click', async () => {
    try {
      const { abrirGuia } = await import('../../features/onboarding/guia.js');
      abrirGuia();
    } catch {}
  });
  try {
    const dataAuto = localStorage.getItem('servo-backup-automatico-data');
    const elAuto = document.getElementById('backup-auto-status');
    if (elAuto && dataAuto) {
      elAuto.textContent = `💾 Backup automático: último feito em ${new Date(dataAuto).toLocaleString('pt-BR')} neste aparelho.`;
    }
    document.getElementById('btn-backup-auto')?.addEventListener('click', async () => {
      const mod = await import('../../features/backup/BackupService.js');
      appSay(mod.baixarBackupAutomatico()
        ? 'Backup automático baixado.'
        : 'Ainda não há backup automático. Ele é feito uma vez por dia ao abrir o app.');
    });
    document.getElementById('btn-backup-baixar')?.addEventListener('click', async () => {
      const mod = await import('../../features/backup/BackupService.js');
      await mod.downloadBackup();
    });
    document.getElementById('btn-backup-restaurar')?.addEventListener('click', async () => {
      const mod = await import('../../features/backup/BackupService.js');
      await mod.selectBackupFile();
    });
    document.getElementById('btn-backup-auto-restaurar')?.addEventListener('click', async () => {
      const mod = await import('../../features/backup/BackupService.js');
      await mod.restaurarBackupAutomatico();
    });
  } catch {}
  try { setupBiometricSettings(); } catch { /* seção de segurança é complementar */ }

  const notifEl = document.getElementById('notif-toasts-enabled');
  const load = () => { try { return localStorage.getItem('notif_toasts_enabled') === 'true'; } catch { return false; } };
  const save = v => { try { localStorage.setItem('notif_toasts_enabled', v ? 'true' : 'false'); } catch {} };

  if (notifEl) {
    notifEl.checked = !!load();
    notifEl.addEventListener('change', () => {
      save(!!notifEl.checked);
      try { if (typeof window.Snackbar === 'function') window.Snackbar({ message: notifEl.checked ? 'Notificações do sistema ativadas' : 'Notificações do sistema desativadas', type: 'info' }); } catch {}
      if (typeof window.setSystemNotificationsEnabled === 'function') window.setSystemNotificationsEnabled(!!notifEl.checked);
    });
  }

  // Notificações do sistema: estado claro e pedido de verdade.
  // No iPhone, site aberto no Safari não recebe notificação do sistema:
  // só o app adicionado à Tela de Início (iOS 16.4+) pode pedir permissão.
  const permStatus = document.getElementById('notif-perm-status');
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent || '');
  const isInstalledApp = () => {
    try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch { return false; }
  };
  const notifState = () => {
    if (!('Notification' in window)) return isIOS && !isInstalledApp() ? 'ios-not-installed' : 'unsupported';
    return Notification.permission; // granted | denied | default
  };
  const paintPerm = () => {
    const st = notifState();
    const msgs = {
      granted: '✅ Permissão concedida neste aparelho. Toque em "Testar notificação" para conferir.',
      denied: isIOS
        ? '⛔ Permissão negada neste aparelho. Para liberar: Ajustes do iPhone → Notificações → Servo Finanças → Permitir notificações. Depois volte aqui.'
        : '⛔ Permissão negada neste aparelho. Libere nas configurações do navegador para este site e volte aqui.',
      default: '🔔 Permissão ainda não pedida neste aparelho. Toque em "Ativar notificações neste aparelho" e aceite.',
      'ios-not-installed': '📱 No iPhone, notificação do sistema só funciona com o app na Tela de Início: no Safari, toque em Compartilhar → "Adicionar à Tela de Início", abra o Servo Finanças pelo ícone e ative aqui dentro. Enquanto isso, os avisos dentro do app e o contador no menu funcionam normalmente.',
      unsupported: 'Este navegador não oferece notificações do sistema. Os avisos dentro do app e o contador no menu funcionam normalmente.',
    };
    if (permStatus) permStatus.textContent = msgs[st] || msgs.unsupported;
    const permBtnEl = document.getElementById('notif-perm-btn');
    if (permBtnEl) permBtnEl.textContent = st === 'granted' ? '✅ Notificações ativadas neste aparelho' : '🔔 Ativar notificações neste aparelho';
    return st;
  };
  const sayNotif = (message) => {
    if (permStatus) permStatus.textContent = message;
    try { if (typeof window.Snackbar === 'function') window.Snackbar({ message, type: 'info' }); } catch {}
  };
  // Todo clique responde na tela. No Safari do iPhone não há permissão para
  // pedir: só repintar o texto de status parecia botão morto. Agora abre o
  // modal bonito do app com o passo a passo da Tela de Início.
  const showNotifGuide = async (st, action = 'ativar') => {
    paintPerm();
    const intro = action === 'testar'
      ? 'Para testar, primeiro as notificações precisam estar ativadas neste aparelho.\n\n'
      : '';
    const guides = {
      'ios-not-installed': {
        title: 'Ative pelo app na Tela de Início',
        message: intro + 'No Safari do iPhone, o site não pode pedir permissão de notificação. Faça assim:\n\n1. Toque em Compartilhar no Safari.\n2. Toque em “Adicionar à Tela de Início”.\n3. Abra o Servo Finanças pelo ícone novo.\n4. Volte em Configurações → Notificações e toque em “Ativar notificações neste aparelho”.\n\nEnquanto isso, os avisos dentro do app e o contador no menu funcionam normalmente.',
      },
      denied: {
        title: 'Permissão negada neste aparelho',
        message: intro + (isIOS
          ? 'Libere assim:\n\n1. Abra os Ajustes do iPhone.\n2. Toque em Notificações → Servo Finanças.\n3. Ligue “Permitir notificações”.\n4. Volte aqui e toque em “Testar notificação”.'
          : 'Libere as notificações nas configurações do navegador para este site, volte aqui e toque em “Testar notificação”.'),
      },
      unsupported: {
        title: 'Este navegador não oferece notificações',
        message: intro + 'Abra o Servo Finanças em um navegador com notificações do sistema. Enquanto isso, os avisos dentro do app e o contador no menu funcionam normalmente.',
      },
      default: {
        title: 'Ative primeiro, depois teste',
        message: 'Toque em “Ativar notificações neste aparelho” e aceite a permissão. Depois volte aqui e toque em “Testar notificação”.',
      },
      granted: {
        title: 'Notificações já ativadas',
        message: 'A permissão já está concedida neste aparelho. Toque em “Testar notificação” para conferir.',
      },
    };
    const guide = guides[st] || guides.unsupported;
    await showMessageModal({ title: guide.title, message: guide.message, buttonText: 'Entendi', icon: '🔔' });
  };
  paintPerm();

  const permBtn = document.getElementById('notif-perm-btn');
  if (permBtn) permBtn.addEventListener('click', async () => {
    const st = notifState();
    if (st === 'granted') return showNotifGuide(st, 'ativar');
    if (st === 'ios-not-installed' || st === 'unsupported' || st === 'denied') return showNotifGuide(st, 'ativar');
    try {
      const r = await Notification.requestPermission();
      paintPerm();
      if (r === 'granted') {
        sayNotif('✅ Permissão concedida. Toque em "Testar notificação" para conferir.');
        await showMessageModal({ title: 'Notificações ativadas', message: 'Permissão concedida neste aparelho. Toque em “Testar notificação” para conferir.', buttonText: 'Entendi', icon: '✅' });
      } else if (r === 'denied') {
        await showNotifGuide('denied', 'ativar');
      } else {
        await showNotifGuide('default', 'ativar');
      }
    } catch { await showNotifGuide(notifState(), 'ativar'); }
  });

  const testBtn = document.getElementById('notif-test-btn');
  if (testBtn) testBtn.addEventListener('click', async () => {
    const st = notifState();
    if (st !== 'granted') return showNotifGuide(st, 'testar');
    try {
      const reg = await navigator.serviceWorker?.ready;
      if (reg?.showNotification) {
        await reg.showNotification('Servo Finanças', { body: 'Notificação de teste funcionando neste aparelho.', icon: '/icon-192.png' });
      } else {
        new Notification('Servo Finanças', { body: 'Notificação de teste funcionando neste aparelho.' });
      }
      sayNotif('✅ Notificação de teste enviada. Se não apareceu, confira se o modo Não Perturbe/Foco está desligado.');
      await showMessageModal({ title: 'Notificação de teste enviada', message: 'Se ela não apareceu, confira se o modo Não Perturbe/Foco está desligado.', buttonText: 'Entendi', icon: '✅' });
    } catch {
      await showMessageModal({ title: 'Não consegui testar agora', message: 'Confira a permissão acima e tente de novo. Se continuar, feche e abra o Servo Finanças pelo ícone da Tela de Início.', buttonText: 'Entendi', icon: '⚠️' });
    }
  });

  // Logout button behavior for tests
  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', () => { try { window.handleLogoutClick?.(); } catch {} });

  // Expose a global handler used by tests to trigger logout flow directly
  try {
    // Always define the logout handler so tests can call it directly.
    window.handleLogoutClick = async function handleLogoutClick() {
      try {
        // Use the confirmation modal pattern used in UI; tests often stub showConfirmationModal
        if (typeof window.showConfirmationModal === 'function') {
          // The test stub may invoke onConfirm synchronously; capture that and await the promise
          let onConfirmCalled = false;
          let onConfirmPromise = null;
          const onConfirm = async () => {
            onConfirmCalled = true;
            onConfirmPromise = (async () => {
              try {
                  if (typeof authLogout === 'function') {
                    await authLogout();
                  } else if (authService && typeof authService.logout === 'function') {
                    await authService.logout();
                  } else {
                    const mod = await import('@features/auth/service.js');
                    if (mod && typeof mod.logout === 'function') await mod.logout();
                  }
                try { if (typeof window.toggleLoginPage === 'function') window.toggleLoginPage(); } catch {}
                try { if (typeof window.Snackbar === 'function') window.Snackbar('Sair da conta efetuado'); } catch {}
              } catch { /* ignore */ }
            })();
            return onConfirmPromise;
          };

          try {
            window.showConfirmationModal({
              title: 'Sair da conta?',
              message: 'Você será desconectado do Servo Finanças neste aparelho. Seus dados continuam salvos na sua conta.',
              confirmText: 'Sair da conta',
              variant: 'danger',
              icon: '🚪',
              onConfirm,
            });
          } catch { /* ignore */ }

          if (onConfirmCalled && onConfirmPromise) {
            try { await onConfirmPromise; } catch { /* ignore */ }
          }
        } else {
          // Fallback: try to call logout directly
          try {
            if (authService && typeof authService.logout === 'function') {
              await authService.logout();
            } else {
              const mod = await import('@features/auth/service.js');
              if (mod && typeof mod.logout === 'function') await mod.logout();
            }
            try { if (typeof window.toggleLoginPage === 'function') window.toggleLoginPage(); } catch {}
            try { if (typeof window.Snackbar === 'function') window.Snackbar('Sair da conta efetuado'); } catch {}
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    };
  } catch { }

  const changelogBtn = document.getElementById('btn-changelog');
  // Ensure the global handler exists so tests can assert its type immediately after render
  const appStatus = document.getElementById('settings-app-status');
  const appSay = (m) => { if (appStatus) appStatus.textContent = m; };
  window.openChangelogModal = function () {
    appSay('Novidades: análise financeira avançada mensal, abas padronizadas, menu inferior fixo e compartilhamento por ID e convite.');
  };
  if (changelogBtn) changelogBtn.addEventListener('click', () => window.openChangelogModal());
  document.getElementById('btn-about')?.addEventListener('click', () => appSay('Servo Finanças. Seus dados ficam no seu orçamento compartilhado; a análise é feita no próprio aparelho.'));
  document.getElementById('btn-update')?.addEventListener('click', async () => {
    appSay('Buscando a versão mais nova…');
    try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch {}
    location.reload();
  });
  const openNotifBtn = document.getElementById('btn-open-notifications');
  if (openNotifBtn) openNotifBtn.addEventListener('click', () => { try { location.hash = '#/notifications'; localStorage.setItem('settings_last_section', 'notifications'); } catch {} });


  // Hide logout button when no user is present (tests expect button to be absent in that case)
  try {
    const user = window?.appState?.currentUser || null;
    const logoutBtnEl = document.getElementById('btn-logout');
    if (!user && logoutBtnEl && logoutBtnEl.parentNode) {
      logoutBtnEl.parentNode.removeChild(logoutBtnEl);
    }
  } catch {}
}


export function setupSettingsPage(container) { try { renderSettings(container); } catch { /* ignore */ } }

try {
  if (typeof window !== 'undefined') {
    window.renderSettings = window.renderSettings || renderSettings;
    window.setupSettingsPage = window.setupSettingsPage || setupSettingsPage;
    window.setSystemNotificationsEnabled = window.setSystemNotificationsEnabled || function (v) {
      try {
        localStorage.setItem('notif_toasts_enabled', v ? 'true' : 'false');
        const el = document.getElementById('notif-toasts-enabled');
        if (el) el.checked = !!v;
      } catch {}
    };
    // Ensure handlers tests expect are defined
    try {
      window.openChangelogModal = window.openChangelogModal || function () { const e=document.getElementById('settings-app-status'); if(e) e.textContent='Novidades: análise avançada, abas padronizadas e menu fixo.'; };
    } catch {}
    try {
      window.handleLogoutClick = window.handleLogoutClick || (async function () { /* noop fallback */ });
    } catch {}
  }
} catch { /* ignore */ }

export default { renderSettings, setupSettingsPage };
