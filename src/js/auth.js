import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, getAuth } from 'firebase/auth';
import { auth, authReady } from './firebase.js';
import { Snackbar } from './ui/Snackbar.js';

// Estratégia de login (iPhone/navegador embutido):
// 1) Popup chamado DIRETO no clique, sem await antes (o Safari só abre
//    janela a partir do gesto do usuário; esperar antes quebra o popup).
// 2) Se o popup não for suportado/bloqueado, continua por redirecionamento
//    — agora com authDomain no mesmo domínio do app, o retorno conclui.
// 3) auth/internal-error: tenta o popup mais uma vez; se falhar de novo,
//    mostra o código do erro em português para diagnóstico, sem loop cego.
const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
]);

export function shouldFallbackToRedirect(code) {
  return REDIRECT_FALLBACK_CODES.has(String(code || ''));
}

export function loginErrorMessagePT(code) {
  const c = String(code || '');
  let base;
  switch (c) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      base = 'Login cancelado. Toque em “Entrar com Google” para tentar de novo.';
      break;
    case 'auth/network-request-failed':
      base = 'Sem conexão para entrar. Confira a internet e tente de novo.';
      break;
    case 'auth/too-many-requests':
      base = 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.';
      break;
    case 'auth/unauthorized-domain':
      base = 'Este endereço ainda não está autorizado para login no Firebase. Avise o suporte.';
      break;
    case 'auth/internal-error':
      base = 'O navegador não concluiu a entrada com o Google. Toque em “Tentar de novo”; se repetir, abra o link no Safari.';
      break;
    default:
      base = 'Não foi possível entrar agora. Toque em “Tentar de novo”.';
  }
  // Diagnóstico visível: código do erro junto da mensagem em português.
  return c ? `${base} (código: ${c})` : base;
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

function showLoginError(error) {
  try { console.error('[login] falha:', error && error.code, error); } catch {}
  Snackbar({
    message: loginErrorMessagePT(error && error.code),
    type: 'error',
    duration: 12000,
    action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
  });
}

let loginInFlight = null;

export function loginWithGoogle() {
  if (loginInFlight) return loginInFlight;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  // Popup imediato, ainda dentro do gesto do clique (sem await antes).
  const firstAttempt = signInWithPopup(auth, provider);
  loginInFlight = (async () => {
    try {
      try {
        const result = await firstAttempt;
        clearRedirectPending();
        return result.user;
      } catch (e) {
        const code = e && e.code;
        if (code === 'auth/internal-error') {
          // Segunda chance do popup antes de desistir.
          const retry = await signInWithPopup(auth, provider);
          clearRedirectPending();
          return retry.user;
        }
        if (shouldFallbackToRedirect(code)) {
          markRedirectPending();
          await signInWithRedirect(auth, provider);
          return null;
        }
        throw e;
      }
    } catch (error) {
      showLoginError(error);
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
          message: 'O Google confirmou, mas o navegador não concluiu a entrada (código: retorno-sem-usuario). Toque em “Tentar de novo” ou abra o link no Safari.',
          type: 'error',
          duration: 12000,
          action: { label: 'Tentar de novo', onClick: () => { loginWithGoogle().catch(() => {}); } },
        });
      }
      return null;
    } catch (error) {
      clearRedirectPending();
      showLoginError(error);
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
