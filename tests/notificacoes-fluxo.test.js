// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { getNotificationRecipients } from '../src/features/notifications/NotificationService.js';
import { __makeToastMessageForTest as makeToast, updateNotificationBadge } from '../src/features/notifications/notificationsController.js';

const read = (p) => fs.readFileSync(p, 'utf8');

describe('fluxo de notificações entre membros', () => {
  it('outra pessoa recebe: membros + dono userId, sem o autor, sem duplicar', () => {
    const budget = { usuariosPermitidos: ['autor', 'maria'], userId: 'dono', criadoPor: 'dono', membros: ['maria', 'joao'] };
    expect(getNotificationRecipients(budget, 'autor').sort()).toEqual(['dono', 'joao', 'maria']);
  });
  it('dono recebe quando membro adiciona, mesmo se dono fora de usuariosPermitidos', () => {
    expect(getNotificationRecipients({ usuariosPermitidos: ['maria'], userId: 'dono' }, 'maria')).toEqual(['dono']);
  });
  it('orçamento só do autor não gera notificação para si', () => {
    expect(getNotificationRecipients({ usuariosPermitidos: ['autor'], userId: 'autor' }, 'autor')).toEqual([]);
  });
  it('toast diz quem fez, descrição e valor em R$', () => {
    const msg = makeToast({ type: 'new_transaction', senderName: 'Maria', transactionDescricao: 'Mercado', transactionValor: 150.5, budgetName: 'Casa' });
    expect(msg).toContain('Maria adicionou');
    expect(msg).toContain('Mercado');
    expect(msg).toMatch(/R\$\s?150,50/);
  });
  it('badge do menu atualiza e some ao ler tudo', () => {
    document.body.innerHTML = '<nav id="static-bottom-nav"><a data-route="/notifications"><span class="notification-badge" style="display:none">0</span></a></nav>';
    expect(updateNotificationBadge([{ read: false }, { read: false }, { read: true }])).toBe(2);
    const badge = document.querySelector('.notification-badge');
    expect(badge.textContent).toBe('2');
    expect(badge.style.display).toBe('flex');
    updateNotificationBadge([{ read: true }]);
    expect(badge.style.display).toBe('none');
  });
  it('listener inicia no login e aba compacta sem botões de teste', () => {
    const boot = read('src/app/bootstrap.js');
    expect(boot.match(/startNotificationsFor\(user\.uid, user\.email\)/g)?.length).toBeGreaterThanOrEqual(2);
    const page = read('src/features/notifications/NotificationsPage.js');
    expect(page).not.toContain('Teste →');
    expect(page).toContain('notif-summary-grid');
    const css = read('src/css/styles.css');
    expect(css).toContain('NOTIFICACOES COMPACTO');
    expect(css).toContain('grid-template-columns:repeat(4');
    const sw = read('public/service-worker.js');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
    const svc = read('src/features/transactions/service.js');
    expect(svc).toContain('sendTransactionNotification');
    expect(svc).toContain('sendTransactionUpdatedNotification');
    expect(svc).toContain('sendTransactionDeletedNotification');
  });
});
