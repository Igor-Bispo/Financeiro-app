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

const { loginWithGoogle, processRedirectLogin, shouldFallbackToRedirect, loginErrorMessagePT } =
  await import('../src/js/auth.js');

const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const authService = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');

describe('login Google confiável no iPhone', () => {
  beforeEach(() => { popup.mockReset(); redirect.mockReset(); redirectResult.mockReset(); snackbar.mockReset(); });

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
    expect(sw).toContain('v6.1.0-20261216-login-iphone');
  });
});
