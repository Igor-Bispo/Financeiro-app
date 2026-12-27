import { describe, it, expect } from 'vitest';
import {
  calcularFatura, cicloCartao, simularCompraCartao,
  validarCartao, lerCartoes, salvarCartoes, comprometidoSemVinculo,
} from '../src/features/cartoes/cartoes.js';

// Cartão fecha dia 25, vence dia 5 (mês seguinte), limite R$ 3.000.
const cartao = { id: 'c1', nome: 'Cartão principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 };
const parcela = (valor, data, extra = {}) => ({
  tipo: 'despesa', valor, descricao: 'Compra (1/3)', data,
  parcelaAtual: 1, parcelasTotal: 3, parcelaGrupoId: 'cartao-1',
  formaPagamento: 'cartao-credito', ...extra,
});

describe('Fatura sob controle — ciclo', () => {
  it('compra antes do fechamento cai na fatura atual; depois, na próxima', () => {
    const hoje = new Date(2026, 11, 20); // 20/12, fecha 25/12
    const r = calcularFatura(cartao, [
      parcela(100, '2026-12-10'), // depois do fechamento de 25/11, antes de 25/12
      parcela(200, '2026-12-26'), // depois do fechamento: próxima fatura
      parcela(50, '2026-11-20'),  // fatura já fechada (25/11): fora
    ], hoje);
    expect(r.faturaAtual).toBe(100);
    expect(r.proximaFatura).toBe(200);
    expect(r.diasParaFechar).toBe(5);
    expect(r.avisoFecha).toBe('Fecha em 5 dias');
    expect(r.proximoFechamento.getDate()).toBe(25);
    expect(r.proximoFechamento.getMonth()).toBe(11);
  });

  it('compra no dia do fechamento ainda cai na fatura que fecha; no dia seguinte, na próxima', () => {
    const hoje = new Date(2026, 11, 25);
    const r = calcularFatura(cartao, [
      parcela(100, '2026-12-25'),
      parcela(200, '2026-12-26'),
    ], hoje);
    expect(r.faturaAtual).toBe(100);
    expect(r.proximaFatura).toBe(200);
    expect(r.diasParaFechar).toBe(0);
    expect(r.avisoFecha).toBe('Fecha hoje');
    expect(r.melhorDiaComprar.getDate()).toBe(26);
  });

  it('depois do fechamento, a fatura atual é a do ciclo seguinte', () => {
    const hoje = new Date(2026, 11, 27); // fechou 25/12, próximo 25/01
    const r = calcularFatura(cartao, [
      parcela(100, '2026-12-20'), // fechou em 25/12: fora da atual
      parcela(300, '2027-01-10'), // ciclo atual (26/12 a 25/01)
    ], hoje);
    expect(r.faturaAtual).toBe(300);
    expect(r.proximoFechamento.getMonth()).toBe(0); // janeiro
    expect(r.diasParaFechar).toBe(29);
  });

  it('vencimento cai no mês seguinte quando o dia de vencer é antes do fechamento', () => {
    const ciclo = cicloCartao(cartao, new Date(2026, 11, 20));
    // Fecha 25/12, vence dia 5: 05/01/2027.
    expect(ciclo.vencimentoAtual.getDate()).toBe(5);
    expect(ciclo.vencimentoAtual.getMonth()).toBe(0);
    expect(ciclo.vencimentoAtual.getFullYear()).toBe(2027);
    // Próxima fecha 25/01, vence 05/02.
    expect(ciclo.vencimentoProxima.getMonth()).toBe(1);
  });

  it('vencimento no mesmo mês quando o dia de vencer é depois do fechamento', () => {
    const c = { ...cartao, diaFechamento: 10, diaVencimento: 17 };
    const ciclo = cicloCartao(c, new Date(2026, 11, 5));
    expect(ciclo.proximoFechamento.getDate()).toBe(10);
    expect(ciclo.vencimentoAtual.getDate()).toBe(17);
    expect(ciclo.vencimentoAtual.getMonth()).toBe(11);
    expect(ciclo.melhorDiaComprar.getDate()).toBe(11);
  });

  it('fevereiro e dia 31: fechamento faz clamp para o último dia do mês', () => {
    const c = { ...cartao, diaFechamento: 31, diaVencimento: 10 };
    const fev = cicloCartao(c, new Date(2027, 1, 15)); // fev/2027 tem 28 dias
    expect(fev.proximoFechamento.getDate()).toBe(28);
    expect(fev.proximoFechamento.getMonth()).toBe(1);
    expect(fev.melhorDiaComprar.getDate()).toBe(1); // 01/03
    expect(fev.melhorDiaComprar.getMonth()).toBe(2);
    expect(fev.vencimentoAtual.getDate()).toBe(10); // 10/03
    expect(fev.vencimentoAtual.getMonth()).toBe(2);
    // Em janeiro fecha dia 31 mesmo, e a anterior (dez) também 31.
    const jan = cicloCartao(c, new Date(2027, 0, 15));
    expect(jan.proximoFechamento.getDate()).toBe(31);
    expect(jan.fechamentoAnterior.getDate()).toBe(31);
    expect(jan.fechamentoAnterior.getMonth()).toBe(11);
    // Compra dia 28/02 cai na fatura que fecha em fevereiro.
    const r = calcularFatura(c, [parcela(80, '2027-02-28'), parcela(90, '2027-03-01')],
      new Date(2027, 1, 15));
    expect(r.faturaAtual).toBe(80);
    expect(r.proximaFatura).toBe(90);
  });
});

describe('Fatura sob controle — limite livre real', () => {
  it('parcela futura compromete o limite sem duplicar a fatura atual', () => {
    const hoje = new Date(2026, 11, 20);
    const r = calcularFatura(cartao, [
      parcela(400, '2026-12-15', { parcelaAtual: 1 }),
      parcela(400, '2027-01-15', { parcelaAtual: 2 }), // próxima fatura
      parcela(400, '2027-02-15', { parcelaAtual: 3 }), // além da próxima
    ], hoje);
    expect(r.faturaAtual).toBe(400);
    expect(r.proximaFatura).toBe(400);
    expect(r.alemDaProxima).toBe(400);
    expect(r.comprometidoFuturo).toBe(800);
    expect(r.totalComprometido).toBe(1200);
    expect(r.limiteLivre).toBe(1800); // 3000 - 400 - 800
    expect(r.estourouLimite).toBe(false);
    // Sem vínculo com cartão cadastrado: tudo rotulado estimado.
    expect(r.temEstimado).toBe(true);
    expect(r.estimadoAtual).toBe(400);
    expect(r.estimadoFuturo).toBe(800);
  });

  it('limite livre fica negativo quando o comprometido passa do limite', () => {
    const r = calcularFatura({ ...cartao, limite: 1000 }, [
      parcela(700, '2026-12-15'),
      parcela(700, '2027-01-15', { parcelaAtual: 2 }),
    ], new Date(2026, 11, 20));
    expect(r.limiteLivre).toBe(-400);
    expect(r.estourouLimite).toBe(true);
    expect(r.percentualLimite).toBe(140);
  });

  it('despesa comum e receita não entram na fatura; parcela de recorrente sem marcação de cartão também não', () => {
    const r = calcularFatura(cartao, [
      { tipo: 'despesa', valor: 500, descricao: 'Mercado', data: '2026-12-15' },
      { tipo: 'receita', valor: 5000, descricao: 'Salário', data: '2026-12-15' },
      { tipo: 'despesa', valor: 300, descricao: 'Aluguel', data: '2027-01-10', recorrenteId: 'r1' },
    ], new Date(2026, 11, 20));
    expect(r.faturaAtual).toBe(0);
    expect(r.comprometidoFuturo).toBe(0);
    expect(r.limiteLivre).toBe(3000);
  });

  it('com cartaoId vinculado, parcela de outro cartão não entra; sem vínculo pode ser excluída', () => {
    const txs = [
      parcela(100, '2026-12-15', { cartaoId: 'c1' }),
      parcela(200, '2026-12-16', { cartaoId: 'outro' }),
      parcela(50, '2026-12-17'),
    ];
    const comEstimado = calcularFatura(cartao, txs, new Date(2026, 11, 20));
    // Vinculada (100) + sem vínculo estimada (50). A vinculada a outro
    // cartão (200) nunca entra neste.
    expect(comEstimado.faturaAtual).toBe(150);
    expect(comEstimado.itensAtual.find((i) => i.valor === 100).vinculado).toBe(true);
    const semEstimado = calcularFatura(cartao, txs, new Date(2026, 11, 20),
      { incluirSemVinculo: false });
    expect(semEstimado.faturaAtual).toBe(100);
    expect(semEstimado.temEstimado).toBe(false);
  });

  it('comprometido sem vínculo soma só parcelas futuras sem cartão', () => {
    const outro = { id: 'c2', nome: 'Outro', limite: 1000, diaFechamento: 10, diaVencimento: 17 };
    const r = comprometidoSemVinculo([cartao, outro], [
      parcela(100, '2027-01-15'),
      parcela(200, '2027-01-16', { cartaoId: 'c1' }),
      parcela(50, '2026-11-01'), // já fechada nos dois ciclos
    ], new Date(2026, 11, 20));
    expect(r).toEqual({ total: 100, quantidade: 1 });
  });
});

describe('Fatura sob controle — compra hoje', () => {
  it('comprar hoje cai na fatura atual; esperar o melhor dia joga para a próxima', () => {
    const r = calcularFatura(cartao, [parcela(400, '2026-12-15')],
      new Date(2026, 11, 20));
    const s = simularCompraCartao(r, 600);
    expect(s.caiNaAtual).toBe(true);
    expect(s.novaFaturaAtual).toBe(1000);
    expect(s.novoLimiteLivre).toBe(2000);
    expect(s.estouraLimite).toBe(false);
    expect(s.melhorDiaComprar.getDate()).toBe(26);
    expect(s.proximaComCompra).toBe(600);
    expect(s.diasGanhosEsperando).toBe(31); // vence 05/01 -> 05/02
  });

  it('compra que passa do limite livre estoura', () => {
    const r = calcularFatura({ ...cartao, limite: 1000 },
      [parcela(900, '2026-12-15')], new Date(2026, 11, 20));
    const s = simularCompraCartao(r, 200);
    expect(s.novoLimiteLivre).toBe(-100);
    expect(s.estouraLimite).toBe(true);
  });
});

describe('Fatura sob controle — cadastro local por orçamento', () => {
  it('valida nome, limite e dias', () => {
    expect(validarCartao({ nome: '', limite: 1000, diaFechamento: 25, diaVencimento: 5 }))
      .toMatch(/nome/);
    expect(validarCartao({ nome: 'X', limite: 0, diaFechamento: 25, diaVencimento: 5 }))
      .toMatch(/limite/);
    expect(validarCartao({ nome: 'X', limite: 1000, diaFechamento: 32, diaVencimento: 5 }))
      .toMatch(/fechamento/);
    expect(validarCartao({ nome: 'X', limite: 1000, diaFechamento: 25, diaVencimento: 0 }))
      .toMatch(/vencimento/);
    expect(validarCartao(cartao)).toBeNull();
  });

  it('salva e lê por orçamento sem misturar', () => {
    salvarCartoes('orc-a', [cartao]);
    salvarCartoes('orc-b', []);
    expect(lerCartoes('orc-a')).toHaveLength(1);
    expect(lerCartoes('orc-a')[0]).toMatchObject({ nome: 'Cartão principal', limite: 3000 });
    expect(lerCartoes('orc-b')).toHaveLength(0);
  });
});

import fs from 'node:fs';
import {
  faturaResumoHtml, compromissosCartoesHtml, settingsCartoesHtml,
} from '../src/features/cartoes/cartoesUi.js';

describe('Fatura sob controle — telas', () => {
  const hoje = new Date(2026, 11, 20);
  const txs = [parcela(400, '2026-12-15'), parcela(400, '2027-01-15', { parcelaAtual: 2 })];

  it('resumo do Dashboard mostra fatura atual, dia que fecha e limite livre', () => {
    const html = faturaResumoHtml([cartao], txs, hoje);
    expect(html).toContain('Fatura sob controle');
    expect(html).toContain('fecha dia 25');
    expect(html).toContain('Fecha em 5 dias');
    expect(html).toMatch(/400,00/);
    expect(html).toMatch(/limite livre.*2\.200,00/s);
    expect(html).toContain('comprometido estimado');
    expect(faturaResumoHtml([], txs, hoje)).toBe('');
  });

  it('Compromissos mostra cartões com próxima, limite livre real e melhor dia', () => {
    const html = compromissosCartoesHtml([cartao], txs, hoje);
    expect(html).toContain('Cartões — fatura sob controle');
    expect(html).toContain('Próxima fatura');
    expect(html).toContain('Limite livre real');
    expect(html).toContain('Melhor dia de comprar');
    expect(html).toContain('dia 26');
    expect(html).toContain('Comprar hoje cai onde?');
    const vazio = compromissosCartoesHtml([], txs, hoje);
    expect(vazio).toContain('Nenhum cartão cadastrado');
    expect(vazio).toContain('Configurações → Cartões');
  });

  it('cadastro em Configurações pede nome, limite, fechamento e vencimento e avisa que é local', () => {
    const html = settingsCartoesHtml();
    expect(html).toContain('💳 Cartões');
    expect(html).toContain('Nome do cartão');
    expect(html).toContain('Limite (R$)');
    expect(html).toContain('Fecha dia');
    expect(html).toContain('Vence dia');
    expect(html).toContain('neste aparelho, por orçamento');
  });

  it('aba vira Compromissos mantendo a rota /recorrentes', () => {
    const nav = fs.readFileSync('src/js/ui/BottomNav.js', 'utf8');
    expect(nav).toContain("label: 'Compromissos'");
    expect(nav).toContain("route: '/recorrentes'");
    const page = fs.readFileSync('src/features/recorrentes/RecorrentesPage.js', 'utf8');
    expect(page).toContain('📌 Compromissos');
    expect(page).toContain('compromissosCartoesHtml');
    // Cartões antes do Resumo (topo), recorrentes/parcelas abaixo.
    expect(page.indexOf('compromissosCartoesHtml')).toBeLessThan(page.indexOf('SEÇÃO 1: RESUMO'));
    expect(page).toContain('Lista de Recorrentes');
    expect(page).toContain('Parcelas do cartão neste mês');
  });

  it('guia Aprender a usar explica a fatura e a aba Compromissos', () => {
    const guia = fs.readFileSync('src/features/onboarding/guia.js', 'utf8');
    expect(guia).toContain('Fatura sob controle');
    expect(guia).toContain('Limite livre real');
    expect(guia).toContain('aba Compromissos');
    expect(guia).not.toContain('aba Recorrentes');
  });

  it('CSS claro/escuro com mesma geometria e sem largura fixa estourando 360px', () => {
    const css = fs.readFileSync('src/css/fatura.css', 'utf8');
    expect(css).toContain('html[data-theme="light"] .ft-card');
    expect(css).toContain('html[data-theme="dark"] .ft-card');
    expect(css).toContain('box-sizing:border-box');
    expect(css).toContain('min-width:0');
    expect(css).not.toMatch(/width:\s*(3[7-9]\d|[4-9]\d\d)px/);
  });
});
