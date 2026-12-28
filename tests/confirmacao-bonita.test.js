import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { showConfirmationModal, showMessageModal } from '../src/features/ui/confirmModal.js';

const css = fs.readFileSync('src/css/styles.css', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

describe('confirmação bonita do Servo Finanças (sem confirm/alert nativos)', () => {
  it('nenhum confirm()/alert() nativo resta no código do app', () => {
    const native = /(?<![\w$.])(confirm|alert)\s*\(/;
    const offenders = jsFiles('src').filter((file) => {
      const code = fs.readFileSync(file, 'utf8')
        .replace(/\/\/.*$/gm, '')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      return native.test(code) || /window\.(confirm|alert)\s*\(/.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it('modal mostra título, consequência e botão com nome da ação (nunca OK/site)', async () => {
    const onConfirm = vi.fn();
    const promise = showConfirmationModal({
      title: 'Sair do orçamento "Casa"?',
      message: 'Você perde o acesso. Para voltar, precisará de convite ou do ID.',
      confirmText: 'Sair do orçamento',
      variant: 'danger',
      onConfirm,
    });
    const card = document.querySelector('.servo-confirm-card');
    expect(card).toBeTruthy();
    expect(card.getAttribute('role')).toBe('alertdialog');
    expect(card.textContent).toContain('Sair do orçamento "Casa"?');
    expect(card.textContent).toContain('Você perde o acesso');
    expect(card.textContent).not.toContain('web.app');
    const buttons = [...card.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(buttons).toEqual(['Cancelar', 'Sair do orçamento']);
    expect(buttons).not.toContain('OK');
    // Foco inicial seguro no Cancelar
    expect(document.activeElement.textContent.trim()).toBe('Cancelar');
    card.querySelector('[data-servo-confirm-btn]').click();
    await expect(promise).resolves.toBe(true);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.servo-confirm-overlay')).toBeNull();
  });

  it('cancelar não executa a ação destrutiva', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const promise = showConfirmationModal({
      title: 'Excluir "Mercado"?',
      message: 'Esta ação não pode ser desfeita.',
      confirmText: 'Excluir transação',
      variant: 'danger',
      onConfirm,
      onCancel,
    });
    document.querySelector('[data-servo-cancel]').click();
    await expect(promise).resolves.toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('aviso substitui alert com botão Entendi', async () => {
    const promise = showMessageModal({ title: 'Exportação', variant: 'error', message: 'Nenhum dado para exportar.' });
    const card = document.querySelector('.servo-confirm-card');
    expect(card.textContent).toContain('Nenhum dado para exportar.');
    expect([...card.querySelectorAll('button')].map((b) => b.textContent.trim())).toEqual(['Entendi']);
    card.querySelector('[data-servo-confirm-btn]').click();
    await promise;
    expect(document.querySelector('.servo-confirm-overlay')).toBeNull();
  });

  it('Configurações nomeia sair da conta e sair do orçamento', () => {
    expect(settings).toContain("title: 'Sair da conta?'");
    expect(settings).toContain("confirmText: 'Sair da conta'");
    expect(settings).toContain('confirmText: `Sair de "${budgetName(budget)}"`');
    expect(settings).not.toContain('showConfirmationModal({ onConfirm })');
  });

  it('visual claro e escuro e cache novo', () => {
    expect(css).toContain('MODAL DE CONFIRMAÇÃO SERVO FINANÇAS');
    expect(css).toContain('html[data-theme="dark"] .servo-confirm-card');
    expect(css).toContain('html[data-theme="light"] .servo-confirm-card');
    expect(css).toContain('.servo-confirm-btn--danger');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
