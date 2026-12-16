// features/auth/AuthService.js
import { activateRealtimeAfterLogin } from '@app/bootstrap.js';
import { auth } from '@data/firebase/client.js';
import { loginWithGoogle, processRedirectLogin, isEmbeddedIOSBrowser } from '../../js/auth.js';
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
let hiddenAt = null;
const RELOCK_AFTER_MS = 60 * 1000;

export function markBiometricUnlocked(uid) {
  unlockedUid = uid || null;
}

export function isBiometricLocked(user) {
  if (!user?.uid) return false;
  return isBiometricEnabledFor(user.uid) && unlockedUid !== user.uid;
}

function currentUser() {
  return auth?.currentUser || window?.appState?.currentUser || null;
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
    label = 'Entrar com Biometria';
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
  const labelEl = btn.querySelector('.btn-login-text');
  if (labelEl) labelEl.textContent = label;
  if (hint) hint.textContent = text;
  // Se o navegador nem oferece biometria, avisar já na tela (o clique
  // também responde com a mesma orientação).
  try {
    const support = await biometricSupport();
    if (!support.supported && hint) {
      hint.textContent = 'Este navegador não oferece Face ID/digital para o app. Abra no Safari e ative em Configurações → Segurança.';
    }
  } catch {}
}

async function handleBiometricClick() {
  const btn = document.getElementById('biometric-login-btn');
  if (btn?.dataset.busy === '1') return;
  if (btn) { btn.dataset.busy = '1'; btn.disabled = true; }
  try {
    const user = currentUser();
    await authenticateBiometric(user);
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
    // Sempre responde: não configurada, sem sessão, outra conta, cancelada
    // ou navegador sem suporte — nunca "não acontece nada".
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

// Voltar do segundo plano depois de um tempo: trava de novo.
function setupBiometricRelock() {
  if (document.documentElement.dataset.biometricRelock === '1') return;
  document.documentElement.dataset.biometricRelock = '1';
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible' && hiddenAt && Date.now() - hiddenAt >= RELOCK_AFTER_MS) {
      const user = currentUser();
      if (user?.uid && isBiometricEnabledFor(user.uid)) {
        unlockedUid = null;
        toggleLoginPage(true);
        refreshBiometricButton().catch(() => {});
      }
    }
    hiddenAt = null;
  });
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
  } catch {}
  setupBiometricButton();
  setupBiometricRelock();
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
      googleLoginInFlight = true;
      try {
        // Mostrar loading se a função estiver disponível
        if (typeof window.showLoading === 'function') {
          window.showLoading(true);
        }
        const user = await loginWithGoogle();
        if (user) {
          // Entrar com Google já desbloqueia: não pedir biometria em seguida.
          markBiometricUnlocked(user.uid);
          // Garantir documento do usuário no Firestore
          try {
            const { ensureUserProfile } = await import('./service.js');
            await ensureUserProfile(user);
          } catch {}
          window.appState = window.appState || {};
          window.appState.currentUser = user;
          toggleLoginPage(false);

          // Carregar dados e listeners via bootstrap moderno
          try {
            console.log('📊 Carregando dados do usuário após login...');
            await activateRealtimeAfterLogin(user);
            console.log('✅ Dados carregados com sucesso após login');
          } catch (error) {
            console.error('❌ Erro ao carregar dados após login:', error);
          }

          // Navegar para o dashboard
          try {
            const { renderPage } = await import('@app/routes.js');
            window.location.hash = '#/dashboard';
            // Re-render explicitamente para garantir UI pronta
            await renderPage('/dashboard');
          } catch {
            console.warn('⚠️ Router não disponível, usando fallback');
            window.location.hash = '#/dashboard';
          }
        }
      } catch (error) {
        console.error('Erro no login:', error);
        if (typeof window.showLoading === 'function') {
          window.showLoading(false);
        }
      } finally {
        googleLoginInFlight = false;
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
        if (user) {
          console.log('✅ Usuário autenticado:', user.email);
          window.appState.currentUser = user;
          if (googleLoginInFlight) markBiometricUnlocked(user.uid);
          // Sessão restaurada com biometria ativa: fica na tela de
          // desbloqueio até o Face ID/digital confirmar.
          toggleLoginPage(isBiometricLocked(user));
          refreshBiometricButton().catch(() => {});
          if (isFirstCall) { isFirstCall = false; resolve(true); }
        } else {
          console.log('❌ Usuário não autenticado');
          unlockedUid = null;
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
    unlockedUid = null;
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
