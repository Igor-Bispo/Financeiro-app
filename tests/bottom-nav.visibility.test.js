import { describe, it, expect, beforeEach } from 'vitest';
import { renderBottomNav } from '../src/features/ui/UIService.js';
describe('menu estático: renderBottomNav só marca ativa e remove antiga', () => {
  beforeEach(() => { document.body.innerHTML = '<div id="bottom-nav"></div><nav id="static-bottom-nav"><a href="#/dashboard" data-route="/dashboard">Dash</a><a href="#/settings" data-route="/settings">Conf</a></nav>'; });
  it('marca Configurações e remove barra antiga', () => {
    renderBottomNav('/settings');
    expect(document.getElementById('bottom-nav')).toBeNull();
    expect(document.querySelector('[data-route="/settings"]').classList.contains('active')).toBe(true);
  });
});
