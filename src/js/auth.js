import { GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, getRedirectResult, getAuth, onAuthStateChanged } from 'firebase/auth';
import { auth, authReady } from './firebase.js';
import { Snackbar } from './ui/Snackbar.js';

// Estratégia de login (iPhone/navegador embutido):
// 1) TODO navegador no iOS (Safari, Chrome/CriOS, embutido/WKWebView e
//    PWA instalado) usa REDIRECIONAMENTO direto. No Chrome iOS o popup
//    abre outra aba e, ao tocar na conta do Google, a comunicação de
//    retorno com a aba do app não conclui: a tela fica parada em
//    "Escolha uma conta" (print 2026-12-25 21:53). Redirect no mesmo
//    domínio (financas.servotechservicos.com.br) volta e conclui.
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

export function isIOSDevice(userAgent) {
  return /iP(hone|ad|od)/.test(String(userAgent || ''));
}

// Chrome no iPhone (CriOS): a tela "Escolha uma conta" do Google
// (accounts.google.com, fluxo OAuth do Firebase) congela ao tocar em
// qualquer conta (prints 2026-12-25/26, nos dois dominios), enquanto
// no Safari o mesmo fluxo conclui. Pedir o e-mail para usar
// login_hint funcionou, mas e estranho para o usuario (2026-12-26).
// O botao oficial "Sign in with Google" (Google Identity Services)
// em modo POPUP tambem congelou ao tocar no usuario (2026-12-26
// 01:44): a janela do Google nao devolve a resposta no CriOS.
// Saida: modo REDIRECT oficial do GIS (ux_mode:'redirect'): a
// escolha de conta e navegacao de pagina inteira e o Google faz
// POST do ID token (campo credential + g_csrf_token) para o nosso
// endpoint login_uri /auth/google-callback. Como nao ha servidor
// (Firebase Functions exigiria Blaze), o endpoint e o service
// worker do proprio app (mesmo padrao do share target de foto):
// ele intercepta o POST, confere o CSRF, guarda o token no aparelho
// e redireciona para /?entrar=callback; o app confere o nonce,
// apaga o token guardado e entra no Firebase com
// signInWithCredential (mesmo usuario/dados). Sem service worker
// ativo (primeira visita), cai para o popup como reserva.
export function isChromeIOS(userAgent) {
  const ua = String(userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  return isIOSDevice(ua) && /CriOS\//.test(ua);
}

export const LOGIN_HINT_KEY = 'servo-login-email-hint';
export function getStoredLoginHint() {
  try { return String(localStorage.getItem(LOGIN_HINT_KEY) || '').trim().toLowerCase(); } catch { return ''; }
}
export function storeLoginHint(email) {
  const value = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return '';
  try { localStorage.setItem(LOGIN_HINT_KEY, value); } catch {}
  return value;
}

// Client ID web (publico) do projeto Firebase controle-financeiro-b98ec,
// o mesmo que o fluxo OAuth ja usa; origens autorizadas incluem
// financas.servotechservicos.com.br e os dominios do Hosting.
export const GOOGLE_WEB_CLIENT_ID = '418109336597-mi7u3efmc2g9854r7uboupcc9iru3v5h.apps.googleusercontent.com';
export const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';
// Endpoint do modo redirect oficial do GIS (POST do Google). Quem
// responde e o service worker (public/service-worker.js), que guarda
// o credential neste cache e volta para /?entrar=callback.
export const GOOGLE_LOGIN_CALLBACK_PATH = '/auth/google-callback';
export const LOGIN_CALLBACK_CACHE = 'servo-login-callback';
export const LOGIN_CALLBACK_KEY = '/google-credential-pendente';
export const LOGIN_NONCE_KEY = 'servo-login-nonce';

function newLoginNonce() {
  let nonce = '';
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
  try { localStorage.setItem(LOGIN_NONCE_KEY, nonce); } catch {}
  return nonce;
}
function storedLoginNonce() {
  try { return String(localStorage.getItem(LOGIN_NONCE_KEY) || ''); } catch { return ''; }
}
function clearLoginNonce() {
  try { localStorage.removeItem(LOGIN_NONCE_KEY); } catch {}
}

export function decodeJwtPayload(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = decodeURIComponent(
      atob(padded).split('').map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
    );
    return JSON.parse(json);
  } catch { return null; }
}

// Conferencia local antes de usar o token do callback: audiencia,
// emissor, validade e o nonce que este aparelho gerou ao renderizar
// o botao (sem nonce guardado, nao aceita: POST forjado de outro
// site nao sabe o nonce). A assinatura quem verifica e o Firebase
// no signInWithCredential.
export function isValidGoogleIdTokenPayload(payload, options = {}) {
  if (!payload) return false;
  const nonce = options.nonce ?? storedLoginNonce();
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  return payload.aud === GOOGLE_WEB_CLIENT_ID
    && (payload.iss === 'accounts.google.com' || payload.iss === 'https://accounts.google.com')
    && Number(payload.exp) > nowSeconds
    && Boolean(nonce)
    && payload.nonce === nonce;
}

// Retorno do modo redirect: o service worker guardou o credential
// do POST do Google neste aparelho. Le uma vez, apaga, confere e
// entra no Firebase. Sem token guardado, retorna null em silencio.
export async function processGoogleIdentityCallback(options = {}) {
  const cacheStorage = options.cacheStorage
    || (typeof caches !== 'undefined' ? caches : null);
  if (!cacheStorage) return null;
  let cache;
  let stored = null;
  try {
    cache = await cacheStorage.open(LOGIN_CALLBACK_CACHE);
    stored = await cache.match(LOGIN_CALLBACK_KEY);
  } catch { return null; }
  if (!stored) return null;
  let data = null;
  try { data = await stored.json(); } catch {}
  // Apagar antes de usar: token guardado nao pode ser reusado.
  try { await cache.delete(LOGIN_CALLBACK_KEY); } catch {}
  const idToken = data && data.credential;
  const payload = decodeJwtPayload(idToken);
  const valid = Boolean(idToken) && isValidGoogleIdTokenPayload(payload, options);
  clearLoginNonce();
  if (!valid) {
    showLoginError(Object.assign(new Error('callback google invalido'), { code: 'auth/google-callback-invalido' }));
    return null;
  }
  try {
    const result = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    const user = result && result.user;
    if (user && user.email) storeLoginHint(user.email);
    clearRedirectPending();
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('entrar') === 'callback') {
        url.searchParams.delete('entrar');
        window.history.replaceState(null, '', url.toString());
      }
    } catch {}
    return user || null;
  } catch (error) {
    showLoginError(error);
    return null;
  }
}

let googleIdentityScriptPromise = null;
export function loadGoogleIdentityScript(options = {}) {
  const existing = options.googleApi
    || (typeof window !== 'undefined' ? window.google : undefined);
  if (existing && existing.accounts && existing.accounts.id) return Promise.resolve(existing);
  if (googleIdentityScriptPromise) return googleIdentityScriptPromise;
  googleIdentityScriptPromise = new Promise((resolve, reject) => {
    if (typeof document === 'undefined') { reject(new Error('sem documento')); return; }
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.defer = true;
    const timer = setTimeout(() => reject(Object.assign(new Error('google identity timeout'), { code: 'auth/google-identity-timeout' })), 8000);
    if (timer && typeof timer.unref === 'function') timer.unref();
    script.onload = () => {
      clearTimeout(timer);
      const api = typeof window !== 'undefined' ? window.google : undefined;
      if (api && api.accounts && api.accounts.id) resolve(api);
      else reject(Object.assign(new Error('google identity indisponivel'), { code: 'auth/google-identity-unavailable' }));
    };
    script.onerror = () => {
      clearTimeout(timer);
      googleIdentityScriptPromise = null;
      reject(Object.assign(new Error('google identity bloqueado'), { code: 'auth/google-identity-unavailable' }));
    };
    document.head.appendChild(script);
  });
  return googleIdentityScriptPromise;
}

let googleIdentityMode = null;
let googleIdentityHandlers = { onUser: null, onError: null };

// O modo redirect precisa do service worker ativo para responder o
// POST do Google em /auth/google-callback. Sem ele, o POST cairia
// no Hosting estatico e o token se perderia: ai usa popup.
async function serviceWorkerAtivo(options = {}) {
  if (typeof options.serviceWorkerActive === 'boolean') return options.serviceWorkerActive;
  try {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return false;
    if (navigator.serviceWorker.controller) return true;
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => { const t = setTimeout(() => resolve(null), 3000); if (t && typeof t.unref === 'function') t.unref(); }),
    ]);
    return Boolean(registration && registration.active);
  } catch { return false; }
}

// Renderiza o botao oficial do Google no container. Retorna true se o
// botao foi renderizado; false se a biblioteca nao carregou (quem
// chama mostra o botao proprio de reserva, sem prompt de e-mail).
export async function renderGoogleIdentityButton(container, options = {}) {
  if (!container) return false;
  googleIdentityHandlers = {
    onUser: typeof options.onUser === 'function' ? options.onUser : null,
    onError: typeof options.onError === 'function' ? options.onError : null,
  };
  let api;
  try {
    api = await loadGoogleIdentityScript(options);
  } catch {
    return false;
  }
  try {
    // Redirect oficial e o padrao (popup congela no CriOS ao tocar
    // no usuario); popup so como reserva sem service worker ativo.
    const useRedirect = await serviceWorkerAtivo(options);
    const mode = useRedirect ? 'redirect' : 'popup';
    if (googleIdentityMode !== mode) {
      const origin = String(options.origin
        || (typeof window !== 'undefined' && window.location ? window.location.origin : ''));
      api.accounts.id.initialize({
        client_id: GOOGLE_WEB_CLIENT_ID,
        ux_mode: mode,
        ...(useRedirect
          ? { login_uri: `${origin}${GOOGLE_LOGIN_CALLBACK_PATH}`, nonce: newLoginNonce() }
          : {}),
        itp_support: true,
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: async (response) => {
          try {
            const idToken = response && response.credential;
            if (!idToken) throw Object.assign(new Error('sem credential'), { code: 'auth/google-identity-empty' });
            const result = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
            const user = result && result.user;
            if (user && user.email) storeLoginHint(user.email);
            clearRedirectPending();
            if (googleIdentityHandlers.onUser) await googleIdentityHandlers.onUser(user);
          } catch (error) {
            showLoginError(error);
            if (googleIdentityHandlers.onError) googleIdentityHandlers.onError(error);
          }
        },
      });
      googleIdentityMode = mode;
    }
    const width = Math.max(240, Math.min(400, Math.floor(container.clientWidth || 320)));
    container.innerHTML = '';
    api.accounts.id.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'signin_with',
      shape: 'pill',
      logo_alignment: 'left',
      locale: 'pt-BR',
      width,
    });
    return true;
  } catch {
    return false;
  }
}

export function shouldUseRedirectFirst(env = {}) {
  const ua = env.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  let standalone = env.standalone;
  if (standalone === undefined && typeof window !== 'undefined') {
    // App instalado na Tela de Início: navigator.standalone (iOS) ou
    // display-mode standalone (manifest). Os dois contam.
    standalone = (typeof navigator !== 'undefined' && navigator.standalone === true)
      || (typeof window.matchMedia === 'function'
        && window.matchMedia('(display-mode: standalone)').matches);
  }
  return isIOSDevice(ua) || standalone === true;
}

// 2026-12-26 01:11: mesmo apos a correcao de persistencia, no Chrome
// iPhone a tela "Escolha uma conta" do Google (Prosseguir para
// servotechservicos.com.br) congela: tocar em qualquer conta nao vai
// para lugar nenhum. O caminho alternativo (dominio nativo do Firebase
// Hosting, controle-financeiro-b98ec.web.app, mesmo app/dados) vira o
// PADRAO no iOS quando o app esta aberto no dominio personalizado:
// o botao principal leva para la com ?entrar=google e o login comeca
// sozinho ao chegar, sem segundo toque e sem passar pelo handler do
// dominio personalizado. Desktop e o proprio dominio alternativo
// seguem o fluxo normal; endereco principal nao muda.
export const ALT_LOGIN_URL = 'https://controle-financeiro-b98ec.web.app/?entrar=google';
export const CUSTOM_LOGIN_HOST = 'financas.servotechservicos.com.br';

export function shouldUseAlternativeLoginFirst(env = {}) {
  const hostname = String(env.hostname ?? (typeof window !== 'undefined' && window.location ? window.location.hostname : '')).toLowerCase();
  return hostname === CUSTOM_LOGIN_HOST && shouldUseRedirectFirst(env);
}

export function shouldAutoStartAlternativeLogin(search, hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host !== 'controle-financeiro-b98ec.web.app' && host !== 'controle-financeiro-b98ec.firebaseapp.com') return false;
  try { return new URLSearchParams(String(search || '')).get('entrar') === 'google'; } catch { return false; }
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
    case 'auth/login-timeout':
    case 'auth/redirect-timeout':
      base = 'O Google demorou para concluir a entrada e a tela ficou travada. Toque em “Tentar de novo”; se repetir, abra o Servo Finanças no Safari e entre por lá uma vez.';
      break;
    case 'auth/google-callback-invalido':
      base = 'O retorno do Google não pôde ser confirmado neste aparelho. Toque em “Entrar com Google” para tentar de novo.';
      break;
    case 'auth/chrome-ios-use-google-button':
      base = 'No Chrome do iPhone, toque no botão “Entrar com Google” da tela para escolher sua conta. Se ele não aparecer, abra o Servo Finanças no Safari e entre por lá uma vez.';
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
// No app instalado (standalone), sair para o Google pode descartar o
// sessionStorage; o marcador também vai para o localStorage, com prazo,
// para o retorno ser reconhecido sem virar aviso eterno em aberturas
// seguintes.
const REDIRECT_MARKER_TTL_MS = 15 * 60 * 1000;
function markRedirectPending() {
  const value = String(Date.now());
  try { sessionStorage.setItem(REDIRECT_MARKER, value); } catch {}
  try { localStorage.setItem(REDIRECT_MARKER, value); } catch {}
}
function clearRedirectPending() {
  try { sessionStorage.removeItem(REDIRECT_MARKER); } catch {}
  try { localStorage.removeItem(REDIRECT_MARKER); } catch {}
}
function readRedirectMarker() {
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    try { const raw = store && store.getItem(REDIRECT_MARKER); if (raw) return raw; } catch {}
  }
  return null;
}
function wasRedirectPending() {
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    try {
      const raw = store && store.getItem(REDIRECT_MARKER);
      if (!raw) continue;
      if (raw === '1') return true; // marcador antigo, sem prazo
      const started = Number(raw);
      if (Number.isFinite(started) && Date.now() - started < REDIRECT_MARKER_TTL_MS) return true;
    } catch {}
  }
  return false;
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

// Watchdog anti-travamento (2026-12-25): no iPhone o Google pode ficar
// carregando sem nunca responder (popup/iframe/retorno). Sem prazo, a
// tela de login ficava travada para sempre, sem erro e sem saida.
// Com prazo, o login destrava, avisa em portugues e permite tentar de
// novo. Se a sessao aparecer depois, o onAuthStateChanged entra igual.
export const LOGIN_POPUP_TIMEOUT_MS = 90 * 1000;
export const LOGIN_REDIRECT_RESULT_TIMEOUT_MS = 10 * 1000;
export const LOGIN_REDIRECT_NAV_TIMEOUT_MS = 6 * 1000;

function withLoginTimeout(promise, ms, code) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error('login timeout'), { code }));
    }, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// signInWithRedirect resolve e a pagina SAI para o Google. Se 6s depois
// ainda estamos aqui (navegador embutido bloqueou a navegacao), avisar
// em vez de deixar a tela parada. Se navegou, esta pagina morreu e o
// timer nao dispara; se voltou do Google, o marcador ja foi limpo.
function armRedirectNavigationWatchdog() {
  // Só vale para ESTA tentativa: se uma nova tentativa trocou o marcador,
  // o watchdog antigo não pode limpar o marcador novo nem avisar timeout.
  const marker = readRedirectMarker();
  const timer = setTimeout(() => {
    if (!wasRedirectPending()) return;
    if (marker && readRedirectMarker() !== marker) return;
    clearRedirectPending();
    showLoginError(Object.assign(new Error('redirect nao navegou'), { code: 'auth/redirect-timeout' }));
    const hint = typeof document !== 'undefined' && document.getElementById('login-safari-hint');
    if (hint) hint.classList.remove('hidden');
  }, LOGIN_REDIRECT_NAV_TIMEOUT_MS);
  if (timer && typeof timer.unref === 'function') timer.unref();
}

let loginInFlight = null;

// 2026-12-26: NAO trocar persistencia antes do redirect. setPersistence
// (localStorage) na saida e initializeAuth (IndexedDB) na volta fazia o
// estado pendente sumir: retorno-sem-usuario no Chrome iPhone.
export function loginWithGoogle(options = {}) {
  if (loginInFlight) return loginInFlight;
  // Caminho alternativo como padrao no iOS/dominio personalizado
  // (ver ALT_LOGIN_URL): navegar direto, sem popup/redirect local.
  const chromeIOS = isChromeIOS(options.userAgent);
  const loginHint = storeLoginHint(options.loginHint) || getStoredLoginHint();
  // Chrome iPhone: o caminho principal e o botao oficial do Google
  // (renderGoogleIdentityButton), com escolha de conta sem prompt de
  // e-mail. Este botao proprio e so reserva: com e-mail guardado entra
  // em silencio via login_hint; sem e-mail guardado NAO pede e-mail
  // (estranho, 2026-12-26) nem manda para o seletor que congela.
  if (chromeIOS && !loginHint) {
    const error = Object.assign(new Error('chrome ios usar botao oficial google'), { code: 'auth/chrome-ios-use-google-button' });
    showLoginError(error);
    return Promise.reject(error);
  }
  // Com login_hint o Chrome iPhone fica no dominio atual (authDomain
  // same-origin) e pula o seletor; sem hint, iOS segue o alternativo.
  if (!options.local && !chromeIOS && shouldUseAlternativeLoginFirst(options)) {
    const navigate = options.navigate || ((url) => { window.location.assign(url); });
    navigate(ALT_LOGIN_URL);
    return Promise.resolve(null);
  }
  const provider = new GoogleAuthProvider();
  if (chromeIOS && loginHint) {
    provider.setCustomParameters({ login_hint: loginHint });
  }
  // 2026-12-25 22:14: no Chrome iPhone a tela "Escolha uma conta"
  // (forcada por prompt=select_account) trava ao tocar no usuario.
  // No iOS nao forcar o seletor: o Google usa a conta ja ativa no
  // aparelho e conclui direto. Desktop mantem a escolha de conta.
  if (!shouldUseRedirectFirst(options)) {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  // iOS (qualquer navegador/PWA): redirecionamento direto, sem popup.
  if (shouldUseRedirectFirst(options)) {
    loginInFlight = (async () => {
      try {
        markRedirectPending();
        await signInWithRedirect(auth, provider);
        armRedirectNavigationWatchdog();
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
  const firstAttempt = withLoginTimeout(
    signInWithPopup(auth, provider),
    LOGIN_POPUP_TIMEOUT_MS,
    'auth/login-timeout',
  );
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
          armRedirectNavigationWatchdog();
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
      // Retorno do GIS em modo redirect: token guardado pelo service
      // worker no POST /auth/google-callback. Tem prioridade sobre o
      // retorno OAuth do Firebase.
      const callbackUser = await processGoogleIdentityCallback();
      if (callbackUser) return callbackUser;
      try { await authReady; } catch {}
      const result = await withLoginTimeout(
        getRedirectResult(auth),
        LOGIN_REDIRECT_RESULT_TIMEOUT_MS,
        'auth/login-timeout',
      );
      let user = (result && result.user) || auth.currentUser || null;
      if (!user && pending) {
        // A sessao pode restaurar um instante depois do
        // getRedirectResult voltar vazio (iPhone/Chrome). Aguardar o
        // onAuthStateChanged por ate 6s antes de declarar
        // "retorno sem usuario" (print 2026-12-25 22:04).
        user = await new Promise((resolve) => {
          let done = false;
          const finish = (u) => { if (!done) { done = true; try { unsub(); } catch {} resolve(u || auth.currentUser || null); } };
          const timer = setTimeout(() => finish(null), 6000);
          if (timer && typeof timer.unref === 'function') timer.unref();
          let unsub = () => {};
          try {
            unsub = onAuthStateChanged(auth, (u) => { if (u) { clearTimeout(timer); finish(u); } });
          } catch { clearTimeout(timer); finish(null); }
          if (auth.currentUser) { clearTimeout(timer); finish(auth.currentUser); }
        });
      }
      if (user) {
        clearRedirectPending();
        if (user.email) storeLoginHint(user.email);
        return user;
      }
      if (pending) {
        clearRedirectPending();
        Snackbar({
          message: 'O Google confirmou, mas não concluiu a entrada neste aparelho (código: retorno-sem-usuario). Toque em “Tentar de novo”; se repetir no app da Tela de Início, feche o app, abra de novo pelo ícone e tente outra vez.',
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
