// features/auth/AuthService.js
import { activateRealtimeAfterLogin } from '@app/bootstrap.js';
import { auth } from '@data/firebase/client.js';
import { loginWithGoogle, processRedirectLogin, isEmbeddedIOSBrowser, isChromeIOS, renderGoogleIdentityButton, shouldAutoStartAlternativeLogin, getStoredLoginHint } from '../../js/auth.js';
import {
  authenticateBiometric,
  biometricErrorMessagePT,
  biometricSupport,
  isBiometricEnabledFor,
  loadBiometricConfig,
} from '../../js/biometric-auth.js';
import { Snackbar } from '../../js/ui/Snackbar.js';

// Trava biométrica local: quem ativou em Configurações → Segurança precisa
// de Face ID/digital para abrir o app neste aparelho. O login continua
// sendo o Google; a biometria só desbloqueia a sessão já existente aqui.
let unlockedUid = null;
let googleLoginInFlight = false;
let lastAuthStateUid = undefined;
let hiddenAt = null;
let idleTimer = null;
let lastActivityAt = null;
// Igor Bispo aprovou: 1 minuto sem tocar no app trava e pede
// Face ID/digital de novo, sem deslogar do Google.
export const BIOMETRIC_IDLE_LOCK_MS = 60 * 1000;
const RELOCK_AFTER_MS = BIOMETRIC_IDLE_LOCK_MS;

function clearIdleTimer() {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
}

function lockBiometricNow() {
  const user = currentUser();
  clearIdleTimer();
  if (!user?.uid || !isBiometricEnabledFor(user.uid)) return false;
  unlockedUid = null;
  toggleLoginPage(true);
  refreshBiometricButton().catch(() => {});
  return true;
}

function scheduleIdleLock() {
  clearIdleTimer();
  const user = currentUser();
  if (!user?.uid || unlockedUid !== user.uid || !isBiometricEnabledFor(user.uid)) return;
  if (!lastActivityAt) lastActivityAt = Date.now();
  const remaining = BIOMETRIC_IDLE_LOCK_MS - (Date.now() - lastActivityAt);
  if (remaining <= 0) { lockBiometricNow(); return; }
  idleTimer = setTimeout(() => {
    idleTimer = null;
    // Conferir o relógio de verdade: timer pode atrasar em segundo plano.
    if (lastActivityAt && Date.now() - lastActivityAt >= BIOMETRIC_IDLE_LOCK_MS) {
      lockBiometricNow();
    } else {
      scheduleIdleLock();
    }
  }, remaining);
}

// Qualquer toque/rolagem/tecla reinicia a contagem de 1 minuto.
// Na tela travada não conta: só desbloqueia com Face ID/digital ou Google.
export function noteBiometricActivity() {
  const user = currentUser();
  if (!user?.uid || unlockedUid !== user.uid || !isBiometricEnabledFor(user.uid)) return;
  lastActivityAt = Date.now();
  scheduleIdleLock();
}

// Ao entrar/desbloquear, nenhum aviso da tela de login pode aparecer
// atrasado no Dashboard (ex.: "sessão Google não está ativa" depois de
// já ter entrado). Limpa o aviso atual E a fila pendente do Snackbar.
function clearPendingNotices() {
  try {
    if (typeof Snackbar.clearAll === 'function') Snackbar.clearAll();
    else {
      Snackbar.clearQueue?.();
      Snackbar.closeCurrent?.();
    }
  } catch {}
}

export function markBiometricUnlocked(uid) {
  const previousUid = unlockedUid;
  unlockedUid = uid || null;
  if (unlockedUid) {
    // Só na transição para dentro: repetir a chamada já desbloqueado
    // não apaga avisos legítimos que surgiram depois da entrada.
    if (previousUid !== unlockedUid) clearPendingNotices();
    lastActivityAt = Date.now();
    scheduleIdleLock();
  } else {
    clearIdleTimer();
  }
}

export function isBiometricLocked(user) {
  if (!user?.uid) return false;
  return isBiometricEnabledFor(user.uid) && unlockedUid !== user.uid;
}

function currentUser() {
  return auth?.currentUser || window?.appState?.currentUser || null;
}

// No clique, a sessão pode ainda estar restaurando (currentUser nulo por
// instantes) e o Dashboard abrir logo depois: aguardar o estado inicial
// do Firebase antes de concluir "sem sessão" evita a mensagem errada.
async function resolveCurrentUser() {
  const user = currentUser();
  if (user?.uid) return user;
  try {
    if (typeof auth?.authStateReady === 'function') {
      await Promise.race([
        auth.authStateReady(),
        new Promise((resolve) => { setTimeout(resolve, 3000); }),
      ]);
    }
  } catch {}
  return currentUser();
}

// Ele já entrou? Desbloqueado, ou sessão presente sem trava biométrica
// (Dashboard abre), ou a tela já está marcada como autenticada.
function hasEnteredApp(user = currentUser()) {
  if (!user?.uid) return false;
  if (unlockedUid === user.uid) return true;
  if (!isBiometricLocked(user)) return true;
  try { return document.body?.classList?.contains('app-authenticated') === true; } catch { return false; }
}

// Texto do botão/hint sempre diz a verdade do estado atual: nada de botão
// morto ou prometendo login que a biometria sozinha não faz.
export async function refreshBiometricButton() {
  const btn = document.getElementById('biometric-login-btn');
  const hint = document.getElementById('biometric-login-hint');
  if (!btn) return;
  btn.classList.remove('hidden');
  btn.style.display = '';
  const user = currentUser();
  const config = loadBiometricConfig();
  let label = 'Desbloquear com biometria';
  let text = '';
  if (!config) {
    label = 'Desbloquear com biometria';
    text = 'Primeiro entre com Google. Depois ative o Face ID/digital em Configurações → Segurança.';
  } else if (!user?.uid) {
    text = 'Biometria ativada neste aparelho. Entre com Google uma vez para ela voltar a desbloquear o app.';
  } else if (config.uid !== user.uid) {
    text = 'A biometria deste aparelho é de outra conta. Ative de novo em Configurações → Segurança.';
  } else if (isBiometricLocked(user)) {
    text = `Sessão de ${config.email || 'sua conta'} neste aparelho. Toque para desbloquear com Face ID/digital.`;
  } else {
    text = 'Biometria ativa neste aparelho para desbloquear o app.';
  }
  // Suporte conferido ANTES de escrever na tela: rótulo/hint mudam uma
  // única vez (nada de texto trocando em etapas sem login). Sem config
  // e sem sessão, o texto é exatamente o do HTML inicial: zero mudança.
  if (config || user?.uid) {
    try {
      const support = await biometricSupport();
      if (!support.supported) {
        text = 'Este navegador não oferece Face ID/digital para o app. Abra no Safari e ative em Configurações → Segurança.';
      }
    } catch {}
  }
  const labelEl = btn.querySelector('.btn-login-text');
  if (labelEl && labelEl.textContent !== label) labelEl.textContent = label;
  if (hint && hint.textContent.trim() !== text) hint.textContent = text;
}

async function handleBiometricClick() {
  const btn = document.getElementById('biometric-login-btn');
  if (btn?.dataset.busy === '1') return;
  if (btn) { btn.dataset.busy = '1'; btn.disabled = true; }
  try {
    const user = await resolveCurrentUser();
    await authenticateBiometric(user);
    // markBiometricUnlocked limpa avisos pendentes antes do sucesso:
    // nenhum aviso da tela de login aparece atrasado no Dashboard.
    markBiometricUnlocked(user.uid);
    toggleLoginPage(false);
    Snackbar({ message: 'Desbloqueado com biometria. Bem-vindo de volta!', type: 'success' });
    try {
      const { renderPage } = await import('@app/routes.js');
      window.location.hash = '#/dashboard';
      await renderPage('/dashboard');
    } catch {
      try { window.location.hash = '#/dashboard'; } catch {}
    }
  } catch (error) {
    // Reconferir o estado AGORA: se ele já entrou enquanto o clique era
    // processado, o erro ficou velho — limpar e não mostrar nada.
    const userNow = currentUser();
    if (hasEnteredApp(userNow)) {
      clearPendingNotices();
      refreshBiometricButton().catch(() => {});
      return;
    }
    if (error?.code === 'biometria-sem-sessao' && userNow?.uid) {
      // A sessão chegou durante o clique, mas a tela segue travada:
      // dizer a verdade e pedir um novo toque, nunca "sem sessão".
      Snackbar({
        message: 'Sessão encontrada neste aparelho. Toque de novo para desbloquear com Face ID/digital.',
        type: 'info',
        duration: 6000,
      });
      refreshBiometricButton().catch(() => {});
      return;
    }
    // Sempre responde: não configurada, sem sessão, outra conta, cancelada
    // ou navegador sem suporte — nunca "não acontece nada". A mensagem de
    // "sem sessão" só chega aqui sem sessão de verdade e sem ter entrado.
    Snackbar({ message: biometricErrorMessagePT(error), type: 'warning', duration: 9000 });
    refreshBiometricButton().catch(() => {});
  } finally {
    if (btn) { btn.dataset.busy = ''; btn.disabled = false; }
  }
}

function setupBiometricButton() {
  const btn = document.getElementById('biometric-login-btn');
  if (!btn || btn.dataset.bound === '1') return;
  btn.dataset.bound = '1';
  btn.style.pointerEvents = 'auto';
  btn.addEventListener('click', () => { handleBiometricClick().catch(() => {}); });
  refreshBiometricButton().catch(() => {});
}

// Trava por inatividade: 1 minuto sem tocar no app (tela aberta ou
// saindo e voltando depois desse tempo) pede Face ID/digital de novo,
// sem deslogar do Google. Toque, rolagem, tecla ou digitação reiniciam.
function setupBiometricRelock() {
  if (document.documentElement.dataset.biometricRelock === '1') return;
  document.documentElement.dataset.biometricRelock = '1';
  const activity = () => noteBiometricActivity();
  ['pointerdown', 'touchstart', 'wheel', 'keydown', 'input'].forEach((eventName) => {
    document.addEventListener(eventName, activity, { passive: true, capture: true });
  });
  // Rolagem acontece em contêineres internos também: capture pega todos.
  document.addEventListener('scroll', activity, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible') {
      const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
      const idleMs = lastActivityAt ? Date.now() - lastActivityAt : 0;
      if (awayMs >= RELOCK_AFTER_MS || idleMs >= BIOMETRIC_IDLE_LOCK_MS) {
        lockBiometricNow();
      } else {
        // Voltou antes de 1 minuto: continua a contagem de onde estava.
        scheduleIdleLock();
      }
    }
    hiddenAt = null;
  });
  scheduleIdleLock();
}

// Entrada apos login Google concluido (botao proprio ou botao oficial
// do Google no Chrome iPhone): mesmo caminho nos dois casos.
async function enterAfterGoogleLogin(user) {
  if (!user) return;
  // Entrar com Google já desbloqueia: não pedir biometria em seguida.
  markBiometricUnlocked(user.uid);
  try {
    const { ensureUserProfile } = await import('./service.js');
    await ensureUserProfile(user);
  } catch {}
  window.appState = window.appState || {};
  window.appState.currentUser = user;
  toggleLoginPage(false);
  try {
    console.log('📊 Carregando dados do usuário após login...');
    await activateRealtimeAfterLogin(user);
    console.log('✅ Dados carregados com sucesso após login');
  } catch (error) {
    console.error('❌ Erro ao carregar dados após login:', error);
  }
  try {
    const { renderPage } = await import('@app/routes.js');
    window.location.hash = '#/dashboard';
    await renderPage('/dashboard');
  } catch {
    console.warn('⚠️ Router não disponível, usando fallback');
    window.location.hash = '#/dashboard';
  }
}

// Chrome iPhone: botao oficial "Sign in with Google" como caminho
// principal (escolha de conta sem a pagina que congela e sem pedir
// e-mail). Se a biblioteca do Google nao carregar, o botao proprio
// continua visivel como reserva.
function setupGoogleIdentityButton() {
  try {
    if (!isChromeIOS(navigator.userAgent)) return;
    const container = document.getElementById('google-signin-button');
    if (!container || container.dataset.gisBound === '1') return;
    container.dataset.gisBound = '1';
    const altLink = document.getElementById('login-alt-link');
    if (altLink) altLink.style.display = 'none';
    // Esconder o botao proprio JA: enquanto a biblioteca do Google
    // carrega, tocar nele caia no seletor OAuth do Firebase
    // ("Prosseguir para servotechservicos.com.br"), que congela no
    // Chrome iPhone ao tocar no usuario (print 2026-12-26 09:07).
    // Ele so volta como reserva se o botao oficial nao renderizar
    // E houver e-mail guardado (login_hint silencioso, sem seletor).
    const loginBtnEarly = document.getElementById('btn-entrar');
    if (loginBtnEarly) loginBtnEarly.style.display = 'none';
    renderGoogleIdentityButton(container, {
      onUser: async (user) => {
        googleLoginInFlight = true;
        try { await enterAfterGoogleLogin(user); }
        finally { googleLoginInFlight = false; }
      },
      onError: () => {
        const hint = document.getElementById('login-safari-hint');
        if (hint) hint.classList.remove('hidden');
      },
    }).then((rendered) => {
      if (!rendered) {
        if (getStoredLoginHint()) {
          const loginBtn = document.getElementById('btn-entrar');
          if (loginBtn) loginBtn.style.display = '';
        } else {
          const hint = document.getElementById('login-safari-hint');
          if (hint) hint.classList.remove('hidden');
        }
        return;
      }
      container.classList.remove('hidden');
      container.style.display = 'flex';
      const loginBtn = document.getElementById('btn-entrar');
      if (loginBtn) loginBtn.style.display = 'none';
    }).catch(() => {});
  } catch {}
}

// Função para configurar botão de login
export function setupLoginButton() {
  // Navegador embutido (app Muse etc.): mostrar saída clara para o Safari
  // ANTES de ele ficar preso no erro do Google.
  try {
    if (isEmbeddedIOSBrowser(navigator.userAgent)) {
      const hint = document.getElementById('login-safari-hint');
      if (hint) hint.classList.remove('hidden');
    }
    // Chrome iPhone: botao oficial do Google com escolha de conta,
    // sem prompt de e-mail (auth.js).
  } catch {}
  setupGoogleIdentityButton();
  setupBiometricButton();
  setupBiometricRelock();
  // Chegou pelo caminho alternativo (?entrar=google no dominio
  // web.app): comecar o login sozinho, sem exigir segundo toque.
  // O parametro sai da URL antes, para o retorno do Google nao
  // disparar o login de novo (loop). Se ja houver sessao, nao faz nada.
  try {
    if (shouldAutoStartAlternativeLogin(window.location.search, window.location.hostname)) {
      const url = new URL(window.location.href);
      url.searchParams.delete('entrar');
      window.history.replaceState(null, '', url.toString());
      resolveCurrentUser().then((user) => {
        if (!user?.uid) document.getElementById('btn-entrar')?.click();
      }).catch(() => {});
    }
  } catch {}
  const loginBtn = document.getElementById('btn-entrar');
  if (loginBtn) {
    // Evitar múltiplos binds
    if (loginBtn.dataset.bound === '1') return;
    loginBtn.dataset.bound = '1';

    // Garantir clicabilidade
    loginBtn.style.pointerEvents = 'auto';
    loginBtn.disabled = false;
    loginBtn.tabIndex = 0;
    console.log('🔐 Botão de login pronto para clique');

    loginBtn.addEventListener('click', async () => {
      console.log('🔐 Clique no botão de login detectado');
      if (googleLoginInFlight) return;
      googleLoginInFlight = true;
      // Feedback imediato no proprio botao: o overlay de loading fica
      // ATRAS da tela de login (z menor) e o toque parecia nao fazer
      // nada enquanto o Google carregava/travava (2026-12-25).
      const loginBtnText = loginBtn.querySelector('.btn-login-text');
      const originalBtnText = loginBtnText ? loginBtnText.textContent : '';
      const restoreLoginButton = () => {
        loginBtn.disabled = false;
        if (loginBtnText && originalBtnText) loginBtnText.textContent = originalBtnText;
      };
      loginBtn.disabled = true;
      if (loginBtnText) loginBtnText.textContent = 'Abrindo o Google…';
      try {
        // Mostrar loading se a função estiver disponível
        if (typeof window.showLoading === 'function') {
          window.showLoading(true);
        }
        const user = await loginWithGoogle();
        if (user) await enterAfterGoogleLogin(user);
      } catch (error) {
        console.error('Erro no login:', error);
        if (typeof window.showLoading === 'function') {
          window.showLoading(false);
        }
        restoreLoginButton();
      } finally {
        googleLoginInFlight = false;
        // Retorno por redirecionamento: a pagina sai para o Google.
        // Se em 8s ainda estivermos na tela de login, a navegacao foi
        // bloqueada: destravar o botao e mostrar a saida pelo Safari
        // em vez de deixar o botao morto/travado.
        const loginPage = document.getElementById('login-page');
        if (loginPage && loginPage.style.display !== 'none' && !currentUser()) {
          setTimeout(() => {
            const page = document.getElementById('login-page');
            if (page && page.style.display !== 'none' && !currentUser()) {
              restoreLoginButton();
              const hint = document.getElementById('login-safari-hint');
              if (hint) hint.classList.remove('hidden');
            }
          }, 8000);
        }
      }
    });
  }
}

// Função para verificar autenticação
let checkAuthStatePromise = null;
export function checkAuthState() {
  if (checkAuthStatePromise) return checkAuthStatePromise;
  checkAuthStatePromise = (async () => {
    // Primeiro concluir o retorno do login por redirecionamento.
    // Antes o listener decidia "não logado" e mostrava o login enquanto
    // o retorno ainda estava sendo processado: loop de login no iPhone.
    let redirectUser = null;
    try { redirectUser = await processRedirectLogin(); } catch {}
    if (redirectUser) {
      // Retorno do Google também desbloqueia.
      markBiometricUnlocked(redirectUser.uid);
      window.appState = window.appState || {};
      window.appState.currentUser = redirectUser;
      toggleLoginPage(false);
      try { window.location.hash = '#/dashboard'; } catch {}
    }
    return new Promise((resolve) => {
      let isFirstCall = true;
      auth.onAuthStateChanged((user) => {
        window.appState = window.appState || {};
        const previousAuthUid = lastAuthStateUid;
        lastAuthStateUid = user?.uid || null;
        if (user) {
          console.log('✅ Usuário autenticado:', user.email);
          window.appState.currentUser = user;
          // Sessão apareceu (restaurada, Google ou troca de conta):
          // aviso pendente de "sem sessão" ficou velho — limpar a fila
          // antes de abrir o Dashboard ou a tela de desbloqueio.
          if (previousAuthUid !== user.uid) clearPendingNotices();
          if (googleLoginInFlight) markBiometricUnlocked(user.uid);
          // Sessão restaurada com biometria ativa: fica na tela de
          // desbloqueio até o Face ID/digital confirmar.
          toggleLoginPage(isBiometricLocked(user));
          refreshBiometricButton().catch(() => {});
          if (isFirstCall) { isFirstCall = false; resolve(true); }
        } else {
          console.log('❌ Usuário não autenticado');
          markBiometricUnlocked(null);
          window.appState.currentUser = null;
          if (typeof window.stopAllListeners === 'function') {
            window.stopAllListeners();
          }
          if (window.appState) {
            window.appState.currentBudget = null;
            window.appState.transactions = [];
            window.appState.categories = [];
            window.appState.recorrentes = [];
            window.appState.notifications = [];
          }
          toggleLoginPage(true);
          refreshBiometricButton().catch(() => {});
          if (isFirstCall) { isFirstCall = false; resolve(false); }
        }
      });
    });
  })();
  return checkAuthStatePromise;
}

// Função para fazer logout
export async function logout() {
  try {
    markBiometricUnlocked(null);
    await auth.signOut();
    console.log('✅ Logout realizado com sucesso');
  } catch (error) {
    console.error('❌ Erro ao fazer logout:', error);
  }
}

// Função para alternar página de login
export function toggleLoginPage(show) {
  const loginPage = document.getElementById('login-page');
  const appContent = document.getElementById('app-content');

  document.body.classList.toggle('app-authenticated', !show);
  ['static-bottom-nav', 'fab-container'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? 'none' : '';
  });
  if (loginPage && appContent) {
    if (show) {
      loginPage.style.display = 'flex';
      appContent.style.display = 'none';
    } else {
      loginPage.style.display = 'none';
      appContent.style.display = 'block';
    }
  }
  if (show) refreshBiometricButton().catch(() => {});
}
