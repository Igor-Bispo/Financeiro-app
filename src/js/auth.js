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

let loginInFlight = null;

export async function loginWithGoogle() {
  if (loginInFlight) return loginInFlight;
  loginInFlight = (async () => {
    try {
      // Persistência pronta antes de entrar (evita corrida no iPhone).
      try { await authReady; } catch {}
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const result = await signInWithPopup(auth, provider);
        return result.user;
      } catch (e) {
        if (shouldFallbackToRedirect(e && e.code)) {
          // Popup falhou (ex.: auth/internal-error no iPhone): continua
          // pelo redirecionamento do Google e volta para o app logado.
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

// Processa o retorno do login por redirecionamento na abertura do app.
export async function processRedirectLogin() {
  try {
    try { await authReady; } catch {}
    const result = await getRedirectResult(auth);
    return result && result.user ? result.user : null;
  } catch (error) {
    Snackbar({
      message: loginErrorMessagePT(error && error.code),
      type: 'error',
      duration: 8000,
      action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
    });
    return null;
  }
}

export function logout() {
  const a = getAuth();
  return a.signOut();
}
