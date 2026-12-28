import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';

const popup = vi.fn();
const redirect = vi.fn();
const redirectResult = vi.fn();
const credentialSignIn = vi.fn();
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    setCustomParameters(v) { globalThis.__providerParams = v; }
    static credential(idToken) { return { providerId: 'google.com', idToken }; }
  },
  signInWithPopup: (...a) => popup(...a),
  signInWithRedirect: (...a) => redirect(...a),
  signInWithCredential: (...a) => credentialSignIn(...a),
  getRedirectResult: (...a) => redirectResult(...a),
  getAuth: () => ({}),
  onAuthStateChanged: (a, cb) => { cb(null); return () => {}; },
  setPersistence: async () => {},
  browserLocalPersistence: {},
}));
vi.mock('../src/js/firebase.js', () => ({ auth: {}, authReady: Promise.resolve() }));
const snackbar = vi.fn();
vi.mock('../src/js/ui/Snackbar.js', () => ({ Snackbar: (...a) => snackbar(...a) }));

const { loginWithGoogle, processRedirectLogin, resetRedirectLoginCache, shouldFallbackToRedirect, loginErrorMessagePT, isEmbeddedIOSBrowser, isIOSDevice, shouldUseRedirectFirst } =
  await import('../src/js/auth.js');

const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const authService = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');

describe('login Google confiável no iPhone', () => {
  beforeEach(() => { popup.mockReset(); redirect.mockReset(); redirectResult.mockReset(); snackbar.mockReset(); resetRedirectLoginCache(); try { sessionStorage.clear(); localStorage.clear(); } catch {} });

  it('auth/internal-error cai para redirecionamento, sem repetir popup', async () => {
    popup.mockRejectedValue(Object.assign(new Error('Firebase: Error (auth/internal-error).'), { code: 'auth/internal-error' }));
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle()).resolves.toBeNull();
    expect(popup).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(snackbar).not.toHaveBeenCalled();
  });

  it('todo navegador iOS usa redirecionamento direto (Chrome trava no popup)', () => {
    const wk = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
    const safari = wk + ' Version/17.0 Safari/604.1';
    // Print 2026-12-25 21:53: Chrome iOS abriu "Escolha uma conta" em
    // outra aba e tocar na conta nao avancava (popup sem retorno).
    const chrome = wk + ' CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1';
    const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';
    expect(isEmbeddedIOSBrowser(wk)).toBe(true);
    expect(isEmbeddedIOSBrowser(safari)).toBe(false);
    expect(isIOSDevice(chrome)).toBe(true);
    expect(shouldUseRedirectFirst({ userAgent: wk })).toBe(true);
    expect(shouldUseRedirectFirst({ userAgent: safari })).toBe(true);
    expect(shouldUseRedirectFirst({ userAgent: chrome })).toBe(true);
    expect(shouldUseRedirectFirst({ userAgent: desktop })).toBe(false);
    expect(shouldUseRedirectFirst({ userAgent: desktop, standalone: true })).toBe(true);
  });

  it('tela de login tem saída clara para o Safari no embutido', () => {
    const html = fs.readFileSync('src/index.html', 'utf8');
    expect(html).toContain('login-safari-hint');
    expect(html).toContain('Abrir no Safari');
    expect(html).toContain('https://controle-financeiro-b98ec.firebaseapp.com/');
    expect(authService).toContain('isEmbeddedIOSBrowser');
  });

  it('popup bloqueado continua por redirecionamento (mesmo domínio)', async () => {
    popup.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/popup-blocked' }));
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle()).resolves.toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('internal-error e redirect falhando mostra português com código', async () => {
    popup.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/internal-error' }));
    redirect.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/internal-error' }));
    await expect(loginWithGoogle()).rejects.toBeTruthy();
    const arg = snackbar.mock.calls[0][0];
    expect(arg.message).toContain('não concluiu a entrada');
    expect(arg.message).toContain('código: auth/internal-error');
    expect(arg.action.label).toBe('Tentar de novo');
  });

  it('popup que funciona entra direto, sem redirecionar', async () => {
    popup.mockResolvedValue({ user: { uid: 'u1' } });
    await expect(loginWithGoogle()).resolves.toEqual({ uid: 'u1' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('erro sem plano B mostra português claro com Tentar de novo', async () => {
    popup.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/too-many-requests' }));
    await expect(loginWithGoogle()).rejects.toBeTruthy();
    const arg = snackbar.mock.calls[0][0];
    expect(arg.message).toContain('Muitas tentativas');
    expect(arg.message).toContain('código: auth/too-many-requests');
    expect(arg.action.label).toBe('Tentar de novo');
  });

  it('retorno do redirecionamento é processado na abertura', async () => {
    redirectResult.mockResolvedValue({ user: { uid: 'u2' } });
    await expect(processRedirectLogin()).resolves.toEqual({ uid: 'u2' });
    expect(authService).toContain('processRedirectLogin');
  });

  it('travamento do Google tem prazo e mensagem em português', () => {
    const authJs = fs.readFileSync('src/js/auth.js', 'utf8');
    expect(authJs).toContain('LOGIN_REDIRECT_RESULT_TIMEOUT_MS');
    expect(authJs).toContain('armRedirectNavigationWatchdog');
    expect(loginErrorMessagePT('auth/login-timeout')).toContain('demorou para concluir');
    expect(loginErrorMessagePT('auth/redirect-timeout')).toContain('código: auth/redirect-timeout');
    expect(authService).toContain('Abrindo o Google');
  });

  it('códigos de plano B e mensagens em português', () => {
    expect(shouldFallbackToRedirect('auth/internal-error')).toBe(true);
    expect(shouldFallbackToRedirect('auth/popup-blocked')).toBe(true);
    expect(shouldFallbackToRedirect('auth/too-many-requests')).toBe(false);
    expect(loginErrorMessagePT('auth/internal-error')).toContain('código: auth/internal-error');
  });

  it('cache novo do login', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });

  it('CSP libera o iframe do Firebase Auth (causa do loop)', () => {
    const firebaseJson = fs.readFileSync('firebase.json', 'utf8');
    expect(firebaseJson).toContain('frame-src');
    expect(firebaseJson).toContain('https://controle-financeiro-b98ec.firebaseapp.com');
    expect(firebaseJson).toContain('https://controle-financeiro-b98ec.web.app');
  });

  it('authDomain é o mesmo domínio do app (Safari bloqueia domínio diferente)', () => {
    const client = fs.readFileSync('src/data/firebase/client.js', 'utf8');
    expect(client).toContain('resolveAuthDomain');
    expect(client).toContain("host === 'controle-financeiro-b98ec.web.app'");
    expect(client).not.toContain("|| 'controle-financeiro-b98ec.firebaseapp.com'");
  });

  it('domínio financas usa authDomain próprio (app instalado na Tela de Início)', () => {
    // Print 2026-12-17: app instalado de financas.servotechservicos.com.br
    // voltava do Google com retorno-sem-usuario porque o authDomain era
    // outro domínio (web.app) e o standalone bloqueia esse retorno.
    const client = fs.readFileSync('src/data/firebase/client.js', 'utf8');
    expect(client).toContain("host === 'financas.servotechservicos.com.br'");
    const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
    const all = cfg.hosting.headers.find((h) => h.source === '**');
    const csp = all.headers.find((h) => h.key === 'Content-Security-Policy').value;
    expect(csp).toContain('frame-src');
    expect(csp).toContain('https://financas.servotechservicos.com.br');
    const authRule = cfg.hosting.headers.find((h) => h.source === '/__/auth/**');
    const authCsp = authRule.headers.find((h) => h.key === 'Content-Security-Policy').value;
    expect(authCsp).toContain('https://financas.servotechservicos.com.br');
  });

  it('standalone por display-mode também usa redirecionamento e marcador sobrevive', async () => {
    const authJs = fs.readFileSync('src/js/auth.js', 'utf8');
    expect(authJs).toContain("matchMedia('(display-mode: standalone)')");
    expect(authJs).toContain('localStorage.setItem(REDIRECT_MARKER');
    // Marcador só no localStorage (sessionStorage descartado no
    // standalone) ainda reconhece o retorno e avisa em português.
    localStorage.setItem('servo-login-redirect-pending', String(Date.now()));
    redirectResult.mockResolvedValue(null);
    await expect(processRedirectLogin()).resolves.toBeNull();
    expect(snackbar).toHaveBeenCalled();
    expect(snackbar.mock.calls[0][0].message).toContain('retorno-sem-usuario');
    expect(snackbar.mock.calls[0][0].message).toContain('Tela de Início');
  }, 15000); // processRedirectLogin aguarda a sessão por até 6s antes do veredito

  it('regra /__/auth/** vem DEPOIS de ** e vence o DENY (iframe do Auth)', () => {
    // No Firebase Hosting, para o mesmo header a ÚLTIMA regra que casa
    // vence. Com /__/auth/** primeiro, a regra ** (DENY + frame-ancestors
    // 'none') sobrescrevia e bloqueava o iframe do Auth em todo navegador.
    const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
    const headers = cfg.hosting.headers;
    const authIdx = headers.findIndex((h) => h.source === '/__/auth/**');
    const allIdx = headers.findIndex((h) => h.source === '**');
    expect(authIdx).toBeGreaterThan(allIdx);
    expect(authIdx).toBe(headers.length - 1);
    const authHeaders = JSON.stringify(headers[authIdx].headers);
    expect(authHeaders).toContain('frame-ancestors');
    expect(authHeaders).toContain('SAMEORIGIN');
    expect(authHeaders).not.toContain('DENY');
    expect(authHeaders).not.toContain("'none'");
    const csp = headers[allIdx].headers.find((h) => h.key === 'Content-Security-Policy').value;
    expect(csp).toContain('https://identitytoolkit.googleapis.com');
    expect(csp).toContain('https://securetoken.googleapis.com');
    expect(csp).toContain('https://oauth2.googleapis.com');
    expect(csp).toContain('frame-src');
    expect(csp).toContain('https://accounts.google.com');
  });

  it('service worker não intercepta login/Google/Auth', () => {
    expect(sw).toContain("url.origin !== self.location.origin");
    expect(sw).toContain("url.pathname.startsWith('/__/')");
    const bypass = sw.indexOf("url.origin !== self.location.origin");
    const staticCheck = sw.indexOf('isStaticAsset(url.pathname)');
    expect(bypass).toBeGreaterThan(-1);
    expect(bypass).toBeLessThan(staticCheck);
  });

  it('getRedirectResult é chamado uma única vez por carregamento', async () => {
    redirectResult.mockResolvedValue({ user: { uid: 'u3' } });
    await processRedirectLogin();
    await processRedirectLogin();
    expect(redirectResult).toHaveBeenCalledTimes(1);
    const service = fs.readFileSync('src/features/auth/service.js', 'utf8');
    expect(service).not.toContain('getRedirectResult(auth)');
  });

  it('voltou do Google sem usuário: mensagem clara, sem loop silencioso', async () => {
    sessionStorage.setItem('servo-login-redirect-pending', '1');
    redirectResult.mockResolvedValue(null);
    await expect(processRedirectLogin()).resolves.toBeNull();
    expect(snackbar).toHaveBeenCalled();
    expect(snackbar.mock.calls[0][0].message).toMatch(/não concluiu a entrada|demorou para concluir a entrada/);
  }, 15000);

  it('antes do redirect não troca persistência e retorno aguarda sessao (retorno-sem-usuario)', () => {
    const authJs = fs.readFileSync('src/js/auth.js', 'utf8');
    expect(authJs).not.toContain('setPersistence(auth, browserLocalPersistence)');
    expect(authJs).toContain('onAuthStateChanged(auth');
  });

  it('persistência nasce na inicialização e retorno é aguardado antes do veredito', () => {
    const client = fs.readFileSync('src/data/firebase/client.js', 'utf8');
    expect(client).toContain('initializeAuth');
    expect(client).toContain('browserPopupRedirectResolver');
    expect(client).toContain('indexedDBLocalPersistence');
    expect(client).not.toContain('setPersistence(auth');
    expect(authService).toContain('await processRedirectLogin()');
    const service = fs.readFileSync('src/features/auth/service.js', 'utf8');
    expect(service).toContain('await processRedirectLogin()');
  });
});

describe('caminho alternativo como padrão (2026-12-26)', () => {
  it('iOS no domínio personalizado navega direto para o alternativo', async () => {
    const { shouldUseAlternativeLoginFirst, shouldAutoStartAlternativeLogin, ALT_LOGIN_URL } = await import('../src/js/auth.js');
    const chromeIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120 Mobile/15E148 Safari/604.1';
    const desktop = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36';
    expect(shouldUseAlternativeLoginFirst({ userAgent: chromeIOS, hostname: 'financas.servotechservicos.com.br' })).toBe(true);
    expect(shouldUseAlternativeLoginFirst({ userAgent: desktop, hostname: 'financas.servotechservicos.com.br' })).toBe(false);
    expect(shouldUseAlternativeLoginFirst({ userAgent: chromeIOS, hostname: 'controle-financeiro-b98ec.web.app' })).toBe(false);
    const navigate = vi.fn();
    const safariIOS = chromeIOS.replace('CriOS/120 ', 'Version/17.0 ');
    await expect(loginWithGoogle({ userAgent: safariIOS, hostname: 'financas.servotechservicos.com.br', navigate })).resolves.toBeNull();
    expect(navigate).toHaveBeenCalledWith(ALT_LOGIN_URL);
    expect(ALT_LOGIN_URL).toContain('entrar=google');
    expect(shouldAutoStartAlternativeLogin('?entrar=google', 'controle-financeiro-b98ec.web.app')).toBe(true);
    expect(shouldAutoStartAlternativeLogin('', 'controle-financeiro-b98ec.web.app')).toBe(false);
    expect(shouldAutoStartAlternativeLogin('?entrar=google', 'financas.servotechservicos.com.br')).toBe(false);
    const html = fs.readFileSync('src/index.html', 'utf8');
    expect(html).toContain('https://controle-financeiro-b98ec.web.app/?entrar=google');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});

describe('Chrome iPhone: botao oficial do Google, sem prompt de e-mail (2026-12-26)', () => {
  beforeEach(() => { redirect.mockReset(); credentialSignIn.mockReset(); localStorage.clear(); });
  const chromeIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120 Mobile/15E148 Safari/604.1';

  it('sem e-mail guardado nao pede e-mail nem vai para o seletor que congela', async () => {
    await expect(loginWithGoogle({ userAgent: chromeIOS, hostname: 'financas.servotechservicos.com.br' }))
      .rejects.toMatchObject({ code: 'auth/chrome-ios-use-google-button' });
    expect(redirect).not.toHaveBeenCalled();
    const authJs = fs.readFileSync('src/js/auth.js', 'utf8');
    expect(authJs).not.toContain('window.prompt');
    expect(authJs).not.toContain('promptEmail');
  });

  it('com e-mail guardado o botao reserva entra em silencio via login_hint', async () => {
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle({ userAgent: chromeIOS, hostname: 'financas.servotechservicos.com.br', loginHint: 'Pessoa@Gmail.com' })).resolves.toBeNull();
    expect(globalThis.__providerParams).toEqual({ login_hint: 'pessoa@gmail.com' });
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('botao oficial renderiza e o ID token entra no Firebase', async () => {
    const { renderGoogleIdentityButton, GOOGLE_WEB_CLIENT_ID } = await import('../src/js/auth.js');
    let initConfig = null;
    let buttonConfig = null;
    const googleApi = { accounts: { id: {
      initialize: (cfg) => { initConfig = cfg; },
      renderButton: (el, cfg) => { buttonConfig = cfg; el.innerHTML = '<button>Entrar com Google</button>'; },
    } } };
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 340 });
    const onUser = vi.fn();
    credentialSignIn.mockResolvedValue({ user: { uid: 'u-gis', email: 'Pessoa@Gmail.com' } });
    await expect(renderGoogleIdentityButton(container, { googleApi, onUser })).resolves.toBe(true);
    expect(initConfig.client_id).toBe(GOOGLE_WEB_CLIENT_ID);
    expect(initConfig.ux_mode).toBe('popup');
    expect(initConfig.itp_support).toBe(true);
    expect(buttonConfig.text).toBe('signin_with');
    expect(buttonConfig.locale).toBe('pt-BR');
    await initConfig.callback({ credential: 'id-token-de-teste' });
    expect(credentialSignIn).toHaveBeenCalledTimes(1);
    expect(credentialSignIn.mock.calls[0][1]).toEqual({ providerId: 'google.com', idToken: 'id-token-de-teste' });
    expect(onUser).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u-gis' }));
    expect(localStorage.getItem('servo-login-email-hint')).toBe('pessoa@gmail.com');
    const html = fs.readFileSync('src/index.html', 'utf8');
    expect(html).toContain('id="google-signin-button"');
    expect(html).not.toContain('login-email-input');
    const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
    const csp = cfg.hosting.headers.find((h) => h.source === '**').headers.find((h) => h.key === 'Content-Security-Policy').value;
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://accounts.google.com");
  });
});

describe('Chrome iPhone: GIS redirect oficial com endpoint no service worker (2026-12-26)', () => {
  beforeEach(() => { credentialSignIn.mockReset(); snackbar.mockReset(); localStorage.clear(); });

  it('com service worker ativo usa ux_mode redirect e login_uri do endpoint', async () => {
    const { renderGoogleIdentityButton, GOOGLE_WEB_CLIENT_ID } = await import('../src/js/auth.js');
    let initConfig = null;
    const googleApi = { accounts: { id: {
      initialize: (cfg) => { initConfig = cfg; },
      renderButton: (el) => { el.innerHTML = '<button>Entrar com Google</button>'; },
    } } };
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 340 });
    await expect(renderGoogleIdentityButton(container, {
      googleApi,
      serviceWorkerActive: true,
      origin: 'https://financas.servotechservicos.com.br',
    })).resolves.toBe(true);
    expect(initConfig.client_id).toBe(GOOGLE_WEB_CLIENT_ID);
    expect(initConfig.ux_mode).toBe('redirect');
    expect(initConfig.login_uri).toBe('https://financas.servotechservicos.com.br/auth/google-callback');
    expect(initConfig.nonce).toBeTruthy();
    expect(localStorage.getItem('servo-login-nonce')).toBe(initConfig.nonce);
    // Endpoint no service worker: POST, CSRF e volta para o app.
    expect(sw).toContain("url.pathname === '/auth/google-callback'");
    expect(sw).toContain('g_csrf_token');
    expect(sw).toContain("Response.redirect('/?entrar=callback', 303)");
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });

  function jwtDeTeste(payload) {
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    return `${b64({ alg: 'RS256' })}.${b64(payload)}.assinatura`;
  }
  function cacheFalso(data) {
    const store = new Map(data ? [['/google-credential-pendente', data]] : []);
    return {
      store,
      open: async () => ({
        match: async (key) => (store.has(key) ? { json: async () => store.get(key) } : undefined),
        delete: async (key) => store.delete(key),
      }),
    };
  }

  it('callback guardado pelo SW confere nonce e entra no Firebase uma vez so', async () => {
    const { processGoogleIdentityCallback, GOOGLE_WEB_CLIENT_ID } = await import('../src/js/auth.js');
    localStorage.setItem('servo-login-nonce', 'nonce-123');
    const token = jwtDeTeste({
      aud: GOOGLE_WEB_CLIENT_ID,
      iss: 'https://accounts.google.com',
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce: 'nonce-123',
      email: 'Pessoa@Gmail.com',
    });
    const cacheStorage = cacheFalso({ credential: token });
    credentialSignIn.mockResolvedValue({ user: { uid: 'u-redirect', email: 'Pessoa@Gmail.com' } });
    await expect(processGoogleIdentityCallback({ cacheStorage })).resolves.toEqual({ uid: 'u-redirect', email: 'Pessoa@Gmail.com' });
    expect(credentialSignIn.mock.calls[0][1]).toEqual({ providerId: 'google.com', idToken: token });
    expect(cacheStorage.store.size).toBe(0);
    expect(localStorage.getItem('servo-login-nonce')).toBeNull();
    expect(localStorage.getItem('servo-login-email-hint')).toBe('pessoa@gmail.com');
  });

  it('callback com nonce errado nao entra e apaga o token guardado', async () => {
    const { processGoogleIdentityCallback, GOOGLE_WEB_CLIENT_ID } = await import('../src/js/auth.js');
    localStorage.setItem('servo-login-nonce', 'nonce-certo');
    const token = jwtDeTeste({
      aud: GOOGLE_WEB_CLIENT_ID,
      iss: 'accounts.google.com',
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce: 'nonce-forjado',
    });
    const cacheStorage = cacheFalso({ credential: token });
    await expect(processGoogleIdentityCallback({ cacheStorage })).resolves.toBeNull();
    expect(credentialSignIn).not.toHaveBeenCalled();
    expect(cacheStorage.store.size).toBe(0);
    expect(snackbar.mock.calls[0][0].message).toContain('código: auth/google-callback-invalido');
  });
});
