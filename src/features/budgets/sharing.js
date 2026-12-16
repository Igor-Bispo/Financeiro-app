// Compartilhamento de orçamento (Fase 0).
// Convite é por e-mail: não buscamos em /users (regra fechada nega ler
// perfil de outra conta). O UID do convidado é associado no aceite.
// Entrada pelo ID adiciona somente a própria conta.
import { db } from '@data/firebase/client.js';
import {
  collection, doc, addDoc, getDoc, getDocs, query, where, updateDoc,
  arrayUnion, arrayRemove, serverTimestamp
} from 'firebase/firestore';
import { mensagemErroAcesso } from '@core/errors/accessError.js';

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

export async function enterBudgetById(budgetId, user) {
  const id = String(budgetId || '').trim();
  if (!id) throw new Error('Cole o ID do orçamento.');
  if (!user?.uid) throw new Error('Entre com sua conta Google para entrar no orçamento.');
  try {
    const ref = doc(db, 'budgets', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Orçamento não encontrado. Confira o ID.');
    const data = snap.data();
    const members = Array.isArray(data.usuariosPermitidos) ? data.usuariosPermitidos : [];
    if (!members.includes(user.uid) && data.userId !== user.uid && data.criadoPor !== user.uid) {
      // Somente a própria conta é adicionada.
      await updateDoc(ref, {
        usuariosPermitidos: arrayUnion(user.uid),
        updatedAt: serverTimestamp()
      });
    }
    return { id: snap.id, ...data };
  } catch (error) {
    if (error?.message && !error.code) throw error;
    throw new Error(mensagemErroAcesso(error, 'entrar no orçamento pelo ID'));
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
