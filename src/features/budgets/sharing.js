// Compartilhamento de orçamento.
// Convite é por e-mail: não buscamos em /users (regra fechada nega ler
// perfil de outra conta). O UID do convidado é associado no aceite.
// O ID sozinho não entra: gera pedido de acesso e o dono aprova.
import { db } from '@data/firebase/client.js';
import {
  collection, doc, addDoc, getDoc, getDocs, query, where, updateDoc,
  arrayUnion, arrayRemove, serverTimestamp, limit, setDoc
} from 'firebase/firestore';
import { mensagemErroAcesso } from '@core/errors/accessError.js';
import {
  assertCanRemoveMember, buildBudgetMembers, identitiesFromInvitations,
  identitiesFromNotifications, mergeMemberIdentities,
} from './members.js';

const closed = (s) => ['accepted', 'declined', 'cancelled', 'canceled', 'revoked']
  .includes(String(s || '').toLowerCase());

export async function inviteToBudget({ budget, user, email }) {
  const emailTrim = String(email || '').trim();
  const emailLower = emailTrim.toLowerCase();
  if (!budget?.id) throw new Error('Selecione um orçamento para compartilhar.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para convidar.');
  if (!emailLower.includes('@')) throw new Error('Digite um e-mail válido.');
  if (emailLower === String(user.email || '').toLowerCase()) {
    throw new Error('Você já tem acesso a este orçamento.');
  }
  try {
    // Duplicado: lista pendente do orçamento + convites enviados por mim.
    // Consulta só por e-mail ou só por budgetId seria negada na regra fechada.
    let exists = Array.isArray(budget.convitesEmailsLower)
      && budget.convitesEmailsLower.includes(emailLower);
    if (!exists) {
      const snap = await getDocs(query(
        collection(db, 'budgetInvitations'),
        where('invitedByUserId', '==', user.uid),
        where('budgetId', '==', budget.id)
      ));
      exists = snap.docs.some((d) => {
        const data = d.data();
        const invited = String(data.invitedUserEmailLower || data.invitedUserEmail || '').toLowerCase();
        return invited === emailLower && !closed(data.status);
      });
    }
    if (exists) throw new Error('Convite já enviado para este e-mail.');

    const ref = await addDoc(collection(db, 'budgetInvitations'), {
      budgetId: budget.id,
      budgetName: budget.nome || 'Orçamento sem nome',
      invitedUserId: null,
      invitedUserEmail: emailTrim,
      invitedUserEmailLower: emailLower,
      invitedByUserId: user.uid,
      invitedByUserEmail: user.email || '',
      invitedByUserName: user.displayName || '',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // A regra de aceite se autoriza por estas listas no orçamento.
    // convidadosPendentes guarda o e-mail enquanto o UID é desconhecido;
    // no aceite ele é removido junto com convitesEmailsLower.
    await updateDoc(doc(db, 'budgets', budget.id), {
      convidadosPendentes: arrayUnion(emailLower),
      convitesEmailsLower: arrayUnion(emailLower),
      updatedAt: serverTimestamp()
    });
    // Notificação dentro do app para quem foi convidado. O UID ainda é
    // desconhecido: endereça pelo e-mail; feed/contador ouvem UID + e-mail.
    try {
      await addDoc(collection(db, 'notifications'), {
        type: 'budget_invitation',
        invitationId: ref.id,
        budgetId: budget.id,
        budgetName: budget.nome || 'Orçamento sem nome',
        senderUid: user.uid,
        senderName: user.displayName || user.email || 'Alguém',
        recipientUid: null,
        recipientEmail: emailTrim,
        recipientEmailLower: emailLower,
        message: `${user.displayName || user.email || 'Alguém'} convidou você para o orçamento "${budget.nome || 'Orçamento sem nome'}". Toque para aceitar.`,
        actionRoute: '#/settings',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch { /* convite vale mesmo se a notificação falhar; banner cobre */ }
    return ref.id;
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'enviar o convite'));
  }
}

export async function listReceivedInvitations(user) {
  if (!user?.uid) return [];
  const queries = [query(collection(db, 'budgetInvitations'),
    where('invitedUserId', '==', user.uid))];
  const emailLower = String(user.email || '').toLowerCase();
  if (emailLower) {
    queries.push(query(collection(db, 'budgetInvitations'),
      where('invitedUserEmailLower', '==', emailLower)));
  }
  const byId = new Map();
  for (const q of queries) {
    const snap = await getDocs(q);
    snap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
  }
  return [...byId.values()].filter((i) => !closed(i.status));
}

async function getInvitationForUser(invitationId, user) {
  const ref = doc(db, 'budgetInvitations', invitationId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Convite não encontrado.');
  const data = snap.data();
  const mine = data.invitedUserId === user.uid
    || String(data.invitedUserEmailLower || data.invitedUserEmail || '').toLowerCase()
      === String(user.email || '').toLowerCase();
  if (!mine) throw new Error('Este convite não é para você.');
  return { ref, data };
}

export async function acceptInvitation(invitationId, user) {
  try {
    const { ref, data } = await getInvitationForUser(invitationId, user);
    const emailLower = String(user.email || '').toLowerCase();
    // Adiciona somente a si mesmo e sai das listas de pendentes.
    await updateDoc(doc(db, 'budgets', data.budgetId), {
      usuariosPermitidos: arrayUnion(user.uid),
      convidadosPendentes: arrayRemove(user.uid),
      convitesEmailsLower: arrayRemove(emailLower),
      updatedAt: serverTimestamp()
    });
    // convidadosPendentes pode conter o e-mail (convite sem UID conhecido).
    try {
      await updateDoc(doc(db, 'budgets', data.budgetId), {
        convidadosPendentes: arrayRemove(emailLower),
        updatedAt: serverTimestamp()
      });
    } catch { /* já é membro; limpeza complementar */ }
    await updateDoc(ref, {
      invitedUserId: user.uid,
      status: 'accepted',
      acceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return data.budgetId;
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'aceitar o convite'));
  }
}

export async function declineInvitation(invitationId, user) {
  try {
    const { ref, data } = await getInvitationForUser(invitationId, user);
    const emailLower = String(user.email || '').toLowerCase();
    try {
      const budgetRef = doc(db, 'budgets', data.budgetId);
      const budgetSnap = await getDoc(budgetRef);
      if (budgetSnap.exists()) {
        const b = budgetSnap.data();
        const clean = (arr) => (Array.isArray(arr) ? arr : [])
          .filter((v) => v !== user.uid && v !== emailLower);
        await updateDoc(budgetRef, {
          convidadosPendentes: clean(b.convidadosPendentes),
          convitesEmailsLower: clean(b.convitesEmailsLower),
          updatedAt: serverTimestamp()
        });
      }
    } catch { /* segue para marcar o convite como recusado */ }
    await updateDoc(ref, {
      invitedUserId: user.uid,
      status: 'declined',
      declinedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'recusar o convite'));
  }
}

export async function requestBudgetAccessById(budgetId, user) {
  const id = String(budgetId || '').trim();
  if (!id) throw new Error('Cole o ID do orçamento.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para pedir acesso.');
  try {
    // Quem já é membro/dono entra direto, sem pedido.
    try {
      const snap = await getDoc(doc(db, 'budgets', id));
      if (snap.exists()) {
        const data = snap.data();
        const members = Array.isArray(data.usuariosPermitidos) ? data.usuariosPermitidos : [];
        if (members.includes(user.uid) || data.userId === user.uid || data.criadoPor === user.uid) {
          return { status: 'member', budget: { id: snap.id, ...data } };
        }
      }
    } catch { /* sem acesso ao documento: segue para o pedido */ }
    const requestId = `${id}_${user.uid}`;
    const ref = doc(db, 'budgetAccessRequests', requestId);
    const existing = await getDoc(ref).catch(() => null);
    if (existing?.exists() && existing.data()?.status === 'pending') {
      return { status: 'pending', requestId, budgetId: id, already: true };
    }
    if (existing?.exists()) {
      await updateDoc(ref, {
        status: 'pending',
        requesterName: user.displayName || '',
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        budgetId: id,
        requesterUid: user.uid,
        requesterEmail: user.email || '',
        requesterEmailLower: String(user.email || '').toLowerCase(),
        requesterName: user.displayName || '',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return { status: 'pending', requestId, budgetId: id, already: false };
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'pedir acesso ao orçamento pelo ID'));
  }
}

// Compatibilidade: o nome antigo agora pede acesso, não entra sozinho.
export const enterBudgetById = requestBudgetAccessById;

export async function listPendingAccessRequests(budgets, user) {
  const owned = (Array.isArray(budgets) ? budgets : [])
    .filter((b) => b?.id && (b.userId === user?.uid || b.criadoPor === user?.uid));
  const out = [];
  for (const budget of owned) {
    const snap = await getDocs(query(
      collection(db, 'budgetAccessRequests'),
      where('budgetId', '==', budget.id),
      where('status', '==', 'pending')
    )).catch(() => null);
    snap?.docs.forEach((d) => out.push({
      id: d.id, ...d.data(), budgetName: budget.nome || 'Orçamento sem nome'
    }));
  }
  return out;
}

export async function approveAccessRequest(request, budget, user) {
  if (!request?.id || !request?.requesterUid || !budget?.id) {
    throw new Error('Pedido de acesso inválido.');
  }
  if (budget.userId !== user?.uid && budget.criadoPor !== user?.uid) {
    throw new Error('Só o dono pode aprovar pedidos de acesso.');
  }
  try {
    await updateDoc(doc(db, 'budgets', budget.id), {
      usuariosPermitidos: arrayUnion(request.requesterUid),
      updatedAt: serverTimestamp()
    });
    await updateDoc(doc(db, 'budgetAccessRequests', request.id), {
      status: 'approved', decidedByUid: user.uid,
      decidedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    try {
      await addDoc(collection(db, 'notifications'), {
        type: 'budget_access_approved',
        budgetId: budget.id,
        budgetName: budget.nome || 'Orçamento sem nome',
        senderUid: user.uid,
        senderName: user.displayName || user.email || 'Dono do orçamento',
        recipientUid: request.requesterUid,
        recipientEmail: request.requesterEmail || '',
        recipientEmailLower: request.requesterEmailLower || '',
        message: `Seu pedido foi aprovado. Você já tem acesso ao orçamento "${budget.nome || 'Orçamento sem nome'}".`,
        actionRoute: '#/settings',
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch { /* acesso vale mesmo se a notificação falhar */ }
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'aprovar o pedido de acesso'));
  }
}

export async function denyAccessRequest(request, budget, user) {
  if (!request?.id || !budget?.id) throw new Error('Pedido de acesso inválido.');
  if (budget.userId !== user?.uid && budget.criadoPor !== user?.uid) {
    throw new Error('Só o dono pode recusar pedidos de acesso.');
  }
  try {
    await updateDoc(doc(db, 'budgetAccessRequests', request.id), {
      status: 'denied', decidedByUid: user.uid,
      decidedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'recusar o pedido de acesso'));
  }
}

export async function leaveBudget(budget, user) {
  if (!budget?.id || !user?.uid) throw new Error('Selecione um orçamento para sair.');
  if (budget.userId === user.uid || budget.criadoPor === user.uid) {
    throw new Error('O dono não sai do próprio orçamento; exclua ou transfira antes.');
  }
  try {
    await updateDoc(doc(db, 'budgets', budget.id), {
      usuariosPermitidos: arrayRemove(user.uid),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    throw new Error(mensagemErroAcesso(error, 'sair do orçamento'));
  }
}

// Com quem cada orçamento está compartilhado, com nome/e-mail quando
// dá para saber sem ler perfil alheio (regra fechada): convites que eu
// enviei ou recebi e notificações que eu recebi. Consultas exatas que
// a regra fechada permite; falha de uma fonte não esconde a lista.
export async function loadBudgetMembers(budgets, user) {
  const list = Array.isArray(budgets) ? budgets.filter((b) => b?.id) : [];
  const byBudget = new Map(list.map((b) => [b.id, buildBudgetMembers(b, user)]));
  if (!list.length || !user?.uid) return byBudget;
  const emailLower = String(user.email || '').trim().toLowerCase();
  const queries = [
    query(collection(db, 'budgetInvitations'), where('invitedByUserId', '==', user.uid)),
    query(collection(db, 'budgetInvitations'), where('invitedUserId', '==', user.uid)),
  ];
  if (emailLower) {
    queries.push(query(collection(db, 'budgetInvitations'),
      where('invitedUserEmailLower', '==', emailLower)));
  }
  const [invitationSnaps, notificationSnap] = await Promise.all([
    Promise.all(queries.map((q) => getDocs(q).catch(() => null))),
    getDocs(query(collection(db, 'notifications'),
      where('recipientUid', '==', user.uid), limit(200))).catch(() => null),
  ]);
  const invitations = [];
  const seen = new Set();
  invitationSnaps.forEach((snap) => snap?.docs.forEach((d) => {
    if (!seen.has(d.id)) { seen.add(d.id); invitations.push({ id: d.id, ...d.data() }); }
  }));
  const notifications = notificationSnap
    ? notificationSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
  list.forEach((budget) => {
    const identities = mergeMemberIdentities(
      identitiesFromInvitations(invitations, budget.id),
      identitiesFromNotifications(notifications, budget.id),
    );
    byBudget.set(budget.id, buildBudgetMembers(budget, user, identities));
  });
  return byBudget;
}

// Remover uma pessoa do orçamento: só o dono, nunca o dono nem a si
// mesmo (trava aqui, na tela e na regra fechada). Confere o orçamento
// fresco antes de escrever e limpa também a lista legada e um convite
// pendente para o mesmo e-mail, para a pessoa não voltar pelo convite.
// Quem guardar o ID antigo só volta com novo pedido aprovado pelo dono.
export async function removeBudgetMember(budget, member, user) {
  const memberUid = String(member?.uid || member || '').trim();
  assertCanRemoveMember(budget, memberUid, user);
  try {
    const ref = doc(db, 'budgets', budget.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Orçamento não encontrado.');
    const fresh = { id: snap.id, ...snap.data() };
    assertCanRemoveMember(fresh, memberUid, user);
    const emailLower = String(member?.email || '').trim().toLowerCase();
    const payload = { updatedAt: serverTimestamp() };
    if (Array.isArray(fresh.usuariosPermitidos)) {
      payload.usuariosPermitidos = arrayRemove(memberUid);
    }
    if (Array.isArray(fresh.membros)) payload.membros = arrayRemove(memberUid);
    if (Array.isArray(fresh.convidadosPendentes)) {
      payload.convidadosPendentes = emailLower
        ? arrayRemove(memberUid, emailLower) : arrayRemove(memberUid);
    }
    if (emailLower && Array.isArray(fresh.convitesEmailsLower)) {
      payload.convitesEmailsLower = arrayRemove(emailLower);
    }
    await updateDoc(ref, payload);
    return fresh;
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'remover a pessoa do orçamento'));
  }
}

// Convite antigo (enviado antes da notificação existir): ao ver o convite
// pendente, garante a notificação no feed/contador, sem duplicar.
export async function ensureInvitationNotification(inv, user) {
  if (!inv?.id || !user?.uid) return;
  const emailLower = String(user.email || '').toLowerCase();
  try {
    const snap = await getDocs(query(collection(db, 'notifications'),
      where('invitationId', '==', inv.id),
      where('recipientEmailLower', '==', emailLower)));
    if (!snap.empty) return;
    await addDoc(collection(db, 'notifications'), {
      type: 'budget_invitation',
      invitationId: inv.id,
      budgetId: inv.budgetId,
      budgetName: inv.budgetName || 'Orçamento',
      senderUid: inv.invitedByUserId || '',
      senderName: inv.invitedByUserName || inv.invitedByUserEmail || 'Alguém',
      recipientUid: user.uid,
      recipientEmail: user.email || '',
      recipientEmailLower: emailLower,
      message: `${inv.invitedByUserName || inv.invitedByUserEmail || 'Alguém'} convidou você para o orçamento "${inv.budgetName || 'Orçamento'}". Toque para aceitar.`,
      actionRoute: '#/settings',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch { /* banner e Configurações continuam mostrando o convite */ }
}

// Ao aceitar/recusar, a notificação do convite sai do contador.
export async function markInvitationNotificationRead(invitationId, user) {
  if (!invitationId || !user?.uid) return;
  try {
    const emailLower = String(user.email || '').toLowerCase();
    const snap = await getDocs(query(collection(db, 'notifications'),
      where('invitationId', '==', invitationId),
      where('recipientEmailLower', '==', emailLower)));
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, {
      read: true, recipientUid: user.uid, updatedAt: serverTimestamp()
    })));
  } catch { /* não bloqueia aceitar/recusar */ }
}
