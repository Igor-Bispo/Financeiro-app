import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderBottomNav } from '../src/features/ui/UIService.js';

describe('barra inferior sempre visível', () => {
  beforeEach(() => { document.body.innerHTML = '<div class="app-container"><div id="bottom-nav" class="bottom-nav-container" style="display:none;transform:translateY(100%)"></div></div>'; });
  it('move para o body, limpa esconderijo e monta 7 abas com Configurações', async () => {
    renderBottomNav('/settings');
    await vi.waitFor(() => expect(document.querySelectorAll('#bottom-nav .nav-btn')).toHaveLength(7));
    const nav = document.getElementById('bottom-nav');
    expect(nav.parentElement).toBe(document.body);
    expect(nav.style.display).toBe('');
    expect(nav.style.transform).toBe('');
    expect(nav.querySelector('[data-route="/settings"]')).toBeTruthy();
    expect(nav.querySelector('[data-route="/settings"]').classList.contains('active')).toBe(true);
  });
});
