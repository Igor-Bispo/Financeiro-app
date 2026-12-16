import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, getAuth } from 'firebase/auth';
import { auth, authReady } from './firebase.js';
import { Snackbar } from './ui/Snackbar.js';

// Erros em que o popup não funciona (comum no iPhone/navegador embutido):
// nesses casos o login continua por redirecionamento, sem mostrar erro cru.
const REDIRECT_FALLBACK_CODES = new Set([
  'auth/internal-error',
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
  'auth/network-request-failed',
]);

export function shouldFallbackToRedirect(code) {
  return REDIRECT_FALLBACK_CODES.has(String(code || ''));
}

export function loginErrorMessagePT(code) {
  switch (String(code || '')) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return 'Login cancelado. Toque em “Entrar com Google” para tentar de novo.';
    case 'auth/network-request-failed':
      return 'Sem conexão para entrar. Confira a internet e tente de novo.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.';
    case 'auth/unauthorized-domain':
      return 'Este endereço ainda não está autorizado para login. Avise o suporte.';
    default:
      return 'Não foi possível entrar agora. Toque em “Tentar de novo”.';
  }
}

// Marcador de que saímos para o Google por redirecionamento. Se voltarmos
// sem usuário, é loop de login: avisar em português em vez de só mostrar
// a tela de login de novo, em silêncio.
const REDIRECT_MARKER = 'servo-login-redirect-pending';
function markRedirectPending() {
  try { sessionStorage.setItem(REDIRECT_MARKER, '1'); } catch {}
}
function clearRedirectPending() {
  try { sessionStorage.removeItem(REDIRECT_MARKER); } catch {}
}
function wasRedirectPending() {
  try { return sessionStorage.getItem(REDIRECT_MARKER) === '1'; } catch { return false; }
}

let loginInFlight = null;

export async function loginWithGoogle() {
  if (loginInFlight) return loginInFlight;
  loginInFlight = (async () => {
    try {
      try { await authReady; } catch {}
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const result = await signInWithPopup(auth, provider);
        clearRedirectPending();
        return result.user;
      } catch (e) {
        if (shouldFallbackToRedirect(e && e.code)) {
          markRedirectPending();
          await signInWithRedirect(auth, provider);
          return null;
        }
        throw e;
      }
    } catch (error) {
      Snackbar({
        message: loginErrorMessagePT(error && error.code),
        type: 'error',
        duration: 8000,
        action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
      });
      throw error;
    } finally {
      loginInFlight = null;
    }
  })();
  return loginInFlight;
}

// Retorno do redirecionamento: UMA única chamada por carregamento.
// Chamar getRedirectResult em vários módulos fazia as chamadas seguintes
// voltarem vazias e o app decidir "não logado" antes da hora (loop).
let redirectResultPromise = null;

export function processRedirectLogin() {
  if (redirectResultPromise) return redirectResultPromise;
  redirectResultPromise = (async () => {
    const pending = wasRedirectPending();
    try {
      try { await authReady; } catch {}
      const result = await getRedirectResult(auth);
      const user = (result && result.user) || auth.currentUser || null;
      if (user) {
        clearRedirectPending();
        return user;
      }
      if (pending) {
        clearRedirectPending();
        Snackbar({
          message: 'O Google confirmou, mas o navegador não concluiu a entrada. Toque em “Tentar de novo”.',
          type: 'error',
          duration: 10000,
          action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
        });
      }
      return null;
    } catch (error) {
      clearRedirectPending();
      Snackbar({
        message: loginErrorMessagePT(error && error.code),
        type: 'error',
        duration: 8000,
        action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
      });
      return null;
    }
  })();
  return redirectResultPromise;
}

// Só para testes: permite simular um novo carregamento da página.
export function resetRedirectLoginCache() {
  redirectResultPromise = null;
}

export function logout() {
  clearRedirectPending();
  const a = getAuth();
  return a.signOut();
}
