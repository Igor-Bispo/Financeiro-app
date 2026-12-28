import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { marcarBoasVindasPendente, mostrarBoasVindasSePendente } from '../src/features/onboarding/boasVindas.js';

const budgetsService = fs.readFileSync('src/features/budgets/service.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

function logado(uid) {
  document.body.innerHTML = '<div id="app-content"></div>';
  window.appState = { currentUser: { uid }, currentBudget: { id: 'b1', nome: 'Orçamento Principal' } };
}

describe('boas-vindas só no primeiro acesso', () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

  it('usuário novo (orçamento recém-criado): mostra uma vez e Começar fecha para sempre', () => {
    logado('novo');
    marcarBoasVindasPendente('novo');
    expect(mostrarBoasVindasSePendente()).toBe(true);
    const overlay = document.getElementById('boas-vindas-overlay');
    expect(overlay.textContent).toContain('Orçamento Principal');
    expect(overlay.textContent).toContain('Configurações → Orçamentos');
    document.getElementById('boas-vindas-comecar').click();
    expect(document.getElementById('boas-vindas-overlay')).toBeNull();
    expect(mostrarBoasVindasSePendente()).toBe(false);
  });

  it('usuário antigo (já tinha orçamento, sem flag): nunca mostra', () => {
    logado('igor');
    expect(mostrarBoasVindasSePendente()).toBe(false);
    expect(document.getElementById('boas-vindas-overlay')).toBeNull();
  });

  it('sem login/orçamento na tela: não mostra sobre o login', () => {
    window.appState = { currentUser: null, currentBudget: null };
    marcarBoasVindasPendente('novo');
    expect(mostrarBoasVindasSePendente()).toBe(false);
  });

  it('flag só é marcada na criação automática do orçamento', () => {
    expect(budgetsService).toContain('marcarBoasVindasPendente(userId)');
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});

import { abrirGuia } from '../src/features/onboarding/guia.js';
describe('guia Aprender a usar', () => {
  it('abre com todos os tópicos e fecha no Voltar', () => {
    document.body.innerHTML = '';
    abrirGuia();
    const g = document.getElementById('guia-overlay');
    expect(g).not.toBeNull();
    for (const t of ['Primeiro acesso','Lançar despesa','Foto, PDF','Parcelada','Categorias','Dashboard','Transações','Notificações','Orçamentos','Resetar','Biometria','Suporte Grupo Servo']) {
      expect(g.textContent).toContain(t);
    }
    document.getElementById('guia-voltar').click();
    expect(document.getElementById('guia-overlay')).toBeNull();
  });
});
