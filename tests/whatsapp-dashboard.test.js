import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import {
  buildWhatsAppReport, shareWhatsAppReport, whatsappShareUrl,
} from '../src/features/dashboard/whatsappReport.js';

const state = {
  currentBudget: { nome: 'Orçamento Principal', valorTotal: 1000 },
  categories: [
    { id: 'c1', nome: 'Academia', tipo: 'despesa', limite: 500 },
    { id: 'c2', nome: 'Mercado', tipo: 'despesa', limite: 800 },
  ],
  transactions: [
    { tipo: 'receita', valor: 5000, data: '2026-12-05T12:00:00' },
    { tipo: 'despesa', valor: 300, categoriaId: 'c2', data: '2026-12-06T12:00:00' },
    { tipo: 'despesa', valor: 100, categoriaId: 'c1', data: '2026-12-07T12:00:00' },
    { tipo: 'despesa', valor: 999, categoriaId: 'c1', data: '2026-11-07T12:00:00' },
  ],
  recorrentes: [
    { descricao: 'Academia', valor: 100, ativa: true },
    { descricao: 'Internet', valor: 120, ativa: true },
    { descricao: 'Antiga', valor: 50, ativa: false },
  ],
};

describe('relatório WhatsApp do Dashboard', () => {
  it('monta relatório atual do mês com orçamento, totais, top categorias e recorrentes', () => {
    const texto = buildWhatsAppReport(state, { year: 2026, month: 12 }, new Date('2026-12-16T19:52:00'));
    expect(texto).toContain('*Servo Finanças — Relatório de Dezembro/2026*');
    expect(texto).toContain('Orçamento: *Orçamento Principal*');
    expect(texto).toContain('Receitas: *R$ 5.000,00*');
    expect(texto).toContain('Despesas: *R$ 400,00*');
    expect(texto).toContain('Saldo: *R$ 4.600,00*');
    expect(texto).toContain('3 lançamento(s) no mês');
    expect(texto.indexOf('1. Mercado: R$ 300,00 (75%)')).toBeGreaterThan(-1);
    expect(texto).toContain('2. Academia: R$ 100,00 (25%)');
    expect(texto).toContain('*Recorrentes ativas:* 2 · R$ 220,00/mês');
    expect(texto).not.toContain('Antiga');
    expect(texto).not.toContain('999');
  });

  it('mês vazio avisa sem quebrar', () => {
    const texto = buildWhatsAppReport({}, { year: 2026, month: 12 });
    expect(texto).toContain('Sem lançamentos neste mês ainda.');
    expect(texto).toContain('Saldo: *R$ 0,00*');
  });

  it('usa compartilhamento nativo quando disponível', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const open = vi.fn();
    await expect(shareWhatsAppReport('oi', { navigator: { share }, window: { open } }))
      .resolves.toBe('share');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ text: 'oi' }));
    expect(open).not.toHaveBeenCalled();
  });

  it('sem compartilhamento nativo abre o WhatsApp para escolher o contato', async () => {
    const open = vi.fn();
    await expect(shareWhatsAppReport('relatório *atual*', { navigator: {}, window: { open } }))
      .resolves.toBe('whatsapp');
    expect(open).toHaveBeenCalledWith(whatsappShareUrl('relatório *atual*'), '_blank', 'noopener');
    expect(whatsappShareUrl('a b')).toBe('https://api.whatsapp.com/send?text=a%20b');
  });

  it('cancelar o compartilhamento não abre o WhatsApp por cima', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    const open = vi.fn();
    await expect(shareWhatsAppReport('oi', { navigator: { share }, window: { open } }))
      .resolves.toBe('cancelled');
    expect(open).not.toHaveBeenCalled();
  });

  it('Dashboard tem o botão ligado ao relatório e cache novo', () => {
    const dash = fs.readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
    expect(dash).toContain('id="dash-whatsapp-report"');
    expect(dash).toContain('Enviar relatório no WhatsApp');
    expect(dash).toContain('buildWhatsAppReport(window.appState');
    expect(dash).toContain('shareWhatsAppReport(texto)');
    const sw = fs.readFileSync('public/service-worker.js', 'utf8');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
