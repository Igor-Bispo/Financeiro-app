// features/theme/ThemeService.js
// Tema automático seguindo o celular (prefers-color-scheme), com
// escolha manual em Configurações: Automático (padrão) / Claro / Escuro.
// A preferência fica salva no aparelho; no Automático, o app troca
// sozinho quando o celular troca, sem recarregar.
import { eventBus } from '@core/events/eventBus.js';

export const THEME_PREFERENCE_KEY = 'theme-preference';
const VALID = new Set(['auto', 'light', 'dark']);
const THEME_COLORS = { light: '#eef4fb', dark: '#040b1a' };

let mediaQuery = null;
let listening = false;

function systemPrefersDark() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch { return false; }
}

export function getThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_PREFERENCE_KEY);
    return VALID.has(saved) ? saved : 'auto';
  } catch { return 'auto'; }
}

export function resolveTheme(preference = getThemePreference()) {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemPrefersDark() ? 'dark' : 'light';
}

export function getResolvedTheme() {
  return resolveTheme();
}

// Compatibilidade: código antigo pergunta o tema atual (resolvido).
export function getCurrentTheme() {
  return getResolvedTheme();
}

export function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  try {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePreference = getThemePreference();
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    root.style.colorScheme = resolved;
    if (document.body) {
      document.body.classList.remove('theme-light', 'theme-dark');
      document.body.classList.add(`theme-${resolved}`);
    }
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      if (!meta.hasAttribute('media')) meta.setAttribute('content', THEME_COLORS[resolved]);
    });
    try { localStorage.setItem('theme', resolved); } catch {}
  } catch {}
  return resolved;
}

export function applyCurrentTheme() {
  return applyTheme(resolveTheme());
}

export function setThemePreference(preference) {
  const pref = VALID.has(preference) ? preference : 'auto';
  try { localStorage.setItem(THEME_PREFERENCE_KEY, pref); } catch {}
  const resolved = applyTheme(resolveTheme(pref));
  try { eventBus.emit('theme:changed', resolved); } catch {}
  try { window.dispatchEvent(new CustomEvent('theme:changed', { detail: { preference: pref, theme: resolved } })); } catch {}
  updateThemeButtonIcon(resolved);
  return resolved;
}

// Botão antigo de alternar: vira escolha manual oposta ao tema atual.
export function toggleTheme() {
  return setThemePreference(getResolvedTheme() === 'dark' ? 'light' : 'dark');
}

function onSystemChange() {
  if (getThemePreference() !== 'auto') return;
  const resolved = applyCurrentTheme();
  try { eventBus.emit('theme:changed', resolved); } catch {}
  try { window.dispatchEvent(new CustomEvent('theme:changed', { detail: { preference: 'auto', theme: resolved } })); } catch {}
  updateThemeButtonIcon(resolved);
}

export function watchSystemTheme() {
  if (listening) return;
  try {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onSystemChange);
    else if (mediaQuery.addListener) mediaQuery.addListener(onSystemChange);
    window.addEventListener('storage', (e) => {
      if (e.key === THEME_PREFERENCE_KEY) applyCurrentTheme();
    });
    listening = true;
  } catch {}
}

export function setupThemeToggle() {
  watchSystemTheme();
  applyCurrentTheme();
  const button = document.getElementById('theme-toggle-btn');
  if (!button || window.__themeToggleWired) return;
  window.__themeToggleWired = true;
  button.addEventListener('click', () => toggleTheme());
  updateThemeButtonIcon(getResolvedTheme());
}

function updateThemeButtonIcon(theme) {
  try {
    const button = document.getElementById('theme-toggle-btn');
    const icon = button?.querySelector('.theme-icon');
    if (!icon) return;
    icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    icon.setAttribute('title', theme === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro');
  } catch {}
}

export function applyCompactMode() {
  try {
    const isCompact = localStorage.getItem('compactMode') === 'true';
    document.body?.classList.toggle('compact-mode', isCompact);
  } catch {}
}

export function toggleCompactMode() {
  try {
    const next = localStorage.getItem('compactMode') !== 'true';
    localStorage.setItem('compactMode', String(next));
    applyCompactMode();
    eventBus.emit('compactMode:changed', next);
  } catch {}
}

export function getCurrentCompactMode() {
  try { return localStorage.getItem('compactMode') === 'true'; } catch { return false; }
}

export function applyThemeSettings() {
  watchSystemTheme();
  applyCurrentTheme();
  applyCompactMode();
}
