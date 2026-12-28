import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const service = fs.readFileSync('src/features/budgets/service.js', 'utf8');
const repo = fs.readFileSync('src/data/repositories/budgetsRepo.js', 'utf8');
const rules = fs.readFileSync('firestore.rules', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('resetar orçamento do zero (só o dono)', () => {
  it('botão só aparece para o dono', () => {
    expect(settings).toContain("if (isOwner(budget)) addBtn('🧹 Resetar orçamento do zero'");
    expect(settings).toContain('budget-row-reset');
  });

  it('modal pergunta certeza, explica apaga/mantém e exige digitar o nome', () => {
    expect(settings).toContain('Tem certeza que quer resetar do zero');
    expect(settings).toContain('Apaga: lançamentos, categorias, recorrentes/parcelas e metas');
    expect(settings).toContain('Mantém: o orçamento, o nome/ID, o dono, os membros e os convites');
    expect(settings).toContain('NÃO foi resetado');
  });

  it('serviço recusa quem não é dono e limpa metas do aparelho', () => {
    expect(service).toContain('export async function resetOwnedBudget');
    expect(service).toContain('Só o dono pode resetar este orçamento do zero');
    expect(service).toContain('servo-metas-${budget.id}');
    expect(service).toContain('sendBudgetResetNotification');
  });

  it('repo apaga dados e mantém o orçamento, marcando o reset', () => {
    expect(repo).toContain('export async function resetData');
    expect(repo).toContain('ultimoResetEm');
    const reset = repo.slice(repo.indexOf('export async function resetData'));
    expect(reset).not.toContain('deleteDoc(doc(db, COLL, id))');
  });

  it('regra: membro não apaga documento dos outros nem marca reset', () => {
    expect(rules).toContain('function canDeleteDoc');
    expect(rules).toContain('isBudgetOwner(d.budgetId)');
    expect(rules).toContain("'ultimoResetEm', 'resetPor'");
    expect(rules).not.toContain('allow get, delete: if canAccessDoc');
  });

  it('service worker novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
