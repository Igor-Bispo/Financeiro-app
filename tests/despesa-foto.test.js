// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { parseComprovante, mostrarPreviaFoto } from '../src/features/importacao/fotoComprovante.js';

const PIX = `Pix em andamento
Pix realizado!
25/12/2026 13:37
Daniele Carli Oliveira Guimaraes
Banco: 260 - NU PAGAMENTOS - IP
Valor
R$ 360,00
Data e horário da transação
sexta-feira, 25 de dezembro de 2026, 13:37:41`;

describe('despesa por foto de comprovante', () => {
  it('lê valor, data, descrição e tipo de comprovante Pix', () => {
    expect(parseComprovante(PIX)).toEqual({
      descricao: 'Daniele Carli Oliveira Guimaraes',
      valor: 360, data: '2026-12-25', tipo: 'despesa',
    });
  });

  it('pix recebido vira receita; total de nota é o valor', () => {
    const r = parseComprovante('Pix recebido\nJoao Teste\nTotal R$ 1.234,56\n01/12/2026');
    expect(r.tipo).toBe('receita');
    expect(r.valor).toBe(1234.56);
    expect(r.data).toBe('2026-12-01');
  });

  it('prévia editável só salva após confirmar; cancelar não salva', async () => {
    const onConfirmar = vi.fn(async () => ({ mensagem: 'Salvo' }));
    const overlay = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(PIX), onConfirmar });
    expect(overlay.textContent).toContain('nada é salvo até você confirmar');
    expect(overlay.querySelector('#foto-valor').value).toBe('360');
    overlay.querySelector('#foto-valor').value = '365,50';
    expect(onConfirmar).not.toHaveBeenCalled();
    overlay.querySelector('#foto-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(onConfirmar.mock.calls[0][0]).toMatchObject({ valor: 365.5, tipo: 'despesa', data: '2026-12-25' });
    overlay.remove();

    const overlay2 = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(PIX), onConfirmar });
    overlay2.querySelector('#foto-cancelar').click();
    expect(document.getElementById('foto-comprovante-overlay')).toBeNull();
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });

  it('botão em Configurações e salvamento pelo fluxo com notificações', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).toContain('btn-foto-comprovante');
    expect(settings).toContain('Adicionar por foto');
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('addTransactionWithNotifications');
    expect(src).not.toContain('firestore.rules');
  });
});
