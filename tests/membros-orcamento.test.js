import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  assertCanRemoveMember, buildBudgetMembers, identitiesFromInvitations,
  identitiesFromNotifications, mergeMemberIdentities,
} from '../src/features/budgets/members.js';
import { renderSettings } from '../src/js/config/SettingsPage.js';

const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const sharing = fs.readFileSync('src/features/budgets/sharing.js', 'utf8');
const css = fs.readFileSync('src/css/styles.css', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

const igor = { uid: 'igor', displayName: 'Igor Bispo', email: 'igor@exemplo.com' };
const casa = {
  id: 'b1', nome: 'Casa', userId: 'igor', criadoPor: 'igor',
  usuariosPermitidos: ['igor', 'maria-uid-123', 'joao-uid-456'],
  membros: ['maria-uid-123', 'legado-uid-789'],
};

describe('membros do orçamento em Configurações', () => {
  it('lista dono identificado, você e demais membros sem duplicar', () => {
    const members = buildBudgetMembers(casa, igor, [
      { uid: 'maria-uid-123', email: 'maria@exemplo.com' },
    ]);
    expect(members.map((m) => m.uid)).toEqual(
      ['igor', 'maria-uid-123', 'joao-uid-456', 'legado-uid-789']);
    expect(members[0]).toMatchObject({
      label: 'Igor Bispo', detail: 'igor@exemplo.com',
      isOwner: true, isCurrentUser: true, canRemove: false,
    });
    expect(members.find((m) => m.uid === 'maria-uid-123')).toMatchObject({
      label: 'maria@exemplo.com', canRemove: true, legacyOnly: false,
    });
    expect(members.find((m) => m.uid === 'legado-uid-789')).toMatchObject({
      label: 'Membro', detail: 'Conta legado-u…', canRemove: true, legacyOnly: true,
    });
  });

  it('nome vem da notificação recebida e e-mail do convite aceito', () => {
    const identities = mergeMemberIdentities(
      identitiesFromInvitations([{
        budgetId: 'b1', status: 'accepted', invitedUserId: 'maria-uid-123',
        invitedUserEmail: 'maria@exemplo.com', invitedByUserId: 'igor',
        invitedByUserName: 'Igor Bispo', invitedByUserEmail: 'igor@exemplo.com',
      }, {
        budgetId: 'b1', status: 'pending', invitedUserId: 'joao-uid-456',
        invitedUserEmail: 'nao@exemplo.com',
      }], 'b1'),
      identitiesFromNotifications([{
        budgetId: 'b1', senderUid: 'maria-uid-123', senderName: 'Maria Silva',
      }, {
        budgetId: 'outro', senderUid: 'joao-uid-456', senderName: 'João',
      }], 'b1'),
    );
    const maria = buildBudgetMembers(casa, igor, identities)
      .find((m) => m.uid === 'maria-uid-123');
    expect(maria).toMatchObject({ label: 'Maria Silva', detail: 'maria@exemplo.com' });
    const joao = buildBudgetMembers(casa, igor, identities)
      .find((m) => m.uid === 'joao-uid-456');
    expect(joao.email).toBe('');
    expect(joao.name).toBe('');
  });

  it('só o dono remove; nunca o dono nem a si mesmo', () => {
    expect(assertCanRemoveMember(casa, 'maria-uid-123', igor)).toBe(true);
    expect(() => assertCanRemoveMember(casa, 'igor', igor))
      .toThrow('Você não pode remover a si mesmo');
    expect(() => assertCanRemoveMember(casa, 'igor',
      { uid: 'maria-uid-123', email: 'maria@exemplo.com' }))
      .toThrow('Só o dono do orçamento pode remover pessoas');
    const outroDono = { ...casa, criadoPor: 'fundador' };
    expect(() => assertCanRemoveMember(outroDono, 'fundador', igor))
      .toThrow('O dono do orçamento não pode ser removido');
    expect(() => assertCanRemoveMember(casa, 'estranho', igor))
      .toThrow('já não está neste orçamento');
    const maria = { uid: 'maria-uid-123', email: 'maria@exemplo.com' };
    expect(buildBudgetMembers(casa, maria).every((m) => !m.canRemove)).toBe(true);
    expect(buildBudgetMembers(casa, maria)[0]).toMatchObject({ isOwner: true, label: 'Membro' });
  });

  it('tela mostra compartilhado com, dono, você e Remover só para o dono', () => {
    document.body.innerHTML = '<div id="app-content"></div>';
    window.appState = {
      currentUser: igor,
      budgets: [casa],
      currentBudget: casa,
    };
    renderSettings();
    const section = document.querySelector('.budget-members');
    expect(section).toBeTruthy();
    expect(section.textContent).toContain('Compartilhado com (4 pessoas)');
    expect(section.textContent).toContain('Igor Bispo');
    expect(section.textContent).toContain('Dono');
    expect(section.textContent).toContain('Você');
    expect(section.textContent).toContain('Você é o dono: pode remover');
    const removes = section.querySelectorAll('.budget-member-remove');
    expect(removes).toHaveLength(3);
    expect([...removes].every((b) => b.textContent === 'Remover')).toBe(true);
  });

  it('remover pede confirmação bonita e cancelar não remove', async () => {
    document.body.innerHTML = '<div id="app-content"></div>';
    window.appState = { currentUser: igor, budgets: [casa], currentBudget: casa };
    renderSettings();
    document.querySelector('.budget-member-remove').click();
    const modal = document.querySelector('.servo-confirm-card');
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('perde o acesso a "Casa"');
    expect(modal.textContent).toContain('para de receber as notificações');
    expect(modal.textContent).toContain('pode entrar de novo pelo ID');
    expect(modal.textContent).toContain('Remover pessoa');
    document.querySelector('[data-servo-cancel]').click();
    await Promise.resolve();
    expect(document.querySelectorAll('.budget-member-row')).toHaveLength(4);
  });

  it('serviço confere orçamento fresco e limpa listas sem ler perfil alheio', () => {
    expect(sharing).toContain('export async function loadBudgetMembers');
    expect(sharing).toContain('export async function removeBudgetMember');
    expect(sharing).toContain("where('invitedByUserId', '==', user.uid)");
    expect(sharing).toContain("where('recipientUid', '==', user.uid)");
    expect(sharing).toContain('assertCanRemoveMember(fresh, memberUid, user)');
    expect(sharing).toContain('payload.usuariosPermitidos = arrayRemove(memberUid)');
    expect(sharing).toContain('payload.membros = arrayRemove(memberUid)');
    expect(sharing).not.toContain("collection(db, 'users')");
    expect(settings).toContain('Compartilhado com');
    expect(settings).toContain('Só o dono do orçamento pode remover pessoas.');
    expect(css).toContain('.budget-member-remove');
    expect(css).toContain('html[data-theme="dark"] .settings-card .budget-member-remove');
    expect(sw).toContain('v6.20.0-20261217-membros-orcamento');
  });
});
