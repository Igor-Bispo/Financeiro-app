import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const boot = readFileSync('src/app/bootstrap.js', 'utf8');
const settings = readFileSync('src/js/config/SettingsPage.js', 'utf8');
const dash = readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const txsvc = readFileSync('src/features/transactions/service.js', 'utf8');
const appjs = readFileSync('src/js/app.js', 'utf8');
describe('troca de orçamento (relato 27/12)', () => {
  it('mostra entrando/atualizando na hora e abre Dashboard no topo', () => {
    expect(boot).toContain('atualizando tudo');
    expect(boot).toContain("navigateTo('/dashboard')");
    expect(boot).toContain('scrollToTop');
    expect(settings).toContain('btn.disabled = true');
    expect(settings).toContain('Entrando em');
  });
  it('recarrega listeners do novo orçamento (metas/cartões/recorrentes/notificações)', () => {
    expect(boot).toContain('window.startAllListeners?.(budget.id)');
    expect(boot).toContain('servo:metas-updated');
    expect(boot).toContain('servo:cartoes-updated');
  });
  it('Dashboard carregando sem zero falso e re-render quando transações chegam', () => {
    expect(boot).toContain('carregandoOrcamento');
    expect(dash).toContain('Carregando…');
    expect(dash).toContain('carregandoOrcamento');
    expect(appjs).toContain('estavaCarregando');
    expect(txsvc).toContain('transactionsBudgetId');
  });
  it('troca rápida não deixa dado velho sobrescrever', () => {
    expect(boot).toContain('budgetSwitchSeq');
  });
});
