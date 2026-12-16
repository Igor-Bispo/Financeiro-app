// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Firebase deps to avoid real imports
vi.mock('../src/js/firebase.js', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), setDoc: vi.fn(), updateDoc: vi.fn(), deleteDoc: vi.fn(),
  collection: vi.fn(), query: vi.fn(), where: vi.fn(), getDocs: vi.fn(async () => ({ docs: [] })),
}));

// Mock PeriodIndicator used inside renderSettings
vi.mock('../src/ui/PeriodIndicator.js', () => ({
  createPeriodIndicator: () => {
    const span = document.createElement('span');
    span.textContent = 'period';
    return span;
  },
}));

// Provide stubs BEFORE importing the module so its shim doesn’t override
// and also to avoid any Firestore usage inside those shims
window.loadBudgetInvitations = async () => [];
window.loadSentBudgetInvitations = async () => [];

// Snackbar noop
window.Snackbar = () => {};

// Import the real Settings module (not the shim)
import { renderSettings } from '../src/js/config/SettingsPage.js';

describe('SettingsPage buttons visibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app-content"></div>';
  // Reset render throttle between tests
  window.__lastSettingsRender = 0;
  });

  it('shows one clear leave-budget button, no duplicate Sair/Excluir', async () => {
    const me = 'user-1';
    window.appState = {
      currentUser: { uid: me, email: 'me@x.com' },
      budgets: [
        { id: 'owned-1', nome: 'Meu', userId: me, isOwner: true },
        { id: 'shared-1', nome: 'Compartilhado', userId: 'other', isOwner: false },
      ],
      currentBudget: { id: 'owned-1', nome: 'Meu', userId: me, isOwner: true },
    };

    await renderSettings();
    expect(document.querySelectorAll('#sharing-leave').length).toBe(1);
    expect(document.querySelectorAll('.leave-button,.delete-button').length).toBe(0);
    expect(document.querySelectorAll('#btn-logout').length).toBe(1);
  });

  it('has no ghost Excluir button in settings', async () => {
    const me = 'user-2';
    window.appState = {
      currentUser: { uid: me, email: 'me2@x.com' },
      budgets: [
        { id: 'mine-1', nome: 'Orçamento A', userId: me, isOwner: true },
        { id: 'mine-2', nome: 'Orçamento B', userId: me, isOwner: true },
      ],
      currentBudget: { id: 'mine-1', nome: 'Orçamento A', userId: me, isOwner: true },
    };

    await renderSettings();
    expect(document.querySelectorAll('.delete-button').length).toBe(0);
    expect(document.body.textContent).not.toMatch(/Tema escuro/); expect(document.querySelector('#biometric-enable')).toBeTruthy();
  });
});
