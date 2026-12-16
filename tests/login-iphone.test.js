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

const { loginWithGoogle, processRedirectLogin, resetRedirectLoginCache, shouldFallbackToRedirect, loginErrorMessagePT } =
  await import('../src/js/auth.js');

const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const authService = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');

describe('login Google confiável no iPhone', () => {
  beforeEach(() => { popup.mockReset(); redirect.mockReset(); redirectResult.mockReset(); snackbar.mockReset(); resetRedirectLoginCache(); try { sessionStorage.clear(); } catch {} });

  it('auth/internal-error tenta o popup de novo e entra, sem erro cru', async () => {
    popup.mockRejectedValueOnce(Object.assign(new Error('Firebase: Error (auth/internal-error).'), { code: 'auth/internal-error' }));
    popup.mockResolvedValueOnce({ user: { uid: 'u9' } });
    await expect(loginWithGoogle()).resolves.toEqual({ uid: 'u9' });
    expect(popup).toHaveBeenCalledTimes(2);
    expect(redirect).not.toHaveBeenCalled();
    expect(snackbar).not.toHaveBeenCalled();
  });

  it('popup bloqueado continua por redirecionamento (mesmo domínio)', async () => {
    popup.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/popup-blocked' }));
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle()).resolves.toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it('internal-error repetido mostra português com código de diagnóstico', async () => {
    popup.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/internal-error' }));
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
    expect(shouldFallbackToRedirect('auth/internal-error')).toBe(false);
    expect(shouldFallbackToRedirect('auth/popup-blocked')).toBe(true);
    expect(shouldFallbackToRedirect('auth/too-many-requests')).toBe(false);
    expect(loginErrorMessagePT('auth/internal-error')).toContain('código: auth/internal-error');
  });

  it('cache novo do login', () => {
    expect(sw).toContain('v6.3.0-20261216-login-mesmo-dominio');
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

  it('regra /__/auth/** vem antes de ** e sem DENY (iframe do Auth)', () => {
    const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
    const headers = cfg.hosting.headers;
    expect(headers[0].source).toBe('/__/auth/**');
    const authHeaders = JSON.stringify(headers[0].headers);
    expect(authHeaders).toContain('frame-ancestors');
    expect(authHeaders).not.toContain('DENY');
    expect(authHeaders).not.toContain("'none'");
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
    expect(client).not.toContain('setPersistence(auth');
    expect(authService).toContain('await processRedirectLogin()');
    const service = fs.readFileSync('src/features/auth/service.js', 'utf8');
    expect(service).toContain('await processRedirectLogin()');
  });
});
