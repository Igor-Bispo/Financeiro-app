import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FAB } from '../src/js/ui/FAB.js';

describe('Botão flutuante + Adicionar', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('abre menu com despesa, receita, falar ou escrever, foto/PDF, colar, extrato e recorrente', () => {
    document.body.appendChild(FAB());
    const main = document.getElementById('fab-main');
    expect(main.textContent).toContain('+');
    expect(main.getAttribute('aria-label')).toContain('Adicionar');
    main.click();
    const ids = [...document.querySelectorAll('#fab-actions button')].map(b => b.id);
    expect(ids).toEqual(['fab-despesa','fab-receita','fab-falar-escrever','fab-foto-pdf','fab-colar-whatsapp','fab-extrato','fab-recorrente']);
    expect(document.getElementById('fab-falar-escrever').textContent).toContain('Falar ou escrever');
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
