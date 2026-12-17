// Membros de um orçamento: quem tem acesso e quem pode remover quem.
//
// O orçamento guarda só UIDs (usuariosPermitidos + dono em
// userId/criadoPor + lista legada membros). Com a regra fechada,
// /users de outra conta não pode ser lido, então nome/e-mail vêm de
// fontes que a própria conta já pode ver: o convite aceito (e-mail de
// quem entrou, nome/e-mail de quem convidou), as notificações
// recebidas (nome de quem fez a modificação) e o login atual.
// Sem nome nem e-mail, a pessoa aparece como "Membro" com o início do
// ID da conta, para o dono saber exatamente quem está removendo.

const clean = (v) => String(v || '').trim();
const asUidList = (v) => (Array.isArray(v) ? v.map(clean).filter(Boolean) : []);

export function budgetOwnerUids(budget) {
  return [...new Set([clean(budget?.userId), clean(budget?.criadoPor)].filter(Boolean))];
}

export function isBudgetOwner(budget, uid) {
  return !!clean(uid) && budgetOwnerUids(budget).includes(clean(uid));
}

// União de quem tem acesso: dono(s), usuariosPermitidos e a lista
// legada membros (notificações ainda a usam; remover limpa as duas).
export function budgetMemberUids(budget) {
  return [...new Set([
    ...budgetOwnerUids(budget),
    ...asUidList(budget?.usuariosPermitidos),
    ...asUidList(budget?.membros),
  ])];
}

function identityMap(identities) {
  const map = new Map();
  const add = (uid, name, email) => {
    const id = clean(uid);
    if (!id) return;
    const prev = map.get(id) || { uid: id, name: '', email: '' };
    if (!prev.name && clean(name)) prev.name = clean(name);
    if (!prev.email && clean(email)) prev.email = clean(email);
    map.set(id, prev);
  };
  (Array.isArray(identities) ? identities : []).forEach((i) => add(i?.uid, i?.name, i?.email));
  return { map, add };
}

// Identidades a partir dos convites deste orçamento: quem aceitou
// (e-mail) e quem convidou (nome/e-mail, cobre o dono para quem entrou).
export function identitiesFromInvitations(invitations, budgetId) {
  const { map, add } = identityMap([]);
  (Array.isArray(invitations) ? invitations : [])
    .filter((inv) => inv && (!budgetId || inv.budgetId === budgetId))
    .forEach((inv) => {
      add(inv.invitedByUserId, inv.invitedByUserName, inv.invitedByUserEmail);
      if (String(inv.status || '').toLowerCase() === 'accepted') {
        add(inv.invitedUserId, inv.invitedUserName,
          inv.invitedUserEmail || inv.invitedUserEmailLower);
      }
    });
  return [...map.values()];
}

// Identidades a partir das notificações recebidas neste orçamento:
// senderName é o nome do login Google de quem fez a modificação.
export function identitiesFromNotifications(notifications, budgetId) {
  const { map, add } = identityMap([]);
  (Array.isArray(notifications) ? notifications : [])
    .filter((n) => n && (!budgetId || n.budgetId === budgetId))
    .forEach((n) => {
      const sender = clean(n.senderName);
      if (!sender || sender === 'Alguém' || sender === 'Usuário') return;
      if (sender.includes('@')) add(n.senderUid, '', sender);
      else add(n.senderUid, sender, n.senderEmail);
    });
  return [...map.values()];
}

export function mergeMemberIdentities(...groups) {
  const { map, add } = identityMap([]);
  groups.flat().forEach((i) => add(i?.uid, i?.name, i?.email));
  return [...map.values()];
}

// Lista pronta para a tela. canRemove segue a regra fechada: só o dono
// mexe em membros, nunca remove o dono nem a si mesmo.
export function buildBudgetMembers(budget, currentUser, identities = []) {
  const owners = budgetOwnerUids(budget);
  const currentUid = clean(currentUser?.uid);
  const currentIsOwner = !!currentUid && owners.includes(currentUid);
  const allowed = new Set(asUidList(budget?.usuariosPermitidos));
  const { map } = identityMap(identities);
  if (currentUid) {
    map.set(currentUid, {
      uid: currentUid,
      name: clean(currentUser?.displayName) || map.get(currentUid)?.name || '',
      email: clean(currentUser?.email) || map.get(currentUid)?.email || '',
    });
  }
  const members = budgetMemberUids(budget).map((uid) => {
    const identity = map.get(uid) || { name: '', email: '' };
    const isOwner = owners.includes(uid);
    const isCurrentUser = !!currentUid && uid === currentUid;
    const name = clean(identity.name);
    const email = clean(identity.email);
    return {
      uid,
      name,
      email,
      isOwner,
      isCurrentUser,
      legacyOnly: !isOwner && !allowed.has(uid),
      canRemove: currentIsOwner && !isOwner && !isCurrentUser,
      label: name || email || (isCurrentUser ? 'Você' : 'Membro'),
      detail: name && email ? email : (!name && !email ? `Conta ${uid.slice(0, 8)}…` : ''),
    };
  });
  // Dono primeiro, depois você, depois os demais por nome/e-mail.
  return members.sort((a, b) =>
    Number(b.isOwner) - Number(a.isOwner)
    || Number(b.isCurrentUser) - Number(a.isCurrentUser)
    || a.label.localeCompare(b.label, 'pt-BR'));
}

// Trava de segurança antes de escrever: mesma regra da tela e do
// Firestore fechado. Lança erro em português, sem tocar em nada.
export function assertCanRemoveMember(budget, memberUid, currentUser) {
  const target = clean(memberUid);
  const currentUid = clean(currentUser?.uid);
  if (!budget?.id) throw new Error('Selecione um orçamento primeiro.');
  if (!currentUid) throw new Error('Entre com sua conta Google para remover pessoas.');
  if (!target) throw new Error('Selecione a pessoa para remover.');
  if (target === currentUid) {
    throw new Error('Você não pode remover a si mesmo. Para sair, use “Sair do orçamento”.');
  }
  if (!isBudgetOwner(budget, currentUid)) {
    throw new Error('Só o dono do orçamento pode remover pessoas.');
  }
  if (isBudgetOwner(budget, target)) {
    throw new Error('O dono do orçamento não pode ser removido.');
  }
  if (!budgetMemberUids(budget).includes(target)) {
    throw new Error('Essa pessoa já não está neste orçamento.');
  }
  return true;
}
