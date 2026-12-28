import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const html = fs.readFileSync('src/index.html', 'utf8');
const auth = fs.readFileSync('src/features/auth/AuthService.js', 'utf8');

describe('login sem flash, sem brilho sobre botão, biometria estável', () => {
  it('sem animação de entrada que esconde o card (área vazia)', () => {
    expect(html).not.toContain('heroUp');
  });
  it('brilho sheen desligado: não cobre botão nem texto', () => {
    expect(html).not.toContain('heroSheen');
    expect(html).toContain('#login-page .hero-card::after{content:none;display:none}');
  });
  it('hint inicial da biometria = texto final sem login (não muda)', () => {
    const texto = 'Primeiro entre com Google. Depois ative o Face ID/digital em Configurações → Segurança.';
    expect(html).toContain(texto);
    expect(auth).toContain(texto);
  });
  it('suporte à biometria conferido antes de escrever rótulo/hint', () => {
    const trecho = auth.slice(auth.indexOf('refreshBiometricButton'));
    expect(trecho.indexOf('await biometricSupport()')).toBeLessThan(trecho.indexOf('hint.textContent = text'));
  });
});
