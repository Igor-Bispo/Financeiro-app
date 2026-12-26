import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FAB } from '../src/js/ui/FAB.js';

describe('Botão flutuante + Adicionar', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('abre menu com despesa, receita, foto/PDF, colar, extrato, recorrente e voz', () => {
    document.body.appendChild(FAB());
    const main = document.getElementById('fab-main');
    expect(main.textContent).toContain('+');
    expect(main.getAttribute('aria-label')).toBe('Adicionar');
    main.click();
    const ids = [...document.querySelectorAll('#fab-actions button')].map(b => b.id);
    expect(ids).toEqual(['fab-despesa','fab-receita','fab-foto-pdf','fab-colar-whatsapp','fab-extrato','fab-recorrente','fab-voice']);
    expect(document.getElementById('fab-foto-pdf').textContent).toContain('Adicionar foto/PDF');
    expect(document.getElementById('fab-extrato').textContent).toContain('Importar OFX/CSV');
  });

  it('Despesa e Receita abrem o modal já no tipo certo', () => {
    window.showAddTransactionModal = vi.fn();
    document.body.appendChild(FAB());
    document.getElementById('fab-main').click();
    document.getElementById('fab-despesa').click();
    expect(window.showAddTransactionModal).toHaveBeenCalledWith({ tipo: 'despesa' });
    document.getElementById('fab-receita').click();
    expect(window.showAddTransactionModal).toHaveBeenCalledWith({ tipo: 'receita' });
  });
});
