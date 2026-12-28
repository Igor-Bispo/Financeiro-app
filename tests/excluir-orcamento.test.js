import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const service = fs.readFileSync('src/features/budgets/service.js', 'utf8');
const repo = fs.readFileSync('src/data/repositories/budgetsRepo.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('excluir orçamento (só o dono, com confirmação segura)', () => {
  it('botão Excluir só aparece para o dono; quem compartilha vê Sair', () => {
    expect(settings).toContain("if (isOwner(budget)) addBtn(`🗑️ Excluir");
    expect(settings).toContain('budget-row-delete');
    expect(settings).toContain("if (!isOwner(budget)) addBtn(`Sair de");
  });

  it('confirmação dupla: aviso do que apaga e digitar o nome', () => {
    expect(settings).toContain('lançamentos, categorias e recorrentes dele somem');
    expect(settings).toContain('Não tem volta');
    expect(settings).toContain('digite o nome do orçamento');
    expect(settings).toContain('NÃO foi excluído');
  });

  it('não exclui o único orçamento da conta', () => {
    expect(settings).toContain('budgets.length <= 1');
    expect(settings).toContain('é seu único orçamento');
  });

  it('serviço recusa quem não é dono (userId/criadoPor)', () => {
    expect(service).toContain('export async function deleteOwnedBudget');
    expect(service).toContain('budget.userId !== user.uid && budget.criadoPor !== user.uid');
    expect(service).toContain('Só o dono pode excluir este orçamento');
  });

  it('apaga dados junto e o orçamento por último', () => {
    expect(repo).toContain('export async function removeWithData');
    expect(repo).toContain("collection(db, 'transactions')");
    expect(repo).toContain("collection(db, 'categories')");
    expect(repo).toContain("collection(db, 'recorrentes')");
    expect(repo).toContain("collection(db, 'budgetInvitations')");
    const idxBatch = repo.indexOf('await batch.commit()');
    const idxBudget = repo.indexOf('await deleteDoc(doc(db, COLL, id))');
    expect(idxBatch).toBeGreaterThan(-1);
    expect(idxBudget).toBeGreaterThan(idxBatch);
  });

  it('depois de excluir o ativo, entra em outro orçamento', () => {
    expect(settings).toContain('await deleteOwnedBudget(budget, user)');
    expect(settings).toContain('foi excluído. Entrando em');
  });

  it('service worker novo para o celular pegar a versão', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
