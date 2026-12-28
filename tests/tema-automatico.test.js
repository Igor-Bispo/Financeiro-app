import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';

const css = fs.readFileSync('src/css/styles.css', 'utf8');
const html = fs.readFileSync('src/index.html', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

function mockSystem(dark) {
  const listeners = [];
  const mq = {
    matches: dark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: (ev, fn) => listeners.push(fn),
    removeEventListener: () => {},
  };
  window.matchMedia = vi.fn(() => mq);
  return { mq, listeners };
}

describe('tema automático seguindo o celular', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  it('padrão Automático: claro de dia, escuro à noite', async () => {
    mockSystem(false);
    let theme = await import('../src/features/theme/ThemeService.js');
    expect(theme.getThemePreference()).toBe('auto');
    expect(theme.applyCurrentTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    vi.resetModules(); mockSystem(true);
    theme = await import('../src/features/theme/ThemeService.js');
    expect(theme.applyCurrentTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('reage quando o celular troca, sem recarregar', async () => {
    const { mq, listeners } = mockSystem(false);
    const theme = await import('../src/features/theme/ThemeService.js');
    theme.applyThemeSettings();
    expect(document.documentElement.dataset.theme).toBe('light');
    mq.matches = true;
    listeners.forEach((fn) => fn({ matches: true }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('escolha manual Claro/Escuro salva no aparelho e vence o celular', async () => {
    mockSystem(true);
    const theme = await import('../src/features/theme/ThemeService.js');
    theme.setThemePreference('light');
    expect(localStorage.getItem('theme-preference')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    theme.setThemePreference('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    theme.setThemePreference('auto');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('Configurações tem Automático/Claro/Escuro', () => {
    expect(settings).toContain('data-theme-choice="auto"');
    expect(settings).toContain('data-theme-choice="light"');
    expect(settings).toContain('data-theme-choice="dark"');
    expect(settings).toContain('Automático');
  });

  it('tema claro completo: abas, modais, menu, login e formulários', () => {
    expect(css).toContain('TEMA AUTOMÁTICO CLARO/ESCURO');
    expect(css).toContain('html[data-theme="light"] #static-bottom-nav');
    expect(css).toContain('html[data-theme="light"] #login-page');
    expect(css).toContain('html[data-theme="light"] #app-modal>div');
    expect(css).toContain('html[data-theme="light"] input');
    expect(css).toContain('color-scheme:light');
    expect(html).toContain("localStorage.getItem('theme-preference')");
    expect(html).toContain('prefers-color-scheme: dark');
  });

  it('cache novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
