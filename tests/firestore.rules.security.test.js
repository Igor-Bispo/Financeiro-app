// @vitest-environment node
process.env.SKIP_JSDOM_GLOBAL_SETUP = '1';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';

const EMULATOR_AVAILABLE = !!process.env.FIRESTORE_EMULATOR_HOST;
if (!EMULATOR_AVAILABLE) {
  describe.skip('Firestore security rules (skipped - FIRESTORE_EMULATOR_HOST not set)', () => {
    it('skipped', () => {});
    it('reset do zero: so dono apaga dados dos outros e marca reset; membro apaga o proprio', async () => {
      // Membro nao zera: categoria/recorrente do dono e marcador de reset negados.
      await assertFails(ctx('member').collection('categories').doc('cat1').delete());
      await assertFails(ctx('member').collection('recorrentes').doc('rec1').delete());
      await assertFails(ctx('member').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'member', updatedAt: new Date()
      }));
      // Membro continua apagando o lancamento que ele criou.
      await assertSucceeds(ctx('member').collection('transactions').doc('tx1').delete());
      // Dono reseta: apaga categoria/recorrente e marca, orcamento fica.
      await assertSucceeds(ctx('owner').collection('categories').doc('cat1').delete());
      await assertSucceeds(ctx('owner').collection('recorrentes').doc('rec1').delete());
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'owner', updatedAt: new Date()
      }));
      await assertSucceeds(ctx('member').collection('budgets').doc('b1').get());
    });

  });
}

let testEnv;
const ctx = (uid, email = `${uid}@example.com`) =>
  testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await db.collection('budgets').doc('b1').set({
      nome: 'Casa', userId: 'owner', criadoPor: 'owner',
      usuariosPermitidos: ['owner', 'member'],
      convidadosPendentes: ['invitee@example.com', 'decline@example.com'],
      convitesEmailsLower: ['invitee@example.com', 'decline@example.com']
    });
    await db.collection('budgets').doc('b2').set({
      nome: 'Outro', userId: 'other', criadoPor: 'other', usuariosPermitidos: ['other']
    });
    await db.collection('transactions').doc('tx1').set({ budgetId: 'b1', userId: 'member', valor: 10 });
    await db.collection('transactions').doc('legacy1').set({ userId: 'owner', valor: 20 });
    await db.collection('categories').doc('cat1').set({ budgetId: 'b1', userId: 'owner', nome: 'Mercado' });
    await db.collection('recorrentes').doc('rec1').set({ budgetId: 'b1', userId: 'owner', descricao: 'Aluguel' });
    await db.collection('budgetInvitations').doc('inv1').set({
      budgetId: 'b1', invitedUserId: null, invitedUserEmail: 'Invitee@Example.com',
      invitedUserEmailLower: 'invitee@example.com', invitedByUserId: 'owner', status: 'pending'
    });
    await db.collection('budgetInvitations').doc('inv2').set({
      budgetId: 'b1', invitedUserId: 'decline', invitedUserEmailLower: 'decline@example.com',
      invitedByUserId: 'member', status: 'pending'
    });
    await db.collection('notifications').doc('n1').set({
      budgetId: 'b1', senderUid: 'member', recipientUid: 'owner', message: 'Oi'
    });
    await db.collection('users').doc('owner').set({ email: 'owner@example.com', displayName: 'Owner' });
    await db.collection('logAplicacoes').doc('log1').set({ userId: 'owner', mesAno: '2026-12' });
    it('reset do zero: so dono apaga dados dos outros e marca reset; membro apaga o proprio', async () => {
      // Membro nao zera: categoria/recorrente do dono e marcador de reset negados.
      await assertFails(ctx('member').collection('categories').doc('cat1').delete());
      await assertFails(ctx('member').collection('recorrentes').doc('rec1').delete());
      await assertFails(ctx('member').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'member', updatedAt: new Date()
      }));
      // Membro continua apagando o lancamento que ele criou.
      await assertSucceeds(ctx('member').collection('transactions').doc('tx1').delete());
      // Dono reseta: apaga categoria/recorrente e marca, orcamento fica.
      await assertSucceeds(ctx('owner').collection('categories').doc('cat1').delete());
      await assertSucceeds(ctx('owner').collection('recorrentes').doc('rec1').delete());
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'owner', updatedAt: new Date()
      }));
      await assertSucceeds(ctx('member').collection('budgets').doc('b1').get());
    });

  });
}

if (EMULATOR_AVAILABLE) {
  describe('Firestore Fase 0 closed rules', () => {
    beforeAll(async () => {
      // Com `firebase emulators:exec`, o emulador já carrega firestore.rules
      // do firebase.json. FIRESTORE_RULES_PRELOADED=1 evita recarregar via
      // endpoint :securityRules (que falha com "http2 exception" neste ambiente).
      const firestore = { host: '127.0.0.1', port: 8080 };
      if (process.env.FIRESTORE_RULES_PRELOADED !== '1') {
        firestore.rules = readFileSync('firestore.rules', 'utf8');
      }
      testEnv = await initializeTestEnvironment({
        projectId: 'demo-financeiro-fase0',
        firestore
      });
    });
    beforeEach(async () => {
      // clearFirestore usa endpoint HTTP do emulador; neste ambiente ele
      // responde 500 "http2 exception". Re-semear sobrescreve os docs fixos.
      try { await testEnv.clearFirestore(); } catch { /* segue com re-seed */ }
      await seed();
    });
    afterAll(async () => { await testEnv?.cleanup(); });

    it('owner and member can read budget data; stranger cannot list or read transactions', async () => {
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').get());
      await assertSucceeds(ctx('member').collection('transactions').where('budgetId', '==', 'b1').get());
      await assertSucceeds(ctx('member').collection('categories').where('budgetId', '==', 'b1').get());
      await assertSucceeds(ctx('member').collection('recorrentes').where('budgetId', '==', 'b1').get());
      await assertFails(ctx('stranger').collection('budgets').get());
      await assertFails(ctx('stranger').collection('transactions').where('budgetId', '==', 'b1').get());
      await assertFails(ctx('stranger').collection('transactions').doc('tx1').get());
    });

    it('exact budget list queries used by app succeed for owner/member', async () => {
      await assertSucceeds(ctx('owner').collection('budgets').where('userId', '==', 'owner').get());
      await assertSucceeds(ctx('member').collection('budgets').where('usuariosPermitidos', 'array-contains', 'member').get());
    });

    it('ID alone does not enter: request, owner approval, removed cannot return alone', async () => {
      const db = ctx('joiner');
      // Estranho com o ID nao le o orcamento nem se adiciona.
      await assertFails(db.collection('budgets').doc('b1').get());
      await assertFails(db.collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner', 'member', 'joiner'], updatedAt: new Date()
      }));
      await assertFails(db.collection('transactions').where('budgetId', '==', 'b1').get());
      // Pedido deterministico do proprio solicitante.
      await assertFails(db.collection('budgetAccessRequests').doc('b1_outro').set({
        budgetId: 'b1', requesterUid: 'joiner', requesterEmail: 'joiner@example.com',
        requesterEmailLower: 'joiner@example.com', requesterName: 'Joiner',
        status: 'pending', createdAt: new Date(), updatedAt: new Date()
      }));
      await assertSucceeds(db.collection('budgetAccessRequests').doc('b1_joiner').set({
        budgetId: 'b1', requesterUid: 'joiner', requesterEmail: 'joiner@example.com',
        requesterEmailLower: 'joiner@example.com', requesterName: 'Joiner',
        status: 'pending', createdAt: new Date(), updatedAt: new Date()
      }));
      // Pedido pendente nao libera nada; membro comum nao decide.
      await assertFails(db.collection('transactions').where('budgetId', '==', 'b1').get());
      await assertFails(ctx('member').collection('budgetAccessRequests')
        .where('budgetId', '==', 'b1').where('status', '==', 'pending').get());
      await assertSucceeds(ctx('owner').collection('budgetAccessRequests')
        .where('budgetId', '==', 'b1').where('status', '==', 'pending').get());
      // Dono aprova: adiciona membro e marca o pedido.
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner', 'member', 'joiner'], updatedAt: new Date()
      }));
      await assertSucceeds(ctx('owner').collection('budgetAccessRequests').doc('b1_joiner').update({
        status: 'approved', decidedByUid: 'owner', decidedAt: new Date(), updatedAt: new Date()
      }));
      await assertSucceeds(db.collection('transactions').where('budgetId', '==', 'b1').get());
      // Dono remove: guardar o ID antigo nao volta sozinho.
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner', 'member'], updatedAt: new Date()
      }));
      await assertFails(db.collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner', 'member', 'joiner'], updatedAt: new Date()
      }));
      await assertFails(db.collection('transactions').where('budgetId', '==', 'b1').get());
      // So um novo pedido, aguardando nova aprovacao.
      await assertSucceeds(db.collection('budgetAccessRequests').doc('b1_joiner').update({
        status: 'pending', updatedAt: new Date()
      }));
      await assertFails(db.collection('transactions').where('budgetId', '==', 'b1').get());
    });

    it('new account sees only own budget; stranger cannot read other budget doc', async () => {
      await assertSucceeds(ctx('newuser').collection('budgets').doc('b-new').set({
        nome: 'Meu', userId: 'newuser', criadoPor: 'newuser', usuariosPermitidos: ['newuser']
      }));
      await assertSucceeds(ctx('newuser').collection('budgets')
        .where('usuariosPermitidos', 'array-contains', 'newuser').get());
      await assertFails(ctx('newuser').collection('budgets').doc('b1').get());
      await assertFails(ctx('newuser').collection('transactions').where('budgetId', '==', 'b1').get());
    });

    it('pending invitee accepts by adding only self and leaving pending lists', async () => {
      const db = ctx('invitee');
      await assertSucceeds(db.collection('budgetInvitations').where('invitedUserEmailLower', '==', 'invitee@example.com').get());
      await assertSucceeds(db.collection('budgetInvitations').doc('inv1').update({
        invitedUserId: 'invitee', updatedAt: new Date()
      }));
      await assertSucceeds(db.collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner', 'member', 'invitee'],
        convidadosPendentes: ['decline@example.com'],
        convitesEmailsLower: ['decline@example.com'],
        updatedAt: new Date()
      }));
      await assertSucceeds(db.collection('budgetInvitations').doc('inv1').update({
        status: 'accepted', acceptedAt: new Date(), updatedAt: new Date()
      }));
    });

    it('pending invitee can decline by removing only self from pending lists', async () => {
      const db = ctx('decline');
      await assertSucceeds(db.collection('budgets').doc('b1').update({
        convidadosPendentes: ['invitee@example.com'],
        convitesEmailsLower: ['invitee@example.com'],
        updatedAt: new Date()
      }));
      await assertSucceeds(db.collection('budgetInvitations').doc('inv2').update({
        status: 'declined', declinedAt: new Date(), updatedAt: new Date()
      }));
    });

    it('exact invitation queries: sent and received succeed, unscoped duplicate query fails', async () => {
      await assertSucceeds(ctx('owner').collection('budgetInvitations')
        .where('invitedByUserId', '==', 'owner').where('budgetId', '==', 'b1').get());
      await assertSucceeds(ctx('owner').collection('budgetInvitations')
        .where('invitedByUserId', '==', 'owner').get());
      await assertSucceeds(ctx('decline').collection('budgetInvitations')
        .where('invitedUserId', '==', 'decline').get());
      await assertFails(ctx('owner').collection('budgetInvitations')
        .where('invitedUserEmailLower', '==', 'invitee@example.com').get());
      await assertFails(ctx('owner').collection('budgetInvitations')
        .where('budgetId', '==', 'b1').get());
    });

    it('member can invite and write pending email list; stranger cannot invite', async () => {
      await assertSucceeds(ctx('member').collection('budgetInvitations').add({
        budgetId: 'b1', invitedUserId: null, invitedUserEmailLower: 'new@example.com',
        invitedByUserId: 'member', status: 'pending'
      }));
      await assertSucceeds(ctx('member').collection('budgets').doc('b1').update({
        convidadosPendentes: ['invitee@example.com', 'decline@example.com', 'new@example.com'],
        convitesEmailsLower: ['invitee@example.com', 'decline@example.com', 'new@example.com'],
        updatedAt: new Date()
      }));
      await assertFails(ctx('stranger').collection('budgetInvitations').add({
        budgetId: 'b1', invitedUserEmailLower: 'x@example.com',
        invitedByUserId: 'stranger', status: 'pending'
      }));
    });

    it('notifications only between members and only recipient reads', async () => {
      await assertSucceeds(ctx('member').collection('notifications').add({
        budgetId: 'b1', senderUid: 'member', recipientUid: 'owner', message: 'Novo lançamento'
      }));
      await assertFails(ctx('stranger').collection('notifications').add({
        budgetId: 'b1', senderUid: 'stranger', recipientUid: 'owner', message: 'Oi'
      }));
      await assertFails(ctx('member').collection('notifications').add({
        budgetId: 'b1', senderUid: 'member', recipientUid: 'stranger', message: 'Oi'
      }));
      await assertSucceeds(ctx('owner').collection('notifications').where('recipientUid', '==', 'owner').get());
      await assertFails(ctx('member').collection('notifications').doc('n1').get());
    });

    it('legacy document without budgetId: owner gets it, stranger does not, userId list query is denied', async () => {
      await assertSucceeds(ctx('owner').collection('transactions').doc('legacy1').get());
      await assertFails(ctx('stranger').collection('transactions').doc('legacy1').get());
      await assertFails(ctx('owner').collection('transactions').where('userId', '==', 'owner').get());
    });

    it('member can leave; non-owner cannot remove another member', async () => {
      await assertFails(ctx('member').collection('budgets').doc('b1').update({
        usuariosPermitidos: ['member'], updatedAt: new Date()
      }));
      await assertSucceeds(ctx('member').collection('budgets').doc('b1').update({
        usuariosPermitidos: ['owner'], updatedAt: new Date()
      }));
    });

    it('users profile is owner-only', async () => {
      await assertSucceeds(ctx('owner').collection('users').doc('owner').get());
      await assertFails(ctx('member').collection('users').doc('owner').get());
      await assertFails(ctx('member').collection('users').where('email', '==', 'owner@example.com').get());
    });

    it('logAplicacoes split by operation and owner-only', async () => {
      await assertSucceeds(ctx('owner').collection('logAplicacoes').add({ userId: 'owner', mesAno: '2026-12' }));
      await assertFails(ctx('owner').collection('logAplicacoes').add({ userId: 'member', mesAno: '2026-12' }));
      await assertSucceeds(ctx('owner').collection('logAplicacoes').where('userId', '==', 'owner').get());
      await assertSucceeds(ctx('owner').collection('logAplicacoes').doc('log1').update({ userId: 'owner', valor: 1 }));
      await assertFails(ctx('member').collection('logAplicacoes').doc('log1').get());
      await assertFails(ctx('member').collection('logAplicacoes').doc('log1').delete());
      await assertSucceeds(ctx('owner').collection('logAplicacoes').doc('log1').delete());
    });
    it('reset do zero: so dono apaga dados dos outros e marca reset; membro apaga o proprio', async () => {
      // Membro nao zera: categoria/recorrente do dono e marcador de reset negados.
      await assertFails(ctx('member').collection('categories').doc('cat1').delete());
      await assertFails(ctx('member').collection('recorrentes').doc('rec1').delete());
      await assertFails(ctx('member').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'member', updatedAt: new Date()
      }));
      // Membro continua apagando o lancamento que ele criou.
      await assertSucceeds(ctx('member').collection('transactions').doc('tx1').delete());
      // Dono reseta: apaga categoria/recorrente e marca, orcamento fica.
      await assertSucceeds(ctx('owner').collection('categories').doc('cat1').delete());
      await assertSucceeds(ctx('owner').collection('recorrentes').doc('rec1').delete());
      await assertSucceeds(ctx('owner').collection('budgets').doc('b1').update({
        ultimoResetEm: new Date(), resetPor: 'owner', updatedAt: new Date()
      }));
      await assertSucceeds(ctx('member').collection('budgets').doc('b1').get());
    });

  });
}
