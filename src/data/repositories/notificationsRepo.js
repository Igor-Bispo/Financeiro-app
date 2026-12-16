import { db } from '@data/firebase/client.js';
import { addDoc, collection, doc, getDocs, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore';

const COL = 'notifications';

function mapDoc(d) {
  return { id: d.id, ...d.data() };
}

function sortByCreatedAtDesc(items) {
  const toDate = (v) => v?.toDate ? v.toDate() : (v?.seconds ? new Date(v.seconds * 1000) : (v ? new Date(v) : new Date(0)));
  return items.sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));
}

// Destinatário por UID e também por e-mail: convite de orçamento é
// endereçado ao e-mail antes de o UID do convidado ser conhecido.
function recipientQueries(recipientUid, recipientEmail) {
  const queries = [];
  if (recipientUid) queries.push(query(collection(db, COL), where('recipientUid', '==', recipientUid)));
  const emailLower = String(recipientEmail || '').trim().toLowerCase();
  if (emailLower) queries.push(query(collection(db, COL), where('recipientEmailLower', '==', emailLower)));
  return queries;
}

export async function listByRecipient(recipientUid, max = 50, recipientEmail = '') {
  const queries = recipientQueries(recipientUid, recipientEmail);
  if (!queries.length) { return []; }
  const byId = new Map();
  for (const q of queries) {
    const snap = await getDocs(q);
    snap.docs.forEach((d) => byId.set(d.id, mapDoc(d)));
  }
  return sortByCreatedAtDesc([...byId.values()]).slice(0, max);
}

export function listenByRecipient(recipientUid, onData, max = 50, recipientEmail = '') {
  const queries = recipientQueries(recipientUid, recipientEmail);
  if (!queries.length || typeof onData !== 'function') { return () => {}; }
  const buckets = queries.map(() => new Map());
  const emit = () => {
    const byId = new Map();
    buckets.forEach((bucket) => bucket.forEach((item, id) => byId.set(id, item)));
    onData(sortByCreatedAtDesc([...byId.values()]).slice(0, max));
  };
  const unsubs = queries.map((q, i) => onSnapshot(q, (snap) => {
    buckets[i] = new Map();
    snap.forEach((d) => buckets[i].set(d.id, mapDoc(d)));
    emit();
  }, () => emit()));
  return () => unsubs.forEach((unsub) => { try { unsub(); } catch {} });
}

// Cria uma notificação (documento único) e retorna o ID
export async function create(notification) {
  const ref = await addDoc(collection(db, COL), notification);
  return ref.id;
}

// Marca uma notificação como lida
export async function markAsRead(notificationId) {
  if (!notificationId) { return; }
  await updateDoc(doc(db, COL, notificationId), { read: true });
}

// Marca várias notificações como lidas
export async function markManyAsRead(notificationIds = []) {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) { return; }
  const batch = writeBatch(db);
  notificationIds.forEach((id) => {
    batch.update(doc(db, COL, id), { read: true });
  });
  await batch.commit();
}

// Apaga várias notificações pelos IDs
export async function deleteMany(notificationIds = []) {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) { return; }
  const batch = writeBatch(db);
  notificationIds.forEach((id) => {
    batch.delete(doc(db, COL, id));
  });
  await batch.commit();
}

// Apaga uma notificação
export async function deleteOne(notificationId) {
  if (!notificationId) { return; }
  // Reutiliza a operação em lote para consistência
  await deleteMany([notificationId]);
}

// Marca uma notificação como fixada/desfixada
export async function pin(notificationId, pinned = true) {
  if (!notificationId) { return; }
  await updateDoc(doc(db, COL, notificationId), { pinned: !!pinned });
}

// Marca várias como fixadas/desfixadas
export async function pinMany(notificationIds = [], pinned = true) {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) { return; }
  const batch = writeBatch(db);
  notificationIds.forEach((id) => {
    batch.update(doc(db, COL, id), { pinned: !!pinned });
  });
  await batch.commit();
}

// Arquiva/Desarquiva uma notificação
export async function archive(notificationId, archived = true) {
  if (!notificationId) { return; }
  const payload = archived ? { archivedAt: new Date().toISOString() } : { archivedAt: null };
  await updateDoc(doc(db, COL, notificationId), payload);
}

// Arquiva em lote notificações lidas
export async function archiveMany(notificationIds = []) {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) { return; }
  const batch = writeBatch(db);
  const ts = new Date().toISOString();
  notificationIds.forEach((id) => {
    batch.update(doc(db, COL, id), { archivedAt: ts });
  });
  await batch.commit();
}
