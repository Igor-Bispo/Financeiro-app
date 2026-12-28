// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { metasSectionHtml, setupMetasSection } from '../src/features/busca-metas/metasUi.js';
import { lerMetas, salvarMetas } from '../src/features/busca-metas/buscaMetas.js';
import { montarCsvTransacoes } from '../src/features/backup/BackupService.js';

describe('reorganização: metas fora de Configurações', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    window.appState = { currentBudget: { id: 'orc-teste' } };
  });

  it('Configurações fica só configuração; foto/colar/importar/exportar/metas saíram', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    for (const fora of ['btn-foto-comprovante', 'btn-foto-colada', 'btn-import-extrato', 'btn-export', 'metas-lista', '🎯 Metas']) {
      expect(settings).not.toContain(fora);
    }
    // Backup automático continua em Configurações (segurança do aparelho).
    expect(settings).toContain('btn-backup-auto');
    const fab = fs.readFileSync('src/js/ui/FAB.js', 'utf8');
    expect(fab).toContain('Adicionar foto/PDF');
    expect(fab).toContain('Colar do WhatsApp');
    expect(fab).toContain('Importar OFX/CSV');
    const tx = fs.readFileSync('src/features/transactions/TransactionsPage.js', 'utf8');
    expect(tx).toContain("metasSectionHtml('transacoes')");
    expect(tx).toContain('export-transactions-btn');
    const dash = fs.readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
    expect(dash).toContain("metasSectionHtml('dashboard')");
  });

  it('meta salva antes continua aparecendo no Dashboard com progresso', () => {
    salvarMetas('orc-teste', [{ id: 'm1', nome: 'Reserva', alvo: 5000, guardado: 1250, prazo: null }]);
    document.body.innerHTML = metasSectionHtml('dashboard');
    setupMetasSection(document, 'dashboard');
    expect(document.body.textContent).toContain('Reserva');
    expect(document.body.textContent).toContain('25%');
    expect(document.querySelector('.servo-meta-fill').style.width).toBe('25%');
    expect(document.body.textContent).toContain('Gerenciar metas em Transações');
  });

  it('Dashboard sem meta mostra estado vazio com caminho para criar', () => {
    document.body.innerHTML = metasSectionHtml('dashboard');
    setupMetasSection(document, 'dashboard');
    expect(document.body.textContent).toContain('Nenhuma meta ainda');
    expect(document.querySelector('[data-metas-ir-transacoes]')).not.toBeNull();
  });

  it('em Transações cria e edita meta sem perder o armazenamento por orçamento', () => {
    document.body.innerHTML = metasSectionHtml('transacoes');
    setupMetasSection(document, 'transacoes');
    document.querySelector('[data-meta-nome]').value = 'Viagem';
    document.querySelector('[data-meta-alvo]').value = '3000';
    document.querySelector('[data-meta-guardado]').value = '300';
    document.querySelector('[data-metas-form]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(lerMetas('orc-teste')).toHaveLength(1);
    expect(document.body.textContent).toContain('Viagem');
    expect(document.body.textContent).toContain('10%');

    document.querySelector('[data-meta-editar="0"]').click();
    expect(document.querySelector('[data-meta-nome]').value).toBe('Viagem');
    document.querySelector('[data-meta-alvo]').value = '6000';
    document.querySelector('[data-metas-form]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(lerMetas('orc-teste')[0].alvo).toBe(6000);
    expect(document.body.textContent).toContain('5%');
  });

  it('CSV de transações sai em pt-BR, sem anexo embutido', () => {
    const csv = montarCsvTransacoes(
      [{ descricao: 'Mercado "bom"', tipo: 'despesa', valor: 452.5, data: '2026-12-25', categoriaId: 'c1', anexoDados: 'data:image/png;base64,xxx' }],
      [{ id: 'c1', nome: 'Alimentação' }],
    );
    expect(csv).toContain('Data;Descricao;Tipo;Categoria;Valor');
    expect(csv).toContain('"Mercado ""bom"""');
    expect(csv).toContain('-452,50');
    expect(csv).toContain('25/12/2026');
    expect(csv).not.toContain('base64');
  });
});
