import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  chooseBestVoiceAlternative,
  interpretVoiceCommand,
  parseNumeroPorExtenso
} from '../src/features/voice/voiceInterpreter.js';

const now = new Date(2026, 11, 17, 21, 0, 0);
const categories = [
  { id: 'alim', nome: 'Alimentação', tipo: 'despesa' },
  { id: 'transp', nome: 'Transporte', tipo: 'despesa' },
  { id: 'carro', nome: 'Carro', tipo: 'despesa' },
  { id: 'moradia', nome: 'Moradia', tipo: 'despesa' },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa' },
  { id: 'educ', nome: 'Educação', tipo: 'despesa' },
  { id: 'trab', nome: 'Trabalho', tipo: 'despesa' },
  { id: 'salario', nome: 'Salário', tipo: 'receita' },
  { id: 'vendas', nome: 'Vendas', tipo: 'receita' },
  { id: 'servicos', nome: 'Serviços', tipo: 'receita' }
];
const interpret = (phrase, options = {}) => interpretVoiceCommand(phrase, { categories, now, ...options });

describe('interpretador inteligente de voz', () => {
  const cases = [
    ['gastei cento e vinte e cinco reais e cinquenta centavos no mercado ontem', { tipo: 'despesa', valor: 125.5, data: '2026-12-16', categoriaId: 'alim', descricao: 'Mercado' }],
    ['paguei cinquenta e dois e noventa de gasolina', { tipo: 'despesa', valor: 52.9, categoriaId: 'transp', descricao: 'Gasolina' }],
    ['recebi dois mil e quinhentos do cliente João pelo serviço de instalação', { tipo: 'receita', valor: 2500, categoriaId: 'servicos' }],
    ['paguei 1.234,56 de aluguel dia 5', { tipo: 'despesa', valor: 1234.56, data: '2026-12-05', categoriaId: 'moradia' }],
    ['gastei 250 no restaurante anteontem', { valor: 250, data: '2026-12-15', categoriaId: 'alim' }],
    ['comprei remédio na farmácia por oitenta e sete reais e trinta centavos', { valor: 87.3, categoriaId: 'saude' }],
    ['paguei a conta de luz de duzentos e dez reais', { valor: 210, categoriaId: 'moradia', descricao: 'Conta de luz' }],
    ['recebi salário de três mil e duzentos reais', { tipo: 'receita', valor: 3200, categoriaId: 'salario' }],
    ['vendi uma câmera por mil e oitocentos reais', { tipo: 'receita', valor: 1800, categoriaId: 'vendas' }],
    ['gastei quarenta reais de Uber hoje', { valor: 40, data: '2026-12-17', categoriaId: 'transp' }],
    ['paguei noventa e nove e noventa de internet', { valor: 99.9, categoriaId: 'moradia' }],
    ['comprei material de trabalho por duzentos e cinquenta reais', { valor: 250, categoriaId: 'trab', descricao: 'Material de trabalho' }],
    ['gastei seiscentos reais no curso de elétrica semana passada', { valor: 600, data: '2026-12-10', categoriaId: 'educ' }],
    ['recebi mil reais de um serviço dia 5 de dezembro', { tipo: 'receita', valor: 1000, data: '2026-12-05', categoriaId: 'servicos' }],
    ['paguei 75,50 no lanche 05/12', { valor: 75.5, data: '2026-12-05', categoriaId: 'alim' }],
    ['gastei dois mil e meio na oficina do carro', { valor: 2500, categoriaId: 'carro' }],
    ['entrou um milhão e duzentos mil de venda', { tipo: 'receita', valor: 1200000, categoriaId: 'vendas' }],
    ['paguei cinquenta centavos de taxa', { valor: 0.5 }],
    ['gastei cem reais com alimentaçao', { valor: 100, categoriaId: 'alim' }],
    ['paguei trezentos reais na categoria Pets', { valor: 300, categoriaId: null, categoriaNovaNome: 'Pets' }],
    ['amanhã vou pagar cento e cinquenta reais de energia', { valor: 150, data: '2026-12-18', categoriaId: 'moradia' }],
    ['comprei dois lanches por trinta reais', { valor: 30, categoriaId: 'alim' }],
    ['recebi 52 e 90 do cliente', { tipo: 'receita', valor: 52.9, categoriaId: 'vendas' }],
    ['gastei novecentos e noventa e nove reais e noventa e nove centavos no mercado', { valor: 999.99, categoriaId: 'alim' }],
    ['paguei a mensalidade da escola de quatrocentos e vinte reais', { valor: 420, categoriaId: 'educ' }]
  ];

  it.each(cases)('entende: %s', (phrase, expected) => {
    expect(interpret(phrase)).toMatchObject({ intent: 'transaction', ...expected });
  });

  it('cria categoria de despesa com limite por extenso', () => {
    expect(interpret('cria categoria Transporte de despesa com limite de oitocentos reais'))
      .toMatchObject({ intent: 'category', nome: 'Transporte', tipo: 'despesa', limite: 800, faltantes: [] });
  });

  it('cria categoria de receita com limite composto', () => {
    expect(interpret('nova categoria de receita Vendas limite dois mil'))
      .toMatchObject({ intent: 'category', nome: 'Vendas', tipo: 'receita', limite: 2000 });
  });

  it('categoria simples é despesa sem limite', () => {
    expect(interpret('categoria Academia'))
      .toMatchObject({ intent: 'category', nome: 'Academia', tipo: 'despesa', limite: null });
  });

  it('preserva nome de categoria com várias palavras', () => {
    expect(interpret('cria categoria Material de Escritório com limite de mil e duzentos reais'))
      .toMatchObject({ intent: 'category', nome: 'Material de Escritório', limite: 1200 });
  });

  it.each([
    // Frase exata do print de Igor Bispo em 2026-12-17 22:00.
    ['crie uma categoria de transporte de 100 reais', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['criar uma categoria chamada Transporte com limite de cem reais', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['adicione uma nova categoria de alimentação de quinhentos reais', { nome: 'Alimentação', tipo: 'despesa', limite: 500 }],
    ['crie uma categoria de receita de vendas com limite de dois mil reais', { nome: 'Vendas', tipo: 'receita', limite: 2000 }],
    ['nova categoria Material de Escritório limite mil e duzentos', { nome: 'Material de Escritório', tipo: 'despesa', limite: 1200 }],
    ['por favor, crie pra mim uma categoria com o nome Material de Escritório, do tipo despesa, com limite de mil e duzentos reais', { nome: 'Material de Escritório', tipo: 'despesa', limite: 1200 }],
    ['crie por favor uma categoria chamada Transporte de despesa limite cem reais', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['crie uma categoria Transporte do tipo despesa com limite de cem reais', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['crie uma categoria com limite de cem reais chamada Transporte', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['crie com limite de dois mil reais uma categoria de receita chamada Vendas', { nome: 'Vendas', tipo: 'receita', limite: 2000 }],
    ['quero uma categoria de transporte sem limite', { nome: 'Transporte', tipo: 'despesa', limite: null }],
    ['uma categoria de transporte de 100 reais', { nome: 'Transporte', tipo: 'despesa', limite: 100 }],
    ['crie categoria Limite de Crédito com limite de mil reais', { nome: 'Limite de Crédito', tipo: 'despesa', limite: 1000 }]
  ])('nome limpo da categoria: %s', (phrase, expected) => {
    expect(interpret(phrase)).toMatchObject({ intent: 'category', ...expected, faltantes: [] });
  });

  it('retorna confiança e faltantes sem inventar valor', () => {
    const result = interpret('gastei no mercado ontem');
    expect(result.valor).toBeNull();
    expect(result.faltantes).toContain('valor');
    expect(result.confianca).toBeGreaterThan(0);
    expect(result.confianca).toBeLessThan(0.9);
  });

  it('número por extenso composto até milhões', () => {
    expect(parseNumeroPorExtenso('dois mil e quinhentos')).toBe(2500);
    expect(parseNumeroPorExtenso('um milhão e duzentos mil e trezentos e quarenta e cinco')).toBe(1200345);
  });

  it('escolhe a alternativa de reconhecimento melhor interpretada', () => {
    const best = chooseBestVoiceAlternative([
      { transcript: 'gastei sem reais no mercado', confidence: 0.95 },
      { transcript: 'gastei cem reais no mercado ontem', confidence: 0.72 }
    ], { categories, now });
    expect(best.transcript).toContain('cem reais');
    expect(best.interpretation).toMatchObject({ valor: 100, data: '2026-12-16', categoriaId: 'alim' });
  });
});

describe('modal de categoria e reconhecimento', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.appState = { categories, transactions: [], currentBudget: { id: 'b1' }, currentUser: { uid: 'u1' } };
  });

  it('prefill de voz abre Nova Categoria, não edição', async () => {
    await import('../src/js/showAddCategoryModal.js');
    window.showAddCategoryModal({ nome: 'Academia', tipo: 'despesa', limite: null });
    expect(document.body.textContent).toContain('Nova Categoria');
    expect(document.body.textContent).not.toContain('Editar Categoria');
    expect(document.querySelector('#nome')?.value).toBe('Academia');
    expect(document.querySelector('#category-form button[type="submit"]')?.textContent).toContain('Adicionar');
  });

  it('transação com categoria explícita nova oferece criar selecionada', async () => {
    await import('../src/js/showAddTransactionModal.js');
    window.showAddTransactionModal({
      descricao: 'Ração', valor: 300, tipo: 'despesa', categoriaId: null,
      categoriaNovaNome: 'Pets', data: '2026-12-17'
    });
    const select = document.querySelector('#categoriaId');
    expect(select?.selectedOptions[0]?.textContent).toContain('Criar categoria Pets');
  });

  it('reconhecimento é uma frase por toque, com alternativas e sem hacks', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/js/ui/VoiceSystem.js'), 'utf8');
    expect(source).toContain("recognition.lang = 'pt-BR'");
    expect(source).toContain('recognition.continuous = false');
    expect(source).toContain('recognition.interimResults = true');
    expect(source).toContain('recognition.maxAlternatives = 3');
    expect(source).not.toContain('serviceURI');
    expect(source).not.toContain('getUserMedia');
    expect(source).not.toContain('continuous = true');
  });

  it('modal tem exemplos naturais e alternativa pelo teclado', () => {
    const html = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
    expect(html).toContain('cento e vinte e cinco reais e cinquenta centavos no mercado ontem');
    expect(html).toContain('Recebi dois mil e quinhentos do cliente João');
    expect(html).toContain('Cria categoria Transporte de despesa');
    expect(html).toContain('id="voice-manual-input"');
    expect(html).toContain('microfone do teclado');
    expect(html).toContain('id="voice-transcript"');
    expect(html).toContain('id="voice-summary"');
  });
});
