import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';

const popup = vi.fn();
const redirect = vi.fn();
const redirectResult = vi.fn();
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class { setCustomParameters() {} },
  signInWithPopup: (...a) => popup(...a),
  signInWithRedirect: (...a) => redirect(...a),
  getRedirectResult: (...a) => redirectResult(...a),
  getAuth: () => ({}),
}));
vi.mock('../src/js/firebase.js', () => ({ auth: {}, authReady: Promise.resolve() }));
const snackbar = vi.fn();
vi.mock('../src/js/ui/Snackbar.js', () => ({ Snackbar: (...a) => snackbar(...a) }));

const { loginWithGoogle, processRedirectLogin, resetRedirectLoginCache, shouldFallbackToRedirect, loginErrorMessagePT, isEmbeddedIOSBrowser, shouldUseRedirectFirst } =
  await import('../src/js/auth.js');

const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const authService = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');

describe('login Google confiável no iPhone', () => {
  beforeEach(() => { popup.mockReset(); redirect.mockReset(); redirectResult.mockReset(); snackbar.mockReset(); resetRedirectLoginCache(); try { sessionStorage.clear(); } catch {} });

  it('auth/internal-error cai para redirecionamento, sem repetir popup', async () => {
    popup.mockRejectedValue(Object.assign(new Error('Firebase: Error (auth/internal-error).'), { code: 'auth/internal-error' }));
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle()).resolves.toBeNull();
    expect(popup).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(snackbar).not.toHaveBeenCalled();
  });

  it('navegador embutido iOS (sem Safari/) usa redirecionamento direto', () => {
    const wk = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
    const safari = wk + ' Version/17.0 Safari/604.1';
    expect(isEmbeddedIOSBrowser(wk)).toBe(true);
    expect(isEmbeddedIOSBrowser(safari)).toBe(false);
    expect(shouldUseRedirectFirst({ userAgent: wk })).toBe(true);
    expect(shouldUseRedirectFirst({ userAgent: safari })).toBe(false);
    expect(shouldUseRedirectFirst({ userAgent: safari, standalone: true })).toBe(true);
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

  it('códigos de plano B e mensagens em português', () => {
    expect(shouldFallbackToRedirect('auth/internal-error')).toBe(true);
    expect(shouldFallbackToRedirect('auth/popup-blocked')).toBe(true);
    expect(shouldFallbackToRedirect('auth/too-many-requests')).toBe(false);
    expect(loginErrorMessagePT('auth/internal-error')).toContain('código: auth/internal-error');
  });

  it('cache novo do login', () => {
    expect(sw).toContain('v6.10.0-20261216-notificacoes-biometria-aviso');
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
    expect(snackbar.mock.calls[0][0].message).toContain('não concluiu a entrada');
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
