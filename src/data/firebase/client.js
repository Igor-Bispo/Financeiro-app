// data/firebase/client.js
// Inicialização central do Firebase (env ou fallback)

import { initializeApp } from 'firebase/app';
import { initializeAuth, getAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getAnalytics } from 'firebase/analytics';

// authDomain PRECISA ser o mesmo domínio onde o app está aberto.
// App em *.web.app com authDomain em *.firebaseapp.com: o Safari/iPhone
// (ITP/particionamento de armazenamento) bloqueia o iframe/retorno do
// Firebase Auth e o login volta para a tela inicial sem entrar.
// O Firebase Hosting serve /__/auth/handler nos dois domínios do projeto
// e também no domínio personalizado financas.servotechservicos.com.br
// (CNAME para o Hosting; origem e URI de retorno já autorizadas no OAuth
// e domínio autorizado no Firebase Auth em 2026-12-17). Com authDomain
// em outro domínio, o app instalado na Tela de Início (standalone)
// voltava do Google sem usuário (retorno-sem-usuario, print 2026-12-17):
// o retorno precisa ser do MESMO domínio do app instalado.
export function resolveAuthDomain(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (
    host === 'controle-financeiro-b98ec.web.app' ||
    host === 'controle-financeiro-b98ec.firebaseapp.com' ||
    host === 'financas.servotechservicos.com.br'
  ) {
    return host;
  }
  return 'controle-financeiro-b98ec.web.app';
}
const currentHostname = typeof window !== 'undefined' && window.location ? window.location.hostname : '';

// Config via env; se não houver, usar os valores atuais do projeto para compatibilidade
const firebaseConfig = {
  apiKey: import.meta?.env?.VITE_FIREBASE_API_KEY || 'AIzaSyCbBmmxn4Qj4CU6ymfG4MY5VGqCPSo13HY',
  authDomain: import.meta?.env?.VITE_FIREBASE_AUTH_DOMAIN || resolveAuthDomain(currentHostname),
  projectId: import.meta?.env?.VITE_FIREBASE_PROJECT_ID || 'controle-financeiro-b98ec',
  storageBucket: import.meta?.env?.VITE_FIREBASE_STORAGE_BUCKET || 'controle-financeiro-b98ec.firebasestorage.app',
  messagingSenderId: import.meta?.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || '418109336597',
  appId: import.meta?.env?.VITE_FIREBASE_APP_ID || '1:418109336597:web:871b262a76e57455ebb21c',
  measurementId: import.meta?.env?.VITE_FIREBASE_MEASUREMENT_ID || 'G-7RW2F269V6',
};

const app = initializeApp(firebaseConfig);
try {
  console.info('[Firebase] Connected project:', firebaseConfig.projectId);
} catch {}
// Persistência padrão do Firebase (IndexedDB com fallback localStorage)
// e resolvedor popup/redirect já na inicialização.
// Antes era getAuth() + setPersistence() depois, com listeners e login
// correndo contra a troca de persistência no iPhone (loop de login).
let auth;
try {
  auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  auth = getAuth(app);
}
const db = getFirestore(app);
let analytics = null;
try { analytics = getAnalytics(app); } catch { /* analytics pode não estar disponível */ }

const authReady = Promise.resolve();

export { app, auth, db, analytics, authReady };
export default app;
