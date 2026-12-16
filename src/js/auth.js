import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, getAuth } from 'firebase/auth';
import { auth, authReady } from './firebase.js';
import { Snackbar } from './ui/Snackbar.js';

// Estratégia de login (iPhone/navegador embutido):
// 1) Navegador embutido (WKWebView do app Muse etc.) e PWA instalado no
//    iOS NÃO têm popup de verdade: signInWithPopup falha com
//    auth/internal-error mesmo no domínio certo. Nesses ambientes o
//    padrão é REDIRECIONAMENTO direto, sem tentar popup antes.
// 2) Nos demais, popup chamado DIRETO no clique, sem await antes.
// 3) Se o popup falhar com internal-error/bloqueado/sem suporte, continua
//    por redirecionamento — nunca repetir o popup que já falhou.
const REDIRECT_FALLBACK_CODES = new Set([
  'auth/internal-error',
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
]);

// WKWebView no iOS: UA de iPhone/iPad SEM o token "Safari/" (o Safari de
// verdade sempre traz "Safari/604.1" etc.). É o navegador embutido de
// outros apps, onde popup do Google não conclui.
export function isEmbeddedIOSBrowser(userAgent) {
  const ua = String(userAgent || '');
  return /iP(hone|ad|od)/.test(ua) && !/Safari\//.test(ua);
}

export function shouldUseRedirectFirst(env = {}) {
  const ua = env.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const standalone = env.standalone ?? (typeof navigator !== 'undefined' && navigator.standalone === true);
  return isEmbeddedIOSBrowser(ua) || standalone === true;
}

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
      base = 'O navegador não concluiu a entrada com o Google. Toque em “Tentar de novo”; se repetir, toque em “Abrir no Safari” abaixo do botão de login.';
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
  // Embutido/PWA iOS: redirecionamento direto, popup nem é tentado.
  if (shouldUseRedirectFirst()) {
    loginInFlight = (async () => {
      try {
        markRedirectPending();
        await signInWithRedirect(auth, provider);
        return null;
      } catch (error) {
        clearRedirectPending();
        showLoginError(error);
        throw error;
      } finally {
        loginInFlight = null;
      }
    })();
    return loginInFlight;
  }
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
