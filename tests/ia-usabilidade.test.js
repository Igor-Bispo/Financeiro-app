import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  interpretarFraseIa, aplicarCorrecaoIa, faltantesIa, categoriasSugeridasIa,
  aprenderCategoriaIa, lerAprendizadoIa, apagarDadosIaLocal, resumoIaLinhas,
  lancamentosSuspeitos, marcarSuspeitoIa, definirIaAtiva, PRIVACIDADE_IA_CURTA,
  conferirPreviaIa,
} from '../src/features/ia-local/iaLocal.js';
import { iaCardHtml, setupIaCard, abrirFalarOuEscrever } from '../src/features/ia-local/iaUi.js';
import { FAB } from '../src/js/ui/FAB.js';

const categorias = [
  { id: 'mercado', nome: 'Mercado', tipo: 'despesa' },
  { id: 'transporte', nome: 'Transporte', tipo: 'despesa' },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa' },
];
const historico = [
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `m${i}`, descricao: 'Atacadão compra do mês', valor: 300 + i, tipo: 'despesa',
    categoriaId: 'mercado', data: `2026-0${i + 1}-10`,
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `t${i}`, descricao: 'Posto gasolina carro', valor: 150 + i, tipo: 'despesa',
    categoriaId: 'transporte', data: `2026-0${i + 1}-12`,
  })),
];

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  window.appState = { categories: categorias, transactions: historico, currentBudget: { id: 'b1' } };
  window.Snackbar = { show: vi.fn() };
  window.showAddTransactionModal = vi.fn();
});

describe('Falar ou escrever — interpretação da prévia', () => {
  it('detecta pagamento, cartão, parcelada e recorrente na frase', () => {
    const pix = interpretarFraseIa('gastei 50 no mercado ontem no Pix', { categorias });
    expect(pix).toMatchObject({ tipo: 'despesa', valor: 50, formaPagamento: 'pix', modo: 'avista' });
    expect(pix.descricao).toBe('Mercado');

    const parc = interpretarFraseIa('comprei um tênis de 300 em 3x no cartão Nubank',
      { categorias, cartoes: [{ id: 'c1', nome: 'Nubank' }] });
    expect(parc).toMatchObject({ modo: 'parcelada', parcelas: 3, formaPagamento: 'cartao-credito', cartaoId: 'c1', valor: 300 });

    const rec = interpretarFraseIa('paguei 900 de aluguel todo mês no Pix', { categorias });
    expect(rec).toMatchObject({ modo: 'recorrente', formaPagamento: 'pix', valor: 900 });
  });

  it('erro guiado aponta o campo faltante sem perder a frase', () => {
    const estado = interpretarFraseIa('gastei no mercado', { categorias });
    expect(estado.frase).toBe('gastei no mercado');
    expect(faltantesIa(estado).map((f) => f.campo)).toContain('valor');
    expect(faltantesIa(estado)[0].pergunta).toContain('Faltou o valor');
    const semTipo = interpretarFraseIa('50 mercado', { categorias });
    expect(faltantesIa(semTipo).map((f) => f.campo)).toContain('tipo');
  });

  it('correções naturais: valor, data, Pix e parcelas', () => {
    let estado = interpretarFraseIa('gastei 50 no mercado', { categorias });
    estado = aplicarCorrecaoIa(estado, 'não foi 60').estado;
    expect(estado.valor).toBe(60);
    const ontem = aplicarCorrecaoIa(estado, 'troca para ontem', { agora: new Date(2026, 11, 27) }).estado;
    expect(ontem.data).toBe('2026-12-26');
    expect(aplicarCorrecaoIa(estado, 'no Pix').estado.formaPagamento).toBe('pix');
    const parc = aplicarCorrecaoIa(estado, 'em 3x').estado;
    expect(parc).toMatchObject({ modo: 'parcelada', parcelas: 3, valor: 60 });
    expect(aplicarCorrecaoIa(estado, 'blabla')).toBeNull();
  });

  it('alerta de duplicada aparece na prévia', () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const estado = interpretarFraseIa('gastei 300 no Atacadão compra do mês', { categorias });
    estado.data = hoje;
    const tx = [{ id: 'd1', descricao: 'Atacadão compra do mês', valor: 300, tipo: 'despesa', categoriaId: 'mercado', data: hoje }];
    expect(conferirPreviaIa(estado, tx).join(' ')).toContain('já existe');
  });
});

describe('Categoria em chips e aprendizado reversível', () => {
  it('até 3 sugestões com motivo', () => {
    const s = categoriasSugeridasIa('compra atacadao', categorias, historico, 'despesa');
    expect(s.length).toBeGreaterThan(0);
    expect(s.length).toBeLessThanOrEqual(3);
    expect(s[0].categoriaId).toBe('mercado');
    expect(s[0].motivo).toContain('Atacadão');
  });

  it('correção aprende neste aparelho e apagar desfaz', () => {
    aprenderCategoriaIa('Padaria do bairro', categorias[0], 'despesa');
    expect(lerAprendizadoIa()).toHaveLength(1);
    const s = categoriasSugeridasIa('Padaria do bairro', categorias, [], 'despesa');
    expect(s[0]).toMatchObject({ categoriaId: 'mercado' });
    expect(s[0].motivo).toContain('corrigiu');
    apagarDadosIaLocal();
    expect(lerAprendizadoIa()).toEqual([]);
  });
});

describe('Análise acionável', () => {
  it('resumo tem no máximo 3 linhas', () => {
    const linhas = resumoIaLinhas({
      nomeMes: 'dezembro de 2026',
      resumo: { receitas: 1000, despesas: 1600, saldo: -600, quantidade: 5, despesasPorCategoria: [{ categoria: 'Mercado', total: 900, percentual: 56 }] },
      analise: { ritmo: { ehMesCorrente: true, livre: -600, recuperarPorDia: 100 } },
    });
    expect(linhas).toHaveLength(3);
    expect(linhas[2]).toContain('Próxima ação');
  });

  it('duplicado aparece uma vez, com par, e ignorar dispensa', () => {
    const tx = [
      { id: 'a', descricao: 'Mercado compra', valor: 200, tipo: 'despesa', categoriaId: 'mercado', data: '2026-12-10' },
      { id: 'b', descricao: 'Mercado compra', valor: 200, tipo: 'despesa', categoriaId: 'mercado', data: '2026-12-10' },
    ];
    const s = lancamentosSuspeitos(tx, categorias, 2026, 12);
    expect(s).toHaveLength(1);
    expect(s[0].par.id).toBe('b');
    marcarSuspeitoIa('a', 'mes', 2026, 12);
    expect(lancamentosSuspeitos(tx, categorias, 2026, 12)).toHaveLength(0);
    // Ignorar neste mês não esconde em outro mês.
    expect(lancamentosSuspeitos(
      tx.map((t) => ({ ...t, data: '2026-11-10' })), categorias, 2026, 11)).toHaveLength(1);
  });

  it('card some com IA desligada e suspeito é tocável com ações', () => {
    const entrada = {
      resumo: { receitas: 0, despesas: 90, saldo: -90, quantidade: 1, despesasPorCategoria: [] },
      analise: null, categorias, ano: 2026, mes: 12, nomeMes: 'dezembro de 2026',
      transacoes: [{ id: 'x2', descricao: 'Coisa estranha', valor: 90, tipo: 'despesa', categoriaId: null, data: '2026-12-11' }],
    };
    definirIaAtiva(false);
    expect(iaCardHtml(entrada)).toBe('');
    definirIaAtiva(true);
    const html = iaCardHtml(entrada);
    expect(html).toContain('Falar ou escrever');
    expect(html).toContain('Está correto');
    expect(html).toContain('Ignorar neste mês');
    expect(html).toContain('data-pergunta');
    document.body.innerHTML = html;
    setupIaCard(document.body, { ano: 2026, mes: 12, transacoes: entrada.transacoes });
    document.querySelector('[data-acao="corrigir"]').click();
    expect(window.showAddTransactionModal).toHaveBeenCalled();
    document.querySelector('[data-acao="ok"]').click();
    expect(document.querySelector('[data-suspeito]')).toBeNull();
  });
});

describe('Folha Falar ou escrever e botão +', () => {
  it('privacidade curta só na primeira vez; exemplo monta prévia editável', async () => {
    expect(PRIVACIDADE_IA_CURTA).toContain('regras do seu aparelho');
    await abrirFalarOuEscrever();
    expect(document.getElementById('ia-privacidade')).not.toBeNull();
    document.getElementById('ia-privacidade-ok').click();
    expect(document.getElementById('ia-privacidade')).toBeNull();
    document.querySelector('[data-exemplo]').click();
    expect(document.getElementById('ia-c-valor').value).toBe('50');
    expect(document.getElementById('ia-c-forma').value).toBe('pix');
    expect(document.getElementById('ia-salvar').disabled).toBe(false);
    expect(document.getElementById('ia-mais-detalhes')).not.toBeNull();
    // Correção natural preservando a folha
    document.getElementById('ia-frase').value = 'não foi 60';
    document.getElementById('ia-corrigir-frase').click();
    expect(document.getElementById('ia-c-valor').value).toBe('60');
  });

  it('IA desligada não abre a folha e some do menu do +', async () => {
    definirIaAtiva(false);
    expect(await abrirFalarOuEscrever()).toBeNull();
    expect(window.Snackbar.show).toHaveBeenCalled();
    document.body.appendChild(FAB());
    document.getElementById('fab-main').click();
    const ids = [...document.querySelectorAll('#fab-actions button')].map((b) => b.id);
    expect(ids).toContain('fab-falar-escrever');
    expect(ids).not.toContain('fab-voice');
    expect(ids).not.toContain('fab-ia-texto');
    expect(document.getElementById('fab-falar-escrever').style.display).toBe('none');
    // Manual intacto
    expect(document.getElementById('fab-despesa')).not.toBeNull();
  });
});
