// features/auth/service.js
// Fluxos de autenticação (orquestra repositórios e emite eventos/stores)
import { auth, authReady } from '@data/firebase/client.js';
import {
  onAuthStateChanged,
  signOut
} from 'firebase/auth';
import { eventBus } from '@core/events/eventBus.js';
import { createStore } from '@core/store/createStore.js';

// Store local para autenticação
export const authStore = createStore({
  user: null,
  loading: true,
  error: null
});

// Aguardar autenticação inicial
export function waitForAuth() {
  return new Promise((resolve) => {
    const start = () => onAuthStateChanged(auth, (user) => {
      authStore.setState({ user, loading: false });
      eventBus.emit('auth:changed', user);

      // Garantir que o perfil do usuário esteja salvo/atualizado
      if (user) {
        ensureUserProfile(user).catch(() => {});
      }

      if (user) {
        resolve(user);
      } else {
        resolve(null);
      }

      // Parar de escutar após primeira autenticação
      unsubscribe();
    });
    let unsubscribe;
    (async () => {
      try { await authReady; } catch {}
      // Concluir retorno do redirecionamento antes de decidir deslogado.
      try {
        const { processRedirectLogin } = await import('../../js/auth.js');
        await processRedirectLogin();
      } catch {}
      unsubscribe = start();
    })();
  });
}


// Login com Google: delega para o fluxo único de src/js/auth.js
// (popup direto no clique, plano B por redirecionamento, diagnóstico PT).
export async function loginWithGoogle() {
  try {
    authStore.setState({ loading: true, error: null });
    const { loginWithGoogle: login } = await import('../../js/auth.js');
    const user = await login();
    if (user) {
      await ensureUserProfile(user).catch(() => {});
      authStore.setState({ user, loading: false });
      eventBus.emit('auth:login', user);
    } else {
      authStore.setState({ loading: false });
    }
    return user;
  } catch (error) {
    authStore.setState({ error: error.message, loading: false });
    eventBus.emit('auth:error', error);
    throw error;
  }
}

// Logout
export async function logout() {
  try {
    await signOut(auth);
    authStore.setState({ user: null });
    eventBus.emit('auth:logout');
  } catch (error) {
    authStore.setState({ error: error.message });
    eventBus.emit('auth:error', error);
    throw error;
  }
}

// Obter usuário atual
export function getCurrentUser() {
  return authStore.getState().user;
}

// Verificar se está autenticado
export function isAuthenticated() {
  return !!authStore.getState().user;
}

// Garante que o documento do usuário exista/esteja atualizado em /users/{uid}
export async function ensureUserProfile(user) {
  try {
    if (!user || !user.uid) return;
    const { doc, getDoc, setDoc, updateDoc, serverTimestamp } = await import('firebase/firestore');
    const { db } = await import('@data/firebase/client.js');

    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const base = {
      uid: user.uid,
      email: user.email || null,
      emailLower: user.email ? String(user.email).toLowerCase() : null,
      displayName: user.displayName || null,
      photoURL: user.photoURL || null,
      providers: Array.isArray(user.providerData) ? user.providerData.map(p => p?.providerId).filter(Boolean) : [],
      lastLoginAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() }, { merge: true });
    } else {
      await updateDoc(ref, base);
    }
  } catch (err) {

    console.warn('ensureUserProfile: falha ao salvar perfil do usuário:', err?.message || err);
  }
}
