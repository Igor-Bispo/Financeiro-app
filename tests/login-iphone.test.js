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

  it('auth/internal-error do popup continua por redirecionamento, sem erro cru', async () => {
    popup.mockRejectedValue(Object.assign(new Error('Firebase: Error (auth/internal-error).'), { code: 'auth/internal-error' }));
    redirect.mockResolvedValue(undefined);
    await expect(loginWithGoogle()).resolves.toBeNull();
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(snackbar).not.toHaveBeenCalled();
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
    expect(arg.message).not.toContain('Firebase');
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
    expect(loginErrorMessagePT('auth/internal-error')).not.toContain('auth/');
  });

  it('cache novo do login', () => {
    expect(sw).toContain('v6.2.0-20261216-login-loop');
  });

  it('CSP libera o iframe do Firebase Auth (causa do loop)', () => {
    const firebaseJson = fs.readFileSync('firebase.json', 'utf8');
    expect(firebaseJson).toContain('frame-src');
    expect(firebaseJson).toContain('https://controle-financeiro-b98ec.firebaseapp.com');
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
