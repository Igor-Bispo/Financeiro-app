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

  it('cache novo da biometria', () => {
    const sw = fs.readFileSync('public/service-worker.js', 'utf8');
    expect(sw).toContain('v6.7.0-20261216-biometria');
  });
});
