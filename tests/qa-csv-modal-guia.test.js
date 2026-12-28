// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { Modal } from '../src/js/ui/Modal.js';
import { abrirGuia } from '../src/features/onboarding/guia.js';
import { dataExportacao, valorAssinadoExportacao } from '../src/features/backup/BackupService.js';

const escape = () => document.dispatchEvent(
  new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('QA: exportação usa data do lançamento', () => {
  it('data AAAA-MM-DD não volta um dia e createdAt é só reserva', () => {
    expect(dataExportacao({ data: '2026-12-25', createdAt: '2026-12-28' })).toBe('25/12/2026');
    expect(dataExportacao({ dataLancamento: '2026-01-01', createdAt: '2026-12-28' })).toBe('01/01/2026');
    expect(dataExportacao({ createdAt: new Date(2026, 11, 25, 23, 30) })).toBe('25/12/2026');
    expect(dataExportacao({})).toBe('');
  });
  it('valor assinado pelo tipo (Excel/CSV)', () => {
    expect(valorAssinadoExportacao({ tipo: 'despesa', valor: 10 })).toBe(-10);
    expect(valorAssinadoExportacao({ tipo: 'receita', valor: 10 })).toBe(10);
  });
  it('Excel/PDF leem dataExportacao, não createdAt direto', () => {
    const src = fs.readFileSync('src/features/backup/BackupService.js', 'utf8');
    expect(src).toContain('Data: dataExportacao(t)');
    expect(src).not.toContain('t.createdAt.toDate().toLocaleDateString()');
  });
});

describe('QA: modal e guia com Escape, foco, aria e sem empilhar', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('Modal: aria, não empilha mesmo id, Escape fecha e foca Fechar', async () => {
    const a = Modal({ title: 'Um', content: '<p>a</p>' });
    document.body.appendChild(a);
    const b = Modal({ title: 'Dois', content: '<p>b</p>' });
    document.body.appendChild(b);
    expect(document.querySelectorAll('#app-modal')).toHaveLength(1);
    expect(b.getAttribute('role')).toBe('dialog');
    expect(b.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(b.getAttribute('aria-labelledby'))?.textContent).toBe('Dois');
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement?.id).toBe('modal-close-btn');
    escape();
    expect(document.getElementById('app-modal')).toBeNull();
  });

  it('Modal: Escape não fecha se confirmação está por cima', () => {
    const a = Modal({ title: 'Form', content: '<p>x</p>' });
    document.body.appendChild(a);
    const confirm = document.createElement('div');
    confirm.setAttribute('data-servo-confirm', '1');
    document.body.appendChild(confirm);
    escape();
    expect(document.getElementById('app-modal')).not.toBeNull();
    confirm.remove();
    escape();
    expect(document.getElementById('app-modal')).toBeNull();
  });

  it('Guia: não empilha, foco no Fechar, Escape fecha', () => {
    const g1 = abrirGuia();
    const g2 = abrirGuia();
    expect(g2).toBe(g1);
    expect(document.querySelectorAll('#guia-overlay')).toHaveLength(1);
    expect(g1.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement?.id).toBe('guia-fechar');
    escape();
    expect(document.getElementById('guia-overlay')).toBeNull();
  });
});

describe('QA: categoria escapada/pt-BR e explicação WhatsApp', () => {
  it('modal de transação escapa categoria.nome e formata pt-BR', () => {
    const src = fs.readFileSync('src/js/showAddTransactionModal.js', 'utf8');
    expect(src).toContain('${escapeHtml(categoria.nome)}');
    expect(src).not.toContain('${categoria.nome}');
    expect(src).toContain('R$ ${fmtBRL(limite)}');
    expect(src).not.toContain('limite.toFixed(2)');
  });
  it('Configurações explica colar foto do WhatsApp (ação segue no +)', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).toContain('Foto do WhatsApp no iPhone (grátis, sem Atalho)');
    expect(settings).toContain('Colar foto copiada do WhatsApp');
    expect(settings).toContain('Compartilhar');
    expect(settings).not.toContain('btn-foto-colada');
  });
});
