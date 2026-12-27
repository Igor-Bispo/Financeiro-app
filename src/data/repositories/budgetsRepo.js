// data/repositories/budgetsRepo.js
// Repositório de orçamentos: esconde Firebase atrás de um contrato estável.

import { db } from '../firebase/client.js';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  onSnapshot
} from 'firebase/firestore';

const COLL = 'budgets';

export async function getById(id) {
  if (!id) return null;
  const ref = doc(db, COLL, id);
  const snap = await getDoc(ref);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function list(filters = {}) {
  if (!filters.userId) throw new Error('Entre com sua conta Google para carregar os orçamentos.');
  const collRef = collection(db, COLL);
  const q = query(collRef, where('userId', '==', filters.userId));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function listOwn(userId) {
  return list({ userId });
}

export async function listShared(userId) {
  const collRef = collection(db, COLL);
  const q = query(collRef, where('usuariosPermitidos', 'array-contains', userId));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function create(dto) {
  const collRef = collection(db, COLL);
  const res = await addDoc(collRef, dto);
  return res.id;
}

export async function update(id, dto) {
  const ref = doc(db, COLL, id);
  await updateDoc(ref, dto);
  return true;
}

export async function remove(id) {
  const ref = doc(db, COLL, id);
  await deleteDoc(ref);
  return true;
}

// Excluir o orçamento inteiro: lançamentos, categorias e recorrentes
// dele, os convites que o dono enviou para ele e, por último, o
// próprio orçamento. Se algo falhar no meio, o orçamento continua
// existindo (nada de orçamento sumido com dado órfão acessível).
// Notificações antigas ficam: só o destinatário pode apagar a dele,
// e elas não dão acesso a nada depois que o orçamento some.
export async function removeWithData(id, ownerUid) {
  const consultas = [
    query(collection(db, 'transactions'), where('budgetId', '==', id)),
    query(collection(db, 'categories'), where('budgetId', '==', id)),
    query(collection(db, 'recorrentes'), where('budgetId', '==', id)),
  ];
  if (ownerUid) {
    consultas.push(query(
      collection(db, 'budgetInvitations'),
      where('invitedByUserId', '==', ownerUid),
      where('budgetId', '==', id),
    ));
  }
  const refs = [];
  for (const q of consultas) {
    const snap = await getDocs(q);
    snap.docs.forEach((d) => refs.push(d.ref));
  }
  // Lotes de até 400 (limite do Firestore é 500 por lote).
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, COLL, id));
  return { apagados: refs.length };
}

// Resetar o orçamento do zero: apaga lançamentos, categorias e
// recorrentes dele, mas mantém o orçamento (nome/ID, dono, membros e
// convites). Marca ultimoResetEm no documento; só o dono muda esse
// campo na regra, então membro comum não dispara reset pela API.
export async function resetData(id, ownerUid) {
  const consultas = [
    query(collection(db, 'transactions'), where('budgetId', '==', id)),
    query(collection(db, 'categories'), where('budgetId', '==', id)),
    query(collection(db, 'recorrentes'), where('budgetId', '==', id)),
  ];
  const refs = [];
  for (const q of consultas) {
    const snap = await getDocs(q);
    snap.docs.forEach((d) => refs.push(d.ref));
  }
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  await updateDoc(doc(db, COLL, id), {
    ultimoResetEm: new Date(),
    resetPor: ownerUid,
    metasSync: [],
    cartoesSync: [],
    updatedAt: new Date(),
  });
  return { apagados: refs.length };
}

// Listener em tempo real para mudanças
export function listenToChanges(userId, callback, onError) {
  const colRef = collection(db, COLL);
  // Sem orderBy; ordenar no cliente para evitar índices
  const q = query(colRef, where('userId', '==', userId));

  return onSnapshot(q, (snapshot) => {
    const toDate = (v) => v?.toDate ? v.toDate() : (v?.seconds ? new Date(v.seconds * 1000) : (v ? new Date(v) : new Date(0)));
    const budgets = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));
    callback(budgets);
  }, onError);
}

// Adiciona um usuário ao orçamento (array usuariosPermitidos)
export async function addUser(id, userId) {
  if (!id || !userId) return false;
  const ref = doc(db, COLL, id);
  // Evitar importar arrayUnion aqui; fazer leitura-escrita simples por compatibilidade
  const snap = await getDoc(ref);
  if (!snap.exists()) return false;
  const data = snap.data() || {};
  const atual = Array.isArray(data.usuariosPermitidos) ? data.usuariosPermitidos.slice() : [];
  if (!atual.includes(userId)) atual.push(userId);
  await updateDoc(ref, { usuariosPermitidos: atual });
  return true;
}
