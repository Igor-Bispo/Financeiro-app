import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { Snackbar } from '../src/js/ui/Snackbar.js';

const snackbarSrc = fs.readFileSync('src/js/ui/Snackbar.js', 'utf8');
const txService = fs.readFileSync('src/features/transactions/service.js', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

function montarTela({ logado }) {
  document.body.innerHTML = '<div id="login-page"></div><div id="app-content"></div>';
  const login = document.getElementById('login-page');
  if (logado) {
    // Igual ao toggleLoginPage real: some via style, sem classe hidden.
    login.style.display = 'none';
    document.body.classList.add('app-authenticated');
    window.appState = { currentUser: { uid: 'igor' } };
  } else {
    login.style.display = 'flex';
    document.body.classList.remove('app-authenticated');
    window.appState = { currentUser: null };
  }
  Snackbar.clearAll();
}

describe('avisos úteis na tela depois de logado', () => {
  beforeEach(() => { document.body.className = ''; });

  it('logado (login display:none): "Despesa excluída com sucesso" aparece', () => {
    montarTela({ logado: true });
    Snackbar.show('Despesa excluída com sucesso', 'success');
    const el = document.querySelector('[data-snackbar="1"]');
    expect(el).not.toBeNull();
    expect(el.textContent).toContain('Despesa excluída com sucesso');
  });

  it('antes do login: sucesso/info continua sem cobrir a tela', () => {
    montarTela({ logado: false });
    Snackbar.show('Aplicação carregada', 'success');
    expect(document.querySelector('[data-snackbar="1"]')).toBeNull();
  });

  it('antes do login: erro continua aparecendo', () => {
    montarTela({ logado: false });
    Snackbar.show('Não foi possível entrar', 'error');
    expect(document.querySelector('[data-snackbar="1"]')?.textContent)
      .toContain('Não foi possível entrar');
  });

  it('causa corrigida: não confere só a classe hidden do login', () => {
    expect(snackbarSrc).toContain("login.style.display !== 'none'");
    expect(snackbarSrc).toContain('app-authenticated');
    expect(snackbarSrc).toContain('this.defaultDuration = 2200');
  });

  it('mensagens específicas de despesa/receita nas movimentações', () => {
    expect(txService).toContain('salva com sucesso');
    expect(txService).toContain('atualizada com sucesso');
    expect(txService).toContain('excluída com sucesso');
    expect(txService).toContain("? 'Receita' : 'Despesa'");
  });

  it('service worker novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});

describe('modal de categoria e caminhos de botão', () => {
  const entry = fs.readFileSync('src/app/entry.js', 'utf8');
  const globalUtils = fs.readFileSync('src/core/utils/globalUtils.js', 'utf8');
  const eventConfig = fs.readFileSync('src/core/events/eventConfig.js', 'utf8');
  const catModal = fs.readFileSync('src/js/showAddCategoryModal.js', 'utf8');

  it('modais de movimentação carregam com o app, sem chunk na hora do clique', () => {
    expect(entry).toContain("import '@js/showAddCategoryModal.js'");
    expect(entry).toContain("import '@js/showAddRecorrenteModal.js'");
    expect(entry).toContain("import '@js/showAddTransactionModal.js'");
  });

  it('shim de categoria/recorrente abre direto, com reserva por evento', () => {
    expect(globalUtils).toContain("await import('@js/showAddCategoryModal.js')");
    expect(globalUtils).toContain("await import('@js/showAddRecorrenteModal.js')");
  });

  it('chunk antigo falhando recarrega uma vez em vez de só dar erro', () => {
    expect(eventConfig).toContain('servo-recarregou-chunk');
    expect(eventConfig).not.toContain("showSnackbar('Erro ao abrir modal', 'error')");
  });

  it('editar categoria abre preenchido e avisa sucesso ao salvar', () => {
    expect(catModal).toContain("isEdicao ? 'Editar Categoria' : 'Nova Categoria'");
    expect(catModal).toContain('Categoria atualizada com sucesso');
    expect(catModal).toContain('Categoria criada com sucesso');
  });
});
