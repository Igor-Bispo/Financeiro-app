import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { showInputModal } from '../src/features/ui/confirmModal.js';

const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const service = fs.readFileSync('src/features/budgets/service.js', 'utf8');
const css = fs.readFileSync('src/css/styles.css', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('orçamentos com nome, ID e troca', () => {
  it('lista todos com nome, ID visível e marca o ativo', () => {
    expect(settings).toContain('id="budgets-list"');
    expect(settings).toContain('loadUserBudgets');
    expect(settings).toContain('✅ Ativo');
    expect(settings).toContain('ID: ${budget.id}');
    expect(settings).toContain('Você está em:');
  });

  it('criar com nome gera ID, avisa que ID sozinho não entra e entra nele', () => {
    expect(settings).toContain('id="budget-create"');
    expect(settings).toContain('createNamedBudget');
    expect(service).toContain('export async function createNamedBudget');
    expect(service).toContain('usuariosPermitidos: [user.uid]');
    expect(settings).toContain('O ID sozinho não entra');
  });

  it('trocar sem sair da conta recarrega o app no outro orçamento', () => {
    expect(settings).toContain('setCurrentBudgetGlobal(budget)');
    expect(settings).toContain('Entrar em "${budgetName(budget)}"');
  });

  it('renomear e sair mostram o nome do orçamento', () => {
    expect(service).toContain('export async function renameBudget');
    expect(settings).toContain('Renomear orçamento');
    expect(settings).toContain('Sair de "${budgetName(budget)}"?');
    expect(settings).toContain('sharing-leave');
  });

  it('compartilhar copia ID com aviso e pedir acesso pelo ID continua', () => {
    expect(settings).toContain('só entra depois que o dono aprovar');
    expect(settings).toContain('requestBudgetAccessById');
    expect(settings).toContain('inviteToBudget');
  });

  it('modal de nome bonito retorna o texto digitado e cancela com null', async () => {
    const promise = showInputModal({ title: 'Novo orçamento', confirmText: 'Criar orçamento' });
    const input = document.querySelector('.servo-input-field');
    expect(input).toBeTruthy();
    input.value = '  Casa  ';
    document.querySelector('[data-servo-confirm-btn]').click();
    await expect(promise).resolves.toBe('Casa');

    const cancelled = showInputModal({ title: 'Renomear orçamento' });
    document.querySelector('[data-servo-cancel]').click();
    await expect(cancelled).resolves.toBeNull();
  });

  it('visual da lista nos dois temas e cache novo', () => {
    expect(css).toContain('.budget-row--active');
    expect(css).toContain('html[data-theme="dark"] .budget-row');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
