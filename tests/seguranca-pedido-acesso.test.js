import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const sharing = fs.readFileSync('src/features/budgets/sharing.js', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const rules = fs.readFileSync('firestore.rules', 'utf8');
const priv = fs.readFileSync('public/privacidade.html', 'utf8');
const termos = fs.readFileSync('public/termos.html', 'utf8');
describe('segurança: ID vira pedido aprovado pelo dono', () => {
  it('código pede acesso e dono aprova/recusa', () => {
    expect(sharing).toContain('requestBudgetAccessById');
    expect(sharing).toContain("collection(db, 'budgetAccessRequests')");
    expect(sharing).toContain('approveAccessRequest');
    expect(sharing).toContain('denyAccessRequest');
    expect(settings).toContain('Pedidos de acesso');
    expect(settings).toContain('Pedir acesso pelo ID');
    expect(settings).not.toContain('funciona como senha');
  });
  it('regra fechada sincronizada sem curinga aberto nem entrada pelo ID', () => {
    expect(rules).toContain('budgetAccessRequests');
    expect(rules).toContain('allow read, write: if false');
    expect(rules).not.toContain('allow get: if signedIn();');
    expect(rules).not.toContain('allow read, write: if request.auth != null;');
  });
  it('privacidade e termos explicam pedido, OCR local e backup sensível', () => {
    for (const doc of [priv, termos]) {
      expect(doc).toContain('pedido');
      expect(doc.toLowerCase()).toContain('ocr');
      expect(doc.toLowerCase()).toContain('backup');
    }
  });
});
