// Interpretador local de comandos financeiros em português.
// Não usa rede, API externa nem chave: só regras linguísticas no aparelho.

const UNIDADES = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19
};
const DEZENAS = {
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90
};
const CENTENAS = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300,
  trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500,
  quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700,
  setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900,
  novecentas: 900
};
const ESCALAS = {
  mil: 1000,
  milhao: 1000000, milhoes: 1000000,
  bilhao: 1000000000, bilhoes: 1000000000
};
const MESES = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
};
const DIAS_SEMANA = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6
};

const RECEITA_FORTE = [
  'recebi', 'recebeu', 'ganhei', 'ganhou', 'entrou', 'caiu', 'vendi', 'venda',
  'vendas', 'salario', 'reembolso', 'deposito', 'depositaram', 'transferencia recebida',
  'pagamento recebido', 'cliente pagou', 'lucro', 'comissao', 'renda', 'receita'
];
const DESPESA_FORTE = [
  'gastei', 'gastou', 'paguei', 'pagou', 'comprei', 'comprou', 'saiu', 'despesa',
  'gasto', 'gastos', 'compra', 'compras', 'boleto', 'fatura', 'debito', 'pagar',
  'gastar', 'comprar'
];

// Cada grupo liga palavras do dia a dia aos nomes de categoria mais prováveis.
// A categoria escolhida é sempre uma categoria real do usuário.
const GRUPOS_SEMANTICOS = [
  { categorias: ['alimentacao', 'comida', 'mercado', 'supermercado', 'restaurante', 'refeicao'],
    palavras: ['mercado', 'supermercado', 'restaurante', 'lanche', 'pizza', 'padaria', 'feira', 'acougue', 'ifood', 'comida', 'almoco', 'jantar', 'cafe da manha', 'hamburguer', 'sorvete', 'bebida', 'cerveja'] },
  { categorias: ['transporte', 'carro', 'veiculo', 'combustivel', 'mobilidade'],
    palavras: ['gasolina', 'combustivel', 'etanol', 'diesel', 'uber', 'taxi', 'onibus', 'metro', 'pedagio', 'estacionamento', 'carro', 'moto', 'oficina', 'pneu', 'oleo', 'ipva', 'licenciamento', 'passagem', 'frete'] },
  { categorias: ['moradia', 'casa', 'contas', 'conta', 'habitacao'],
    palavras: ['aluguel', 'condominio', 'energia', 'conta de luz', 'luz', 'agua', 'internet', 'gas', 'telefone', 'celular', 'moradia', 'casa', 'iptu', 'financiamento da casa'] },
  { categorias: ['saude', 'medico', 'farmacia'],
    palavras: ['farmacia', 'remedio', 'medicamento', 'medico', 'dentista', 'exame', 'hospital', 'consulta', 'plano de saude', 'academia', 'fisioterapia', 'oculos'] },
  { categorias: ['educacao', 'escola', 'curso', 'estudos'],
    palavras: ['escola', 'curso', 'faculdade', 'universidade', 'livro', 'apostila', 'mensalidade escolar', 'material escolar', 'treinamento'] },
  { categorias: ['trabalho', 'negocio', 'empresa', 'servico', 'profissional'],
    palavras: ['ferramenta', 'material', 'equipamento', 'peca', 'pecas', 'insumo', 'fornecedor', 'obra', 'instalacao', 'manutencao', 'servico', 'cliente'] },
  { categorias: ['lazer', 'entretenimento', 'viagem'],
    palavras: ['cinema', 'viagem', 'hotel', 'show', 'jogo', 'passeio', 'parque', 'streaming', 'netflix', 'spotify', 'festa'] },
  { categorias: ['compras', 'vestuario', 'roupa'],
    palavras: ['roupa', 'calcado', 'tenis', 'sapato', 'eletronico', 'celular novo', 'computador', 'presente', 'shopping'] },
  { categorias: ['beleza', 'cuidados pessoais', 'cuidados'],
    palavras: ['salao', 'barbearia', 'cabelo', 'manicure', 'cosmetico', 'perfume', 'barba'] },
  { categorias: ['pets', 'pet', 'animais'],
    palavras: ['racao', 'veterinario', 'petshop', 'cachorro', 'gato'] },
  { categorias: ['filhos', 'criancas', 'familia'],
    palavras: ['fralda', 'brinquedo', 'filho', 'filha', 'crianca', 'bebe'] },
  { categorias: ['impostos', 'taxas', 'tributos'],
    palavras: ['imposto', 'taxa', 'multa', 'das', 'mei', 'darf', 'iss'] },
  { categorias: ['banco', 'financeiro', 'cartao', 'juros'],
    palavras: ['juros', 'tarifa bancaria', 'anuidade', 'emprestimo', 'financiamento', 'parcela do cartao'] },
  { categorias: ['salario', 'trabalho', 'renda'],
    palavras: ['salario', 'ordenado', 'decimo terceiro', 'ferias', 'bonus'] },
  { categorias: ['vendas', 'venda', 'comercio'],
    palavras: ['venda', 'vendi', 'cliente', 'pedido', 'mercadoria vendida'] },
  { categorias: ['freelance', 'servicos', 'servico', 'trabalho'],
    palavras: ['freelance', 'freela', 'servico prestado', 'instalacao', 'manutencao', 'diaria', 'bico'] },
  { categorias: ['investimentos', 'investimento', 'rendimentos'],
    palavras: ['investimento', 'rendimento', 'dividendo', 'juros recebidos', 'tesouro', 'acoes'] }
];

export function normalizeVoiceText(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[“”"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const original = String(text || '');
  const matches = original.match(/r\$|\d+(?:[.,]\d+)*(?:\/\d+(?:\/\d{2,4})?)?|[a-zà-ÿ]+/gi) || [];
  return matches.map((raw) => ({ raw, norm: normalizeVoiceText(raw) }));
}

function titleCase(text) {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com']);
  return String(text || '').trim().split(/\s+/).filter(Boolean).map((word, i) => {
    const lower = word.toLocaleLowerCase('pt-BR');
    if (i > 0 && small.has(normalizeVoiceText(lower))) return lower;
    return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
  }).join(' ');
}

function sentenceCase(text) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return clean.charAt(0).toLocaleUpperCase('pt-BR') + clean.slice(1);
}

function formatLocalDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base, days) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function isNumberWord(word) {
  return word in UNIDADES || word in DEZENAS || word in CENTENAS || word in ESCALAS;
}

function parseUnder100(tokens, start) {
  const a = tokens[start]?.norm;
  if (a in DEZENAS) {
    let value = DEZENAS[a];
    let end = start + 1;
    if (tokens[end]?.norm === 'e' && tokens[end + 1]?.norm in UNIDADES && UNIDADES[tokens[end + 1].norm] < 10) {
      value += UNIDADES[tokens[end + 1].norm];
      end += 2;
    }
    return { value, end };
  }
  if (a in UNIDADES) return { value: UNIDADES[a], end: start + 1 };
  return null;
}

function parseUnder1000(tokens, start) {
  const a = tokens[start]?.norm;
  if (a in CENTENAS) {
    let value = CENTENAS[a];
    let end = start + 1;
    let cursor = end;
    if (tokens[cursor]?.norm === 'e') cursor += 1;
    const rest = parseUnder100(tokens, cursor);
    if (rest && value !== 100 || rest && a === 'cento') {
      value += rest.value;
      end = rest.end;
    } else if (a === 'cem' && rest) {
      // "cem e vinte" é fala comum para 120.
      value += rest.value;
      end = rest.end;
    }
    return { value, end };
  }
  return parseUnder100(tokens, start);
}

function parseWordNumberAt(tokens, start) {
  if (!isNumberWord(tokens[start]?.norm)) return null;
  let cursor = start;
  let total = 0;
  let consumedAny = false;
  let lastScale = Infinity;

  while (cursor < tokens.length) {
    const word = tokens[cursor]?.norm;
    if (word in ESCALAS && ESCALAS[word] < lastScale) {
      total += ESCALAS[word];
      lastScale = ESCALAS[word];
      cursor += 1;
      consumedAny = true;
    } else {
      const group = parseUnder1000(tokens, cursor);
      if (!group) break;
      cursor = group.end;
      const scaleWord = tokens[cursor]?.norm;
      if (scaleWord in ESCALAS && ESCALAS[scaleWord] < lastScale) {
        total += group.value * ESCALAS[scaleWord];
        lastScale = ESCALAS[scaleWord];
        cursor += 1;
      } else {
        total += group.value;
        consumedAny = true;
        break;
      }
      consumedAny = true;
    }

    // "dois mil e meio" = 2.500; "um milhão e meio" = 1.500.000.
    if (tokens[cursor]?.norm === 'e' && tokens[cursor + 1]?.norm === 'meio' && lastScale >= 1000 && lastScale !== Infinity) {
      total += lastScale / 2;
      cursor += 2;
      break;
    }
    if (tokens[cursor]?.norm === 'e' && isNumberWord(tokens[cursor + 1]?.norm)) {
      cursor += 1;
      continue;
    }
    if (isNumberWord(tokens[cursor]?.norm)) continue;
    break;
  }

  if (!consumedAny || cursor === start) return null;
  return { value: total, end: cursor };
}

export function parseNumeroPorExtenso(text) {
  const tokens = tokenize(text);
  if (!tokens.length) return NaN;
  const parsed = parseWordNumberAt(tokens, 0);
  if (!parsed || parsed.end !== tokens.length) return NaN;
  return parsed.value;
}

function parseNumericToken(raw) {
  const text = String(raw).trim();
  if (text.includes('/')) return NaN;
  if (text.includes(',')) {
    return Number(text.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ''));
  return Number(text);
}

function extractDate(tokens, consumed, now, normalized) {
  const mark = (start, end, date, label) => {
    for (let i = start; i < end; i += 1) consumed[i] = true;
    return { date, label, start, end };
  };
  const findPhrase = (phrase) => {
    const parts = phrase.split(' ');
    for (let i = 0; i <= tokens.length - parts.length; i += 1) {
      if (parts.every((part, j) => tokens[i + j]?.norm === part)) return i;
    }
    return -1;
  };

  const relative = [
    ['anteontem', -2], ['ontem', -1], ['hoje', 0], ['amanha', 1],
    ['semana passada', -7], ['semana que vem', 7], ['proxima semana', 7]
  ];
  for (const [phrase, offset] of relative) {
    const i = findPhrase(phrase);
    if (i >= 0) return mark(i, i + phrase.split(' ').length, addDays(now, offset), phrase);
  }

  let i = findPhrase('mes passado');
  if (i >= 0) {
    return mark(i, i + 2, new Date(now.getFullYear(), now.getMonth() - 1, now.getDate()), 'mês passado');
  }

  // 05/12 ou 05/12/2026
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const match = tokens[idx].raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (match) {
      const year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : now.getFullYear();
      const date = new Date(year, Number(match[2]) - 1, Number(match[1]));
      if (date.getDate() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1) {
        return mark(idx, idx + 1, date, tokens[idx].raw);
      }
    }
  }

  // 5 de dezembro / cinco de dezembro
  for (let idx = 0; idx < tokens.length; idx += 1) {
    let day = null;
    let dayEnd = idx + 1;
    if (/^\d{1,2}$/.test(tokens[idx].raw)) day = Number(tokens[idx].raw);
    else {
      const parsed = parseUnder100(tokens, idx);
      if (parsed && parsed.value >= 1 && parsed.value <= 31) {
        day = parsed.value;
        dayEnd = parsed.end;
      }
    }
    if (day && tokens[dayEnd]?.norm === 'de' && tokens[dayEnd + 1]?.norm in MESES) {
      const month = MESES[tokens[dayEnd + 1].norm];
      const date = new Date(now.getFullYear(), month - 1, day);
      if (date.getDate() === day) return mark(idx, dayEnd + 2, date, `${day} de ${tokens[dayEnd + 1].raw}`);
    }
  }

  // dia 5 / dia cinco
  i = findPhrase('dia');
  if (i >= 0) {
    let day = null;
    let end = i + 2;
    if (/^\d{1,2}$/.test(tokens[i + 1]?.raw || '')) day = Number(tokens[i + 1].raw);
    else {
      const parsed = parseUnder100(tokens, i + 1);
      if (parsed && parsed.value >= 1 && parsed.value <= 31) {
        day = parsed.value;
        end = parsed.end;
      }
    }
    if (day) {
      let date = new Date(now.getFullYear(), now.getMonth(), day);
      const pastVerb = /\b(gastei|paguei|comprei|recebi|ganhei|entrou|caiu|vendi)\b/.test(normalized);
      if (pastVerb && date > addDays(now, 0)) date = new Date(now.getFullYear(), now.getMonth() - 1, day);
      if (date.getDate() === day) return mark(i, end, date, `dia ${day}`);
    }
  }

  // sexta passada, segunda-feira passada
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const weekday = DIAS_SEMANA[tokens[idx].norm];
    if (weekday === undefined) continue;
    let cursor = idx + 1;
    if (tokens[cursor]?.norm === 'feira') cursor += 1;
    if (tokens[cursor]?.norm === 'passada' || tokens[cursor]?.norm === 'passado') {
      let diff = (now.getDay() - weekday + 7) % 7;
      if (diff === 0) diff = 7;
      return mark(idx, cursor + 1, addDays(now, -diff), tokens[idx].raw);
    }
  }

  return null;
}

function moneyCandidateScore(tokens, candidate, normalized) {
  let score = 0;
  const before = tokens.slice(Math.max(0, candidate.start - 4), candidate.start).map((t) => t.norm).join(' ');
  const after = tokens.slice(candidate.end, candidate.end + 3).map((t) => t.norm).join(' ');
  if (candidate.hasMoneyMarker) score += 100;
  if (/\b(de|por|valor|limite|custou|custa|foi|total)\b/.test(before)) score += 35;
  if (/\b(gastei|paguei|comprei|recebi|ganhei|entrou|caiu|vendi|limite)\b/.test(normalized)) score += 15;
  if (candidate.value >= 5) score += 10;
  if (candidate.value > 0 && candidate.value < 5 && !candidate.hasMoneyMarker) score -= 25;
  if (/\b(lanche|lanches|item|itens|unidade|unidades|pessoa|pessoas)\b/.test(after)) score -= 45;
  score += Math.min(12, (candidate.end - candidate.start) * 2);
  return score;
}

function extractMoney(tokens, consumed, normalized) {
  const candidates = [];

  const finishCandidate = (start, value, end) => {
    let cursor = end;
    let finalValue = value;
    let hasMoneyMarker = false;

    if (tokens[cursor]?.norm === 'reais' || tokens[cursor]?.norm === 'real') {
      hasMoneyMarker = true;
      cursor += 1;
    }
    // ... e cinquenta centavos
    let centsCursor = cursor;
    if (tokens[centsCursor]?.norm === 'e') centsCursor += 1;
    let cents = null;
    let centsEnd = centsCursor;
    if (/^\d{1,2}$/.test(tokens[centsCursor]?.raw || '')) {
      cents = Number(tokens[centsCursor].raw);
      centsEnd = centsCursor + 1;
    } else {
      const parsedCents = parseUnder100(tokens, centsCursor);
      if (parsedCents && parsedCents.value < 100) {
        cents = parsedCents.value;
        centsEnd = parsedCents.end;
      }
    }
    if (cents !== null && (tokens[centsEnd]?.norm === 'centavos' || tokens[centsEnd]?.norm === 'centavo')) {
      finalValue += cents / 100;
      cursor = centsEnd + 1;
      hasMoneyMarker = true;
    }
    if (tokens[start - 1]?.norm === 'r$') hasMoneyMarker = true;
    return { start: tokens[start - 1]?.norm === 'r$' ? start - 1 : start, end: cursor, value: Math.round(finalValue * 100) / 100, hasMoneyMarker };
  };

  for (let i = 0; i < tokens.length; i += 1) {
    if (consumed[i]) continue;
    const token = tokens[i];

    if (/^\d/.test(token.raw) && !token.raw.includes('/')) {
      const value = parseNumericToken(token.raw);
      if (Number.isFinite(value) && value > 0) {
        // "52 e 90" como reais e centavos quando há contexto financeiro.
        if (Number.isInteger(value) && tokens[i + 1]?.norm === 'e' && /^\d{1,2}$/.test(tokens[i + 2]?.raw || '') &&
            /\b(gastei|paguei|comprei|recebi|ganhei|reais|valor|limite)\b/.test(normalized)) {
          candidates.push({ start: i, end: i + 3, value: value + Number(tokens[i + 2].raw) / 100, hasMoneyMarker: true });
        } else {
          candidates.push(finishCandidate(i, value, i + 1));
        }
      }
      continue;
    }

    if (!isNumberWord(token.norm)) continue;

    // Forma falada "cinquenta e dois e noventa" = 52,90.
    const first = parseUnder100(tokens, i);
    if (first && first.value > 0 && first.value < 100 && tokens[first.end]?.norm === 'e') {
      const second = parseUnder100(tokens, first.end + 1);
      const afterSecond = tokens[second?.end]?.norm;
      const moneyContext = /\b(gastei|paguei|comprei|recebi|ganhei|entrou|caiu|reais|valor|limite)\b/.test(normalized);
      if (second && second.value > 0 && second.value < 100 && moneyContext &&
          afterSecond !== 'mil' && !(afterSecond in ESCALAS)) {
        const candidate = finishCandidate(i, first.value + second.value / 100, second.end);
        candidate.hasMoneyMarker = true;
        candidates.push(candidate);
        continue;
      }
    }

    const parsed = parseWordNumberAt(tokens, i);
    if (parsed && parsed.value > 0) {
      // Só centavos: "cinquenta centavos".
      if (parsed.value < 100 && (tokens[parsed.end]?.norm === 'centavos' || tokens[parsed.end]?.norm === 'centavo')) {
        candidates.push({ start: i, end: parsed.end + 1, value: parsed.value / 100, hasMoneyMarker: true });
      } else {
        candidates.push(finishCandidate(i, parsed.value, parsed.end));
      }
    }
  }

  const valid = candidates
    .filter((candidate) => candidate.value > 0)
    .map((candidate) => ({ ...candidate, score: moneyCandidateScore(tokens, candidate, normalized) }))
    .sort((a, b) => b.score - a.score || a.start - b.start);

  const best = valid[0] || null;
  if (best) {
    for (let i = best.start; i < best.end; i += 1) consumed[i] = true;
  }
  return best;
}

function levenshtein(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return rows[a.length][b.length];
}

function categoryType(category) {
  const tipo = normalizeVoiceText(category?.tipo || '');
  return tipo === 'receita' || tipo === 'despesa' ? tipo : null;
}

function findExplicitCategory(tokens, consumed) {
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].norm !== 'categoria') continue;
    let start = i + 1;
    if (['de', 'da', 'do'].includes(tokens[start]?.norm) && !['receita', 'despesa'].includes(tokens[start + 1]?.norm)) {
      // "categoria de transporte" também é explícita.
      start += 1;
    }
    let end = start;
    const stopWords = new Set(['gastei', 'paguei', 'comprei', 'recebi', 'ganhei', 'ontem', 'hoje', 'amanha', 'com', 'limite', 'valor']);
    while (end < tokens.length && !consumed[end] && !stopWords.has(tokens[end].norm) && end - start < 5) end += 1;
    if (end > start) {
      return { name: titleCase(tokens.slice(start, end).map((t) => t.raw).join(' ')), start: i, end };
    }
  }
  return null;
}

function matchCategory(tokens, consumed, categories, tipo, normalized, explicit) {
  const usable = (categories || []).filter((category) => category && (category.nome || category.name));
  const sameType = usable.filter((category) => !categoryType(category) || categoryType(category) === tipo);
  const pool = sameType.length ? sameType : usable;

  if (explicit) {
    const wanted = normalizeVoiceText(explicit.name);
    const exact = pool.find((category) => normalizeVoiceText(category.nome || category.name) === wanted);
    if (exact) return { category: exact, source: 'explicit', score: 100 };
    const fuzzy = pool
      .map((category) => {
        const name = normalizeVoiceText(category.nome || category.name);
        const ratio = 1 - levenshtein(wanted, name) / Math.max(wanted.length, name.length, 1);
        return { category, ratio };
      })
      .sort((a, b) => b.ratio - a.ratio)[0];
    if (fuzzy && fuzzy.ratio >= 0.82) return { category: fuzzy.category, source: 'explicit-fuzzy', score: 92 };
    return { category: null, newCategoryName: explicit.name, source: 'explicit-new', score: 88 };
  }

  // Nome exato/parcial presente na frase, preferindo o nome mais longo.
  const phrase = ` ${tokens.map((t) => t.norm).join(' ')} `;
  const exactMatches = pool
    .map((category) => {
      const name = normalizeVoiceText(category.nome || category.name);
      return { category, name, found: name.length >= 3 && phrase.includes(` ${name} `) };
    })
    .filter((item) => item.found)
    .sort((a, b) => b.name.length - a.name.length);
  if (exactMatches.length) {
    const nameTokens = exactMatches[0].name.split(' ');
    for (let i = 0; i <= tokens.length - nameTokens.length; i += 1) {
      if (nameTokens.every((part, j) => tokens[i + j]?.norm === part)) {
        return { category: exactMatches[0].category, source: 'name', score: 96, span: [i, i + nameTokens.length] };
      }
    }
  }

  // Fuzzy simples por janela de palavras.
  let bestFuzzy = null;
  for (const category of pool) {
    const name = normalizeVoiceText(category.nome || category.name);
    const nameTokens = name.split(' ').filter(Boolean);
    if (!nameTokens.length || name.length < 4) continue;
    for (let i = 0; i <= tokens.length - nameTokens.length; i += 1) {
      if (consumed[i]) continue;
      const windowText = tokens.slice(i, i + nameTokens.length).map((t) => t.norm).join(' ');
      const ratio = 1 - levenshtein(windowText, name) / Math.max(windowText.length, name.length, 1);
      if (!bestFuzzy || ratio > bestFuzzy.ratio) bestFuzzy = { category, ratio, span: [i, i + nameTokens.length] };
    }
  }
  if (bestFuzzy && bestFuzzy.ratio >= 0.84) {
    return { category: bestFuzzy.category, source: 'fuzzy', score: 86, span: bestFuzzy.span };
  }

  // Inferência semântica: palavra falada -> categoria existente provável.
  let bestSemantic = null;
  for (const group of GRUPOS_SEMANTICOS) {
    const keyword = group.palavras.find((word) => ` ${normalized} `.includes(` ${word} `) || ` ${normalized} `.includes(` ${word}s `));
    if (!keyword) continue;
    for (const category of pool) {
      const name = normalizeVoiceText(category.nome || category.name);
      const nameTokens = name.split(' ');
      let score = 0;
      if (group.categorias.includes(name)) score = 90;
      else if (group.categorias.some((candidate) => nameTokens.includes(candidate) || name.includes(candidate))) score = 82;
      if (score && (!bestSemantic || score > bestSemantic.score)) {
        bestSemantic = { category, source: 'semantic', score, keyword };
      }
    }
  }
  if (bestSemantic) return bestSemantic;

  return { category: null, source: null, score: 0 };
}

function detectTipo(normalized, hintTipo) {
  let receita = 0;
  let despesa = 0;
  for (const phrase of RECEITA_FORTE) if (new RegExp(`\\b${phrase}\\b`).test(normalized)) receita += phrase === 'receita' ? 8 : 5;
  for (const phrase of DESPESA_FORTE) if (new RegExp(`\\b${phrase}\\b`).test(normalized)) despesa += phrase === 'despesa' ? 8 : 5;
  if (/\b(cliente|servico|instalacao)\b/.test(normalized) && /\b(recebi|entrou|caiu|pagou)\b/.test(normalized)) receita += 4;
  if (/\b(conta|boleto|fatura|aluguel|energia|internet)\b/.test(normalized) && !/\b(recebi|entrou)\b/.test(normalized)) despesa += 3;
  if (receita === despesa) {
    return { tipo: hintTipo === 'receita' ? 'receita' : 'despesa', explicit: false, score: 0 };
  }
  return receita > despesa
    ? { tipo: 'receita', explicit: true, score: receita - despesa }
    : { tipo: 'despesa', explicit: true, score: despesa - receita };
}

const DESCRIPTION_REMOVE = new Set([
  'por', 'favor', 'adiciona', 'adicionar', 'adicione', 'cria', 'criar', 'crie',
  'lanca', 'lancar', 'lance', 'registra', 'registrar', 'registre', 'coloca',
  'colocar', 'nova', 'novo', 'despesa', 'receita', 'transacao', 'lancamento',
  'gastei', 'gastou', 'paguei', 'pagou', 'comprei', 'comprou', 'recebi',
  'recebeu', 'ganhei', 'ganhou', 'entrou', 'caiu', 'vendi', 'valor', 'reais',
  'real', 'centavos', 'centavo', 'categoria'
]);

function buildDescription(tokens, consumed, categoryMatch) {
  const words = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (consumed[i]) continue;
    const norm = tokens[i].norm;
    if (DESCRIPTION_REMOVE.has(norm)) continue;
    if (norm === 'foi' && tokens[i + 1]?.norm === 'de') continue;
    words.push(tokens[i].raw);
  }
  while (words.length && ['de', 'da', 'do', 'em', 'no', 'na', 'com', 'para', 'por', 'a', 'o', 'um', 'uma'].includes(normalizeVoiceText(words[0]))) words.shift();
  while (words.length && ['de', 'da', 'do', 'em', 'no', 'na', 'com', 'para', 'por', 'e'].includes(normalizeVoiceText(words[words.length - 1]))) words.pop();
  let description = sentenceCase(words.join(' '));
  if (!description && categoryMatch?.category) description = sentenceCase(categoryMatch.category.nome || categoryMatch.category.name);
  if (!description && categoryMatch?.newCategoryName) description = sentenceCase(categoryMatch.newCategoryName);
  return description;
}

function buildCategoryName(tokens, consumed) {
  const normAt = (index) => tokens[index]?.norm || '';
  const isType = (word) => word === 'receita' || word === 'despesa';
  const isConnector = (word) => ['de', 'da', 'do', 'das', 'dos'].includes(word);

  // Uma frase de limite antes do nome é estrutural somente quando aponta
  // para um valor já consumido (ex.: "com limite de cem reais chamada X").
  // Assim, um nome legítimo como "Limite de Crédito" não é apagado.
  const isStructuralLimit = (index) => {
    if (normAt(index) !== 'limite') return false;
    let cursor = index + 1;
    if (isConnector(normAt(cursor)) || normAt(cursor) === 'valor') cursor += 1;
    if (isConnector(normAt(cursor))) cursor += 1;
    return !!consumed[cursor] || normAt(cursor) === 'r$' ||
      /^\d/.test(tokens[cursor]?.raw || '') || isNumberWord(normAt(cursor));
  };

  const prefixWords = new Set([
    'por', 'favor', 'pra', 'para', 'mim', 'eu', 'quero', 'preciso', 'ai',
    'cria', 'criar', 'crie', 'adiciona', 'adicionar', 'adicione', 'inclui',
    'incluir', 'inclua', 'cadastra', 'cadastrar', 'cadastre', 'coloca',
    'colocar', 'coloque', 'faz', 'fazer', 'faca', 'nova', 'novo', 'uma',
    'um', 'a', 'o', 'categoria', 'com', 'sem', 'valor'
  ]);

  let start = 0;
  while (start < tokens.length) {
    if (consumed[start]) {
      start += 1;
      continue;
    }
    const word = normAt(start);
    const next = normAt(start + 1);
    const afterNext = normAt(start + 2);

    // "chamada X" / "com o nome X": tudo depois do marcador é o nome,
    // mesmo que comece com palavra que também poderia ser comando.
    if (word === 'chamada' || word === 'chamado') {
      start += 1;
      if (isConnector(normAt(start))) start += 1;
      break;
    }
    if (word === 'com' && next === 'o' && afterNext === 'nome') {
      start += 3;
      if (isConnector(normAt(start))) start += 1;
      break;
    }
    if (word === 'com' && next === 'nome') {
      start += 2;
      if (isConnector(normAt(start))) start += 1;
      break;
    }
    if (word === 'nome' && (next === 'e' || isConnector(next))) {
      start += 2;
      break;
    }

    if (word === 'por' && next === 'favor') { start += 2; continue; }
    if ((word === 'pra' || word === 'para') && next === 'mim') { start += 2; continue; }
    if (isConnector(word) && next === 'tipo' && isType(afterNext)) { start += 3; continue; }
    if (word === 'tipo' && isType(next)) { start += 2; continue; }
    if (isConnector(word) && isType(next)) { start += 2; continue; }
    if (word === 'sem' && next === 'limite') { start += 2; continue; }
    if (isStructuralLimit(start)) { start += 1; continue; }
    if (isConnector(word)) { start += 1; continue; }
    if (isType(word)) { start += 1; continue; }
    if (prefixWords.has(word)) { start += 1; continue; }
    break;
  }

  const words = [];
  for (let i = start; i < tokens.length; i += 1) {
    if (consumed[i]) break;
    const word = normAt(i);
    const next = normAt(i + 1);
    const afterNext = normAt(i + 2);

    if (word === 'por' && next === 'favor') break;
    if ((word === 'pra' || word === 'para') && next === 'mim') break;
    if (word === 'limite' && (words.length || isStructuralLimit(i))) break;
    if (word === 'sem' && next === 'limite' && words.length) break;
    if (word === 'com' && (next === 'limite' || next === 'valor')) break;
    if (isConnector(word) && next === 'tipo' && isType(afterNext)) break;
    if (word === 'tipo' && isType(next)) break;
    if (isConnector(word) && isType(next) &&
        (i + 2 >= tokens.length || consumed[i + 2] || ['limite', 'com', 'sem'].includes(afterNext))) break;
    if (isType(word) && words.length &&
        (i + 1 >= tokens.length || consumed[i + 1] || ['limite', 'com', 'sem'].includes(next))) break;
    // Conector solto antes do valor/fim: "Transporte de 100 reais".
    if (['de', 'da', 'do', 'com', 'para', 'por'].includes(word) &&
        (i + 1 >= tokens.length || consumed[i + 1])) break;

    words.push(tokens[i].raw);
  }

  while (words.length && ['de', 'da', 'do', 'das', 'dos', 'com', 'para', 'por', 'e']
    .includes(normalizeVoiceText(words[words.length - 1]))) words.pop();
  return titleCase(words.join(' '));
}

export function interpretVoiceCommand(transcript, options = {}) {
  const categories = options.categories || [];
  const now = options.now instanceof Date ? options.now : new Date();
  const hint = options.hint || options.type || null;
  const tokens = tokenize(transcript);
  const normalized = tokens.map((token) => token.norm).join(' ');
  const consumed = new Array(tokens.length).fill(false);

  if (!tokens.length) {
    return {
      intent: 'unknown', transcript: String(transcript || ''), normalized,
      tipo: 'despesa', valor: null, limite: null, descricao: '', nome: '',
      data: formatLocalDate(now), categoriaId: null, categoriaNome: null,
      categoriaNovaNome: null, confianca: 0, faltantes: ['frase'], resumo: 'Não entendi a frase.'
    };
  }

  if (/\b(saldo|quanto eu tenho|quanto tenho)\b/.test(normalized)) {
    return {
      intent: 'query', transcript, normalized, tipo: null, valor: null, limite: null,
      descricao: '', nome: '', data: formatLocalDate(now), categoriaId: null,
      categoriaNome: null, categoriaNovaNome: null, confianca: 0.9, faltantes: [],
      resumo: 'Consulta de saldo.'
    };
  }

  const categoryCreation = hint === 'category' ||
    /\b(cria|criar|crie|adiciona|adicionar|adicione|inclui|incluir|inclua|cadastra|cadastrar|cadastre|quero|preciso|nova|novo)\b[^.]*\bcategoria\b/.test(normalized) ||
    /^(uma |um )?categoria\b/.test(normalized) ||
    /^nova categoria\b/.test(normalized) ||
    /\bcategoria\b[^.]*\b(chamada|chamado|com o nome|com limite|sem limite)\b/.test(normalized);
  const transactionVerb = /\b(gastei|paguei|comprei|recebi|ganhei|entrou|caiu|vendi)\b/.test(normalized);
  const intent = categoryCreation && !transactionVerb ? 'category' : 'transaction';

  const dateInfo = extractDate(tokens, consumed, now, normalized);
  const money = extractMoney(tokens, consumed, normalized);
  const tipoInfo = detectTipo(normalized, options.hintTipo);

  if (intent === 'category') {
    const tipo = /\breceita\b/.test(normalized) ? 'receita' : 'despesa';
    const nome = buildCategoryName(tokens, consumed);
    const limite = /\bsem limite\b/.test(normalized) ? null : (money?.value ?? null);
    const faltantes = [];
    if (!nome) faltantes.push('nome da categoria');
    const confianca = nome ? (limite !== null ? 0.94 : 0.88) : 0.35;
    return {
      intent, transcript, normalized, tipo, valor: null, limite,
      descricao: '', nome, data: formatLocalDate(dateInfo?.date || now),
      categoriaId: null, categoriaNome: nome || null, categoriaNovaNome: nome || null,
      confianca, faltantes,
      resumo: nome
        ? `Nova categoria de ${tipo}: ${nome}${limite !== null ? `, limite de R$ ${limite.toFixed(2).replace('.', ',')}` : ', sem limite'}.`
        : 'Não entendi o nome da categoria.'
    };
  }

  const explicit = findExplicitCategory(tokens, consumed);
  if (explicit) {
    for (let i = explicit.start; i < explicit.end; i += 1) consumed[i] = true;
  }
  const categoryMatch = matchCategory(tokens, consumed, categories, tipoInfo.tipo, normalized, explicit);
  if (categoryMatch.span) {
    // Em "material de trabalho", o nome da categoria faz parte da descrição.
    const before = tokens[categoryMatch.span[0] - 1]?.norm;
    const keepInDescription = ['de', 'da', 'do'].includes(before) && categoryMatch.span[0] > 2;
    if (!keepInDescription) {
      for (let i = categoryMatch.span[0]; i < categoryMatch.span[1]; i += 1) consumed[i] = true;
    }
  }
  const descricao = buildDescription(tokens, consumed, categoryMatch);
  const valor = money?.value ?? null;
  const faltantes = [];
  if (valor === null) faltantes.push('valor');
  if (!descricao) faltantes.push('descrição');
  if (!categoryMatch.category && !categoryMatch.newCategoryName) faltantes.push('categoria');

  let confianca = 0.34;
  if (valor !== null) confianca += 0.26;
  if (descricao) confianca += 0.14;
  if (categoryMatch.category || categoryMatch.newCategoryName) confianca += 0.16;
  if (tipoInfo.explicit) confianca += 0.08;
  if (dateInfo) confianca += 0.03;
  confianca = Math.min(0.98, Math.round(confianca * 100) / 100);

  const categoriaNome = categoryMatch.category
    ? (categoryMatch.category.nome || categoryMatch.category.name)
    : (categoryMatch.newCategoryName || null);
  const data = formatLocalDate(dateInfo?.date || now);
  const valorTexto = valor !== null ? `R$ ${valor.toFixed(2).replace('.', ',')}` : 'valor a definir';
  const resumo = `${tipoInfo.tipo === 'receita' ? 'Receita' : 'Despesa'} de ${valorTexto}` +
    `${descricao ? ` — ${descricao}` : ''}` +
    `${categoriaNome ? ` · categoria ${categoriaNome}${categoryMatch.newCategoryName ? ' (nova)' : ''}` : ''}` +
    ` · ${data.split('-').reverse().join('/')}.`;

  return {
    intent, transcript, normalized, tipo: tipoInfo.tipo, tipoExplicito: tipoInfo.explicit,
    valor, limite: null, descricao, nome: '', data,
    categoriaId: categoryMatch.category?.id || null,
    categoriaNome,
    categoriaNovaNome: categoryMatch.newCategoryName || null,
    categoriaFonte: categoryMatch.source,
    confianca, faltantes, resumo
  };
}

export function chooseBestVoiceAlternative(alternatives, options = {}) {
  const list = (alternatives || []).map((item) => {
    const transcript = typeof item === 'string' ? item : (item?.transcript || '');
    let recognitionConfidence = typeof item === 'object' ? Number(item.confidence) : NaN;
    if (!Number.isFinite(recognitionConfidence)) recognitionConfidence = 0.65;
    if (recognitionConfidence > 1) recognitionConfidence /= 100;
    const interpretation = interpretVoiceCommand(transcript, options);
    const score = interpretation.confianca * 0.78 + recognitionConfidence * 0.22 -
      interpretation.faltantes.length * 0.025;
    return { transcript, confidence: recognitionConfidence, interpretation, score };
  }).filter((item) => item.transcript.trim());
  list.sort((a, b) => b.score - a.score);
  return list[0] || null;
}
