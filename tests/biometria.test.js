// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';

import {
  authenticateBiometric,
  biometricErrorMessagePT,
  biometricSupport,
  bufferToBase64Url,
  isBiometricEnabledFor,
  loadBiometricConfig,
  registerBiometric,
  removeBiometricConfig,
} from '../src/js/biometric-auth.js';

const user = { uid: 'uid-igor', email: 'igor@exemplo.com', displayName: 'Igor Bispo' };
const rawId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;

function installWebAuthn({ available = true } = {}) {
  const create = vi.fn(async () => ({ rawId, type: 'public-key' }));
  const get = vi.fn(async ({ publicKey }) => {
    const authData = new Uint8Array(37);
    authData[32] = 0x01 | 0x04; // user present + user verified (Face ID/digital)
    return {
      rawId,
      type: 'public-key',
      response: {
        clientDataJSON: new TextEncoder().encode(JSON.stringify({
          type: 'webauthn.get',
          challenge: bufferToBase64Url(publicKey.challenge),
          origin: window.location.origin,
        })),
        authenticatorData: authData.buffer,
      },
    };
  });
  window.PublicKeyCredential = class {
    static async isUserVerifyingPlatformAuthenticatorAvailable() { return available; }
  };
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'credentials', {
    value: { create, get },
    configurable: true,
  });
  return { create, get };
}

// Cenário do clique no botão de biometria, com a sessão ainda restaurando
// (readyUser) ou sem sessão de verdade (readyUser nulo).
async function loadBiometricClickScenario({ readyUser }) {
  vi.resetModules();
  const snackbarMock = vi.fn();
  snackbarMock.clearAll = vi.fn();
  snackbarMock.clearQueue = vi.fn();
  snackbarMock.closeCurrent = vi.fn();
  const authMock = {
    currentUser: null,
    authStateReady: vi.fn(async () => { authMock.currentUser = readyUser; }),
  };
  vi.doMock('@app/bootstrap.js', () => ({ activateRealtimeAfterLogin: vi.fn(async () => {}) }));
  vi.doMock('@app/routes.js', () => ({ renderPage: vi.fn(async () => {}) }));
  vi.doMock('@data/firebase/client.js', () => ({ auth: authMock }));
  vi.doMock('../src/js/auth.js', () => ({
    loginWithGoogle: vi.fn(async () => user),
    processRedirectLogin: vi.fn(async () => null),
    isEmbeddedIOSBrowser: () => false,
  }));
  vi.doMock('../src/js/ui/Snackbar.js', () => ({ Snackbar: snackbarMock }));
  document.body.innerHTML = `
    <div id="login-page"></div><div id="app-content"></div>
    <button id="biometric-login-btn"><span class="btn-login-text"></span></button>
    <p id="biometric-login-hint"></p><button id="btn-entrar"></button>`;
  installWebAuthn();
  const bio = await import('../src/js/biometric-auth.js');
  await bio.registerBiometric(user);
  const authService = await import('../src/features/auth/AuthService.js');
  authService.setupLoginButton();
  const cleanup = () => {
    vi.doUnmock('@app/bootstrap.js');
    vi.doUnmock('@app/routes.js');
    vi.doUnmock('@data/firebase/client.js');
    vi.doUnmock('../src/js/auth.js');
    vi.doUnmock('../src/js/ui/Snackbar.js');
  };
  return { authService, snackbarMock, authMock, cleanup };
}

async function waitForSnackbarCall(snackbarMock) {
  for (let i = 0; i < 100; i += 1) {
    if (snackbarMock.mock.calls.length > 0) return;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error('Snackbar não foi chamado');
}

describe('biometria: desbloqueio local após login Google', () => {
  beforeEach(() => {
    localStorage.clear();
    removeBiometricConfig();
  });

  it('registra Face ID/digital ligado à conta e desbloqueia a mesma conta', async () => {
    const { create, get } = installWebAuthn();
    const config = await registerBiometric(user);
    expect(create).toHaveBeenCalledTimes(1);
    const options = create.mock.calls[0][0].publicKey;
    expect(options.authenticatorSelection.authenticatorAttachment).toBe('platform');
    expect(options.authenticatorSelection.userVerification).toBe('required');
    expect(options.rp.id).toBe(window.location.hostname);
    expect(config.uid).toBe(user.uid);
    expect(isBiometricEnabledFor(user.uid)).toBe(true);
    expect(loadBiometricConfig().credentialId).toBe(bufferToBase64Url(rawId));

    await expect(authenticateBiometric(user)).resolves.toEqual({ success: true, uid: user.uid });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][0].publicKey.userVerification).toBe('required');
  });

  it('sem ativar, o clique responde com orientação (nada de botão morto)', async () => {
    installWebAuthn();
    await expect(authenticateBiometric(user)).rejects.toMatchObject({ code: 'biometria-nao-configurada' });
    expect(biometricErrorMessagePT({ code: 'biometria-nao-configurada' }))
      .toContain('Configurações → Segurança');
  });

  it('sem sessão Google, biometria sozinha não entra e explica', async () => {
    installWebAuthn();
    await registerBiometric(user);
    await expect(authenticateBiometric(null)).rejects.toMatchObject({ code: 'biometria-sem-sessao' });
    expect(biometricErrorMessagePT({ code: 'biometria-sem-sessao' }))
      .toContain('Entre com Google uma vez');
  });

  it('outra conta não desbloqueia com a biometria cadastrada', async () => {
    installWebAuthn();
    await registerBiometric(user);
    await expect(authenticateBiometric({ uid: 'outra-conta' }))
      .rejects.toMatchObject({ code: 'biometria-outra-conta' });
  });

  it('resposta sem verificação do usuário não desbloqueia', async () => {
    const { get } = installWebAuthn();
    await registerBiometric(user);
    get.mockImplementation(async ({ publicKey }) => {
      const authData = new Uint8Array(37);
      authData[32] = 0x01; // presente, mas SEM verificação biométrica
      return {
        rawId,
        response: {
          clientDataJSON: new TextEncoder().encode(JSON.stringify({
            type: 'webauthn.get',
            challenge: bufferToBase64Url(publicKey.challenge),
            origin: window.location.origin,
          })),
          authenticatorData: authData.buffer,
        },
      };
    });
    await expect(authenticateBiometric(user)).rejects.toMatchObject({ code: 'biometria-falhou' });
  });

  it('navegador sem biometria de plataforma é detectado', async () => {
    installWebAuthn({ available: false });
    await expect(biometricSupport()).resolves.toMatchObject({ supported: false });
    await expect(registerBiometric(user)).rejects.toMatchObject({ code: 'biometria-nao-suportada' });
  });

  it('desativar remove a trava deste aparelho', async () => {
    installWebAuthn();
    await registerBiometric(user);
    removeBiometricConfig();
    expect(loadBiometricConfig()).toBeNull();
    expect(isBiometricEnabledFor(user.uid)).toBe(false);
  });

  it('botão do login está ligado, visível e com explicação honesta', () => {
    const html = fs.readFileSync('src/index.html', 'utf8');
    const authService = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    const bio = fs.readFileSync('src/js/biometric-auth.js', 'utf8');
    expect(html).toContain('id="biometric-login-btn"');
    expect(html).toContain('id="biometric-login-hint"');
    expect(html).not.toMatch(/biometric-login-btn[^>]*hidden/);
    expect(authService).toContain('setupBiometricButton');
    expect(authService).toContain('isBiometricLocked');
    expect(settings).toContain('🔐 Segurança');
    expect(settings).toContain('id="biometric-enable"');
    // Sem fachada: nada de usuário simulado nem login inventado.
    expect(bio).not.toContain('simulatedUser');
    expect(bio).not.toContain('biometricLoginSuccess');
  });

  it('trava após 1 minuto de inatividade; toque/rolagem reiniciam a contagem', async () => {
    vi.resetModules();
    const mockUser = { uid: 'uid-igor', email: 'igor@exemplo.com' };
    vi.doMock('@app/bootstrap.js', () => ({ activateRealtimeAfterLogin: vi.fn(async () => {}) }));
    vi.doMock('@data/firebase/client.js', () => ({ auth: { currentUser: mockUser } }));
    vi.doMock('../src/js/auth.js', () => ({
      loginWithGoogle: vi.fn(async () => mockUser),
      processRedirectLogin: vi.fn(async () => null),
      isEmbeddedIOSBrowser: () => false,
    }));
    vi.doMock('../src/js/ui/Snackbar.js', () => ({ Snackbar: vi.fn() }));
    document.body.innerHTML = `
      <div id="login-page"></div><div id="app-content"></div>
      <button id="biometric-login-btn"><span class="btn-login-text"></span></button>
      <p id="biometric-login-hint"></p><button id="btn-entrar"></button>`;
    installWebAuthn();
    const bio = await import('../src/js/biometric-auth.js');
    await bio.registerBiometric(mockUser);
    const authService = await import('../src/features/auth/AuthService.js');
    expect(authService.BIOMETRIC_IDLE_LOCK_MS).toBe(60 * 1000);

    vi.useFakeTimers();
    try {
      authService.setupLoginButton();
      authService.markBiometricUnlocked(mockUser.uid);
      authService.toggleLoginPage(false);
      const loginPage = document.getElementById('login-page');

      // 59s sem tocar: ainda aberto. Toque reinicia a contagem.
      await vi.advanceTimersByTimeAsync(59 * 1000);
      expect(loginPage.style.display).toBe('none');
      document.dispatchEvent(new window.Event('pointerdown'));
      await vi.advanceTimersByTimeAsync(59 * 1000);
      expect(loginPage.style.display).toBe('none');
      // Rolagem também reinicia.
      document.dispatchEvent(new window.Event('scroll'));
      await vi.advanceTimersByTimeAsync(59 * 1000);
      expect(loginPage.style.display).toBe('none');
      // 1 minuto parado: trava pedindo biometria, sem deslogar.
      await vi.advanceTimersByTimeAsync(2 * 1000);
      expect(loginPage.style.display).toBe('flex');
      expect(authService.isBiometricLocked(mockUser)).toBe(true);

      // Sair e voltar depois de 1 minuto: trava de novo.
      authService.markBiometricUnlocked(mockUser.uid);
      authService.toggleLoginPage(false);
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new window.Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(61 * 1000);
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new window.Event('visibilitychange'));
      expect(loginPage.style.display).toBe('flex');

      // Sem biometria ativada, inatividade não trava.
      bio.removeBiometricConfig();
      authService.markBiometricUnlocked(mockUser.uid);
      authService.toggleLoginPage(false);
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
      expect(loginPage.style.display).toBe('none');
    } finally {
      vi.useRealTimers();
      vi.doUnmock('@app/bootstrap.js');
      vi.doUnmock('@data/firebase/client.js');
      vi.doUnmock('../src/js/auth.js');
      vi.doUnmock('../src/js/ui/Snackbar.js');
    }
  });

  it('Configurações → Segurança mostra a trava de 1 minuto', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).toContain('trava após <strong>1 minuto</strong> sem usar');
    expect(settings).toContain('Trava após 1 minuto sem usar o app');
    expect(settings).toContain('Qualquer toque ou rolagem reinicia a contagem');
  });

  it('sessão ainda restaurando no clique: desbloqueia sem aviso de "sem sessão"', async () => {
    const { authService, snackbarMock, cleanup } = await loadBiometricClickScenario({ readyUser: user });
    try {
      document.getElementById('biometric-login-btn').click();
      await waitForSnackbarCall(snackbarMock);
      const messages = snackbarMock.mock.calls.map(([arg]) => arg?.message || '');
      expect(messages.some((m) => m.includes('sessão Google não está ativa'))).toBe(false);
      expect(messages.some((m) => m.includes('Desbloqueado com biometria'))).toBe(true);
      // Ao desbloquear, avisos pendentes são limpos uma única vez.
      expect(snackbarMock.clearAll).toHaveBeenCalledTimes(1);
      authService.markBiometricUnlocked(user.uid);
      expect(snackbarMock.clearAll).toHaveBeenCalledTimes(1);
      expect(document.getElementById('login-page').style.display).toBe('none');
    } finally {
      cleanup();
    }
  });

  it('sem sessão de verdade no clique: a mensagem de "sem sessão" continua', async () => {
    const { snackbarMock, cleanup } = await loadBiometricClickScenario({ readyUser: null });
    try {
      document.getElementById('biometric-login-btn').click();
      await waitForSnackbarCall(snackbarMock);
      const messages = snackbarMock.mock.calls.map(([arg]) => arg?.message || '');
      expect(messages.some((m) => m.includes('sessão Google não está ativa'))).toBe(true);
      expect(snackbarMock.clearAll).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('cache novo da biometria', () => {
    const sw = fs.readFileSync('public/service-worker.js', 'utf8');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
