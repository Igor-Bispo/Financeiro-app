// @vitest-environment jsdom
// 2026-12-26: aviso "Aplicação carregada" aparecia antes do login e
// demorava a sumir (foco automático no fechar cancelava o timer).
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { Snackbar } from '../src/js/ui/Snackbar.js';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

describe('avisos curtos e silenciosos antes do login', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    Snackbar.clearAll();
    Snackbar.configure({ defaultDuration: 1800, cooldownMs: 0 });
  });

  it('eventConfig não mostra toast de aplicação carregada nem de login/logout', () => {
    const src = readFileSync('src/core/events/eventConfig.js', 'utf8');
    expect(src).not.toMatch(/showSnackbar\('Aplicação carregada'/);
    expect(src).not.toMatch(/showSnackbar\('Login realizado/);
    expect(src).not.toMatch(/showSnackbar\('Logout realizado'/);
  });

  it('sucesso/info não aparece com a tela de login visível; erro aparece', async () => {
    document.body.innerHTML = '<div id="login-page"></div>';
    Snackbar.show('Aplicação carregada', 'success');
    Snackbar.show('Qualquer info', 'info');
    await delay(30);
    expect(document.querySelector('[data-snackbar="1"]')).toBeNull();

    Snackbar.show('Erro de login', 'error', 50);
    await delay(30);
    const el = document.querySelector('[data-snackbar="1"]');
    expect(el).toBeTruthy();
    expect(el.textContent).toMatch(/Erro de login/);
  });

  it('aviso com botão aparece mesmo antes do login (Tentar de novo)', async () => {
    document.body.innerHTML = '<div id="login-page"></div>';
    Snackbar.show('Falhou', 'error', 5000, { label: 'Tentar de novo', onClick: () => {} });
    await delay(30);
    expect(document.querySelector('.snackbar-action')).toBeTruthy();
  });

  it('depois do login (login-page hidden) o sucesso volta a aparecer e some sozinho', async () => {
    document.body.innerHTML = '<div id="login-page" class="hidden"></div>';
    Snackbar.show('Transação adicionada com sucesso', 'success', 60);
    await delay(30);
    expect(document.querySelector('[data-snackbar="1"]')).toBeTruthy();
    await delay(400);
    expect(document.querySelector('[data-snackbar="1"]')).toBeNull();
  });

  it('não rouba o foco para o botão de fechar (timer não congela)', async () => {
    Snackbar.show('Oi', 'success', 5000);
    await delay(60);
    const close = document.querySelector('.snackbar-close');
    expect(close).toBeTruthy();
    expect(document.activeElement).not.toBe(close);
  });
});
