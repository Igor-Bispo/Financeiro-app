import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { renderPendingInvitationBanner, invitationText } from '../src/features/budgets/invitationBanner.js';
import { renderNotificationCard } from '../src/features/notifications/ui/renderCard.js';

const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const bootstrap = fs.readFileSync('src/app/bootstrap.js', 'utf8');
const sharing = fs.readFileSync('src/features/budgets/sharing.js', 'utf8');
const banner = fs.readFileSync('src/features/budgets/invitationBanner.js', 'utf8');
const css = fs.readFileSync('src/css/styles.css', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const repo = fs.readFileSync('src/data/repositories/notificationsRepo.js', 'utf8');
const controller = fs.readFileSync('src/features/notifications/notificationsController.js', 'utf8');
const page = fs.readFileSync('src/features/notifications/NotificationsPage.js', 'utf8');
const inv = { id: 'i1', budgetId: 'b1', budgetName: 'Casa', invitedByUserName: 'Igor Bispo', invitedByUserEmail: 'igor@exemplo.com' };

describe('convite de orçamento fácil de aceitar', () => {
  it('banner ao entrar mostra orçamento, quem convidou e Aceitar/Recusar', async () => {
    const onAccept = vi.fn(async () => {});
    const el = renderPendingInvitationBanner([inv], { onAccept, onDecline: vi.fn() });
    expect(el.textContent).toContain('Igor Bispo convidou você para o orçamento "Casa"');
    expect(el.textContent).toContain('Aceitar e entrar');
    expect(el.textContent).toContain('Recusar');
    el.querySelector('.pending-invitation-accept').click();
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalledWith(inv));
    el.remove();
  });

  it('sem nome usa o e-mail de quem convidou', () => {
    expect(invitationText({ budgetName: 'Empresa', invitedByUserEmail: 'a@b.com' }))
      .toBe('a@b.com convidou você para o orçamento "Empresa".');
  });

  it('entrada e pós-login verificam convites; aceitar entra no orçamento', () => {
    expect(bootstrap.match(/showPendingInvitations\(user\)/g)).toHaveLength(3);
    expect(banner).toContain('listReceivedInvitations(user)');
    expect(banner).toContain('acceptInvitation(inv.id, user)');
    expect(banner).toContain('setCurrentBudgetGlobal(joined)');
    expect(sharing).toContain('invitedByUserName: user.displayName');
  });

  it('Configurações destaca Convites recebidos no topo de Orçamentos', () => {
    expect(settings.indexOf('📩 Convites recebidos')).toBeLessThan(settings.indexOf('id="budgets-list"'));
    expect(settings).toContain('convidou você. Toque em Aceitar');
    expect(settings).toContain("accept.textContent = 'Aceitar e entrar'");
  });

  it('convidar explica onde a outra pessoa aceita', () => {
    expect(settings).toContain('Logo ao entrar, aparece um aviso na tela com “Aceitar e entrar”');
    expect(settings).toContain('Configurações → Orçamentos → Convites recebidos');
    expect(settings).toContain('entrar com esse mesmo e-mail do Google');
  });

  it('convite gera notificação no feed, contador e aviso com caminho para aceitar', () => {
    expect(sharing).toContain("type: 'budget_invitation'");
    expect(sharing).toContain('recipientEmailLower: emailLower');
    expect(sharing).toContain('ensureInvitationNotification');
    expect(repo).toContain("where('recipientEmailLower', '==', emailLower)");
    expect(controller).toContain("n.type === 'budget_invitation'");
    expect(controller).toContain("label: isInvite ? 'Aceitar' : 'Ver'");
    expect(controller).toContain('updateNotificationBadge(items)');
    expect(page).toContain("'budget_invitation'");
    expect(page).toContain("window.location.hash = '#/settings'");
    const card = renderNotificationCard({ id: 'n1', type: 'budget_invitation', budgetName: 'Casa', senderName: 'Igor Bispo', message: 'Igor Bispo convidou você.', read: false });
    expect(card).toContain('Convite de Orçamento');
    expect(card).toContain('Aceitar convite');
  });

  it('banner acima do menu, abaixo de login/modal, e cache novo', () => {
    expect(css).toContain('#pending-invitation-banner');
    expect(css).toContain('z-index:9200!important');
    expect(css).toContain('.received-invitation-accept');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
