// IA local do Servo Finanças: interpretação e aprendizado neste
// aparelho, sem rede nem modelo pesado. O ditado por voz é do
// navegador/teclado e segue as regras do aparelho/sistema.
// - Categoria: classificador Naive Bayes treinado na hora com o
//   histórico do próprio orçamento (aprendizado no aparelho).
// - Lançamento por texto/voz: interpreta a frase localmente.
// - Suspeitos: estatística do próprio histórico (mediana/desvio).
// - Resumo/sugestões: texto montado só com números já calculados
//   pelo app — a IA nunca inventa valor.
// - Ajuda: casa a pergunta com os tópicos do guia, no aparelho.
// Quem salva continua sendo o fluxo normal, sempre com confirmação.
import { normalizarTexto, dataTx, fmtReais, acharDuplicada, sugerirCategoria } from '../melhorias/melhorias.js';
import { interpretVoiceCommand } from '../voice/voiceInterpreter.js';

export const IA_PREF_KEY = 'servo-ia-local-ativa';
export function iaAtiva() {
  try { return localStorage.getItem(IA_PREF_KEY) !== '0'; } catch { return true; }
}
export function definirIaAtiva(ativa) {
  try { localStorage.setItem(IA_PREF_KEY, ativa ? '1' : '0'); } catch {}
  return ativa;
}

// Voz é controle separado: desligar a voz não desliga a IA de texto,
// e desligar a IA geral desliga tudo (entrada some do botão +).
export const IA_VOZ_KEY = 'servo-ia-voz-ativa';
export function iaVozAtiva() {
  try { return localStorage.getItem(IA_VOZ_KEY) !== '0'; } catch { return true; }
}
export function definirIaVozAtiva(ativa) {
  try { localStorage.setItem(IA_VOZ_KEY, ativa ? '1' : '0'); } catch {}
  return ativa;
}

// Privacidade curta mostrada só na primeira vez que abre Falar ou escrever.
export const IA_PRIVACIDADE_KEY = 'servo-ia-privacidade-vista-v1';
export function privacidadeIaVista() {
  try { return localStorage.getItem(IA_PRIVACIDADE_KEY) === '1'; } catch { return false; }
}
export function marcarPrivacidadeIaVista() {
  try { localStorage.setItem(IA_PRIVACIDADE_KEY, '1'); } catch {}
}

// Texto de privacidade preciso: interpretação/aprendizado são locais;
// o ditado (microfone do navegador ou do teclado) segue as regras do
// aparelho/sistema e pode usar o serviço de ditado dele — não prometer
// 100% local para a voz.
export const PRIVACIDADE_IA_CURTA =
  'A frase é entendida neste aparelho e nada salva sem você confirmar. ' +
  'Se usar o microfone ou o ditado do teclado, a voz segue as regras do seu aparelho/sistema.';
export const PRIVACIDADE_IA_COMPLETA =
  'Interpretação da frase, sugestão de categoria, aprendizado das suas correções, ' +
  'resumo e alerta de suspeito rodam neste aparelho, sem enviar seus lançamentos para fora. ' +
  'Já o ditado por voz — microfone do navegador ou ditado do teclado — depende do aparelho/sistema ' +
  'e pode usar o serviço de ditado dele; por isso a voz não é prometida como 100% local. ' +
  'Nada salva sem a sua confirmação na prévia.';

// ---------- Aprendizado local reversível ----------
// Correção de categoria vira associação descrição -> categoria guardada
// só neste aparelho. Dá para ver e apagar em Configurações → IA local.
export const IA_APRENDIZADO_KEY = 'servo-ia-aprendizado-v1';
export const IA_RECENTES_KEY = 'servo-ia-frases-recentes-v1';
export const IA_SUSPEITOS_KEY = 'servo-ia-suspeitos-ocultos-v1';

function lerJsonLocal(chave, padrao) {
  try {
    const v = JSON.parse(localStorage.getItem(chave) || 'null');
    return v ?? padrao;
  } catch { return padrao; }
}
function gravarJsonLocal(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch {}
}

export function lerAprendizadoIa() {
  const v = lerJsonLocal(IA_APRENDIZADO_KEY, []);
  return Array.isArray(v) ? v.filter((a) => a && a.descricao && a.categoriaId) : [];
}

export function aprenderCategoriaIa(descricao, categoria, tipo = 'despesa') {
  const chave = normalizarTexto(descricao);
  if (!chave || !categoria?.id) return null;
  const lista = lerAprendizadoIa().filter(
    (a) => !(normalizarTexto(a.descricao) === chave && (a.tipo || 'despesa') === tipo));
  const item = {
    descricao: String(descricao).trim(), categoriaId: categoria.id,
    categoriaNome: categoria.nome || '', tipo, atualizadoEm: new Date().toISOString(),
  };
  lista.unshift(item);
  gravarJsonLocal(IA_APRENDIZADO_KEY, lista.slice(0, 60));
  return item;
}

export function esquecerAprendizadoIa(descricao, tipo = 'despesa') {
  const chave = normalizarTexto(descricao);
  const lista = lerAprendizadoIa().filter(
    (a) => !(normalizarTexto(a.descricao) === chave && (a.tipo || 'despesa') === tipo));
  gravarJsonLocal(IA_APRENDIZADO_KEY, lista);
  return lista;
}

export function frasesRecentesIa() {
  const v = lerJsonLocal(IA_RECENTES_KEY, []);
  return Array.isArray(v) ? v.filter((f) => typeof f === 'string' && f.trim()).slice(0, 3) : [];
}
export function guardarFraseRecenteIa(frase) {
  const f = String(frase || '').trim();
  if (f.length < 4) return frasesRecentesIa();
  const lista = [f, ...frasesRecentesIa().filter((x) => normalizarTexto(x) !== normalizarTexto(f))].slice(0, 3);
  gravarJsonLocal(IA_RECENTES_KEY, lista);
  return lista;
}

// Suspeito dispensado: "está correto" vale para aquele lançamento;
// "ignorar neste mês" vale só para o mês analisado. Fica neste aparelho.
export function lerSuspeitosOcultosIa() {
  const v = lerJsonLocal(IA_SUSPEITOS_KEY, []);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
}
export function marcarSuspeitoIa(id, acao, ano, mes) {
  if (!id) return lerSuspeitosOcultosIa();
  const chave = acao === 'mes' ? `mes:${ano}-${String(mes).padStart(2, '0')}:${id}` : `ok:${id}`;
  const lista = [...new Set([chave, ...lerSuspeitosOcultosIa()])].slice(0, 200);
  gravarJsonLocal(IA_SUSPEITOS_KEY, lista);
  return lista;
}
function suspeitoOculto(id, ano, mes, ocultos) {
  const lista = ocultos || lerSuspeitosOcultosIa();
  return lista.includes(`ok:${id}`) ||
    lista.includes(`mes:${ano}-${String(mes).padStart(2, '0')}:${id}`);
}

// O que a IA guarda neste aparelho (para Configurações mostrar/apagar).
export function resumoDadosIaLocal() {
  return {
    aprendizado: lerAprendizadoIa(),
    frasesRecentes: frasesRecentesIa(),
    suspeitosOcultos: lerSuspeitosOcultosIa().length,
  };
}
export function apagarDadosIaLocal() {
  const antes = resumoDadosIaLocal();
  for (const chave of [IA_APRENDIZADO_KEY, IA_RECENTES_KEY, IA_SUSPEITOS_KEY]) {
    try { localStorage.removeItem(chave); } catch {}
  }
  return {
    aprendizado: antes.aprendizado.length,
    frasesRecentes: antes.frasesRecentes.length,
    suspeitosOcultos: antes.suspeitosOcultos,
  };
}
export const apagarAprendizadoIa = apagarDadosIaLocal;


const tokens = (s) => normalizarTexto(s).split(' ').filter((t) => t.length >= 3);
const valorAbs = (t) => Math.abs(parseFloat(t?.valor) || 0);

// ---------- 1) Categoria aprendida (Naive Bayes no aparelho) ----------
// Treina com as descrições já categorizadas do orçamento e prevê a
// categoria de uma descrição nova, com confiança. Sem histórico
// suficiente ou confiança baixa, devolve null (sem chute).
function rankingCategoriasAprendidas(descricao, categorias = [], transacoes = [], tipo = 'despesa') {
  const desc = normalizarTexto(descricao);
  const meus = tokens(descricao);
  if (!desc || !meus.length) return null;
  const cats = (categorias || []).filter((c) => c && c.id && (!c.tipo || c.tipo === tipo));
  if (!cats.length) return null;
  const porId = new Map(cats.map((c) => [c.id, c]));

  const docsPorCat = new Map(); // id -> nº de lançamentos
  const palavraPorCat = new Map(); // id -> Map(palavra -> contagem)
  const vocab = new Set();
  let totalDocs = 0;
  for (const t of transacoes || []) {
    if (!t?.categoriaId || !porId.has(t.categoriaId)) continue;
    if (tipo && t.tipo && t.tipo !== tipo) continue;
    const tk = tokens(t.descricao);
    if (!tk.length) continue;
    totalDocs++;
    docsPorCat.set(t.categoriaId, (docsPorCat.get(t.categoriaId) || 0) + 1);
    if (!palavraPorCat.has(t.categoriaId)) palavraPorCat.set(t.categoriaId, new Map());
    const mapa = palavraPorCat.get(t.categoriaId);
    for (const w of tk) { mapa.set(w, (mapa.get(w) || 0) + 1); vocab.add(w); }
  }
  if (totalDocs < 5 || docsPorCat.size < 2) return null;
  // Precisa de pelo menos uma palavra conhecida do histórico.
  if (!meus.some((w) => vocab.has(w))) return null;

  const V = Math.max(vocab.size, 1);
  const escores = [];
  for (const [id, docs] of docsPorCat) {
    const mapa = palavraPorCat.get(id);
    const totalPalavras = [...mapa.values()].reduce((s, n) => s + n, 0);
    let log = Math.log(docs / totalDocs);
    for (const w of meus) {
      log += Math.log(((mapa.get(w) || 0) + 1) / (totalPalavras + V));
    }
    escores.push({ id, log });
  }
  escores.sort((a, b) => b.log - a.log);
  const max = escores[0].log;
  const soma = escores.reduce((s, e) => s + Math.exp(e.log - max), 0) || 1;
  return escores.map((e) => ({
    categoriaId: e.id,
    nome: porId.get(e.id).nome || '',
    log: e.log,
    confianca: Math.round((Math.exp(e.log - max) / soma) * 100),
  }));
}

export function categoriaAprendida(descricao, categorias = [], transacoes = [], tipo = 'despesa') {
  const ranking = rankingCategoriasAprendidas(descricao, categorias, transacoes, tipo);
  if (!ranking?.length) return null;
  const [melhor, segundo] = ranking;
  if (melhor.confianca < 55) return null;
  if (segundo && melhor.log - segundo.log < 0.35) return null;
  return {
    categoriaId: melhor.categoriaId,
    nome: melhor.nome,
    motivo: 'IA local, pelo seu histórico',
    confianca: melhor.confianca,
  };
}

// Até 3 sugestões de categoria em chips, cada uma com motivo simples.
// Ordem: correção que você já fez neste aparelho, histórico parecido,
// aprendizado estatístico. Nunca troca sozinha depois da sua escolha:
// quem chama só pré-seleciona a primeira, visível e fácil de trocar.
function exemploParecido(descricao, categoriaId, transacoes) {
  const meus = new Set(tokens(descricao));
  const contagem = new Map();
  for (const t of transacoes || []) {
    if (t?.categoriaId !== categoriaId || !t.descricao) continue;
    if (!tokens(t.descricao).some((w) => meus.has(w))) continue;
    contagem.set(t.descricao, (contagem.get(t.descricao) || 0) + 1);
  }
  const [exemplo] = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  return exemplo || '';
}

export function categoriasSugeridasIa(descricao, categorias = [], transacoes = [], tipo = 'despesa', aprendizado = null) {
  const desc = normalizarTexto(descricao);
  if (!desc) return [];
  const cats = (categorias || []).filter((c) => c && c.id && (!c.tipo || c.tipo === tipo));
  const porId = new Map(cats.map((c) => [c.id, c]));
  const saida = [];
  const adicionar = (item) => {
    if (!item?.categoriaId || !porId.has(item.categoriaId)) return;
    if (saida.some((x) => x.categoriaId === item.categoriaId)) return;
    saida.push({ nome: porId.get(item.categoriaId).nome || item.nome || '', ...item });
  };

  // 1) Correção anterior neste aparelho (exata ou descrição contida).
  const aprendidos = aprendizado || lerAprendizadoIa();
  for (const a of aprendidos) {
    if ((a.tipo || 'despesa') !== tipo) continue;
    const chave = normalizarTexto(a.descricao);
    if (chave === desc || (chave.length >= 4 && (desc.includes(chave) || chave.includes(desc)))) {
      adicionar({
        categoriaId: a.categoriaId, confianca: 98,
        motivo: 'você corrigiu para esta categoria antes, neste aparelho',
      });
    }
  }
  // 2) Histórico parecido / palavra conhecida.
  const historico = sugerirCategoria(descricao, categorias, transacoes, tipo);
  if (historico) {
    const exemplo = exemploParecido(descricao, historico.categoriaId, transacoes);
    adicionar({
      ...historico, confianca: 90,
      motivo: exemplo
        ? `parecido com “${exemplo}” do seu histórico`
        : 'palavra da descrição combina com esta categoria',
    });
  }
  // 3) Aprendizado estatístico do orçamento (pode ser compartilhado:
  // o histórico que ensina é o do orçamento aberto).
  for (const r of rankingCategoriasAprendidas(descricao, categorias, transacoes, tipo) || []) {
    if (r.confianca < 20) continue;
    const exemplo = exemploParecido(descricao, r.categoriaId, transacoes);
    adicionar({
      categoriaId: r.categoriaId, confianca: r.confianca,
      motivo: exemplo
        ? `parecido com “${exemplo}” do histórico deste orçamento`
        : 'pelo histórico deste orçamento',
    });
    if (saida.length >= 3) break;
  }
  return saida.slice(0, 3);
}

// ---------- 2) Lançamentos suspeitos ----------
// Compara cada lançamento do mês com o padrão do próprio histórico:
// valor muito acima do normal da categoria, duplicada provável,
// sem categoria, receita/despesa trocada pelo sinal, valor redondo
// gigante. Só aponta para conferir — nunca apaga nem altera nada.
function mediana(nums) {
  if (!nums.length) return 0;
  const o = [...nums].sort((a, b) => a - b);
  const meio = Math.floor(o.length / 2);
  return o.length % 2 ? o[meio] : (o[meio - 1] + o[meio]) / 2;
}

export function lancamentosSuspeitos(transacoes = [], categorias = [], ano, mes, opcoes = {}) {
  const agora = new Date();
  const a = ano || agora.getFullYear();
  const m = mes || agora.getMonth() + 1;
  const nomeCat = (id) => (categorias || []).find((c) => c.id === id)?.nome || '';
  const doMes = (transacoes || []).filter((t) => {
    const d = dataTx(t);
    return d && d.getFullYear() === a && d.getMonth() + 1 === m;
  });
  // Padrão por categoria usando todo o histórico (fora o próprio mês
  // quando há base; senão o mês inteiro).
  const historicoPorCat = new Map();
  for (const t of transacoes || []) {
    if (!t?.categoriaId || t.tipo === 'receita') continue;
    if (!historicoPorCat.has(t.categoriaId)) historicoPorCat.set(t.categoriaId, []);
    historicoPorCat.get(t.categoriaId).push(valorAbs(t));
  }
  const suspeitos = [];
  for (const t of doMes) {
    const motivos = [];
    const v = valorAbs(t);
    if (t.tipo !== 'receita' && t.categoriaId) {
      const base = (historicoPorCat.get(t.categoriaId) || []).filter((x) => x !== v);
      if (base.length >= 4) {
        const med = mediana(base);
        if (med > 0 && v >= med * 6 && v - med >= 200) {
          motivos.push(`valor ${fmtReais(v)} é ${Math.round(v / med)}x o normal de ${nomeCat(t.categoriaId) || 'esta categoria'} (mediana ${fmtReais(med)})`);
        }
      }
    }
    if (!t.categoriaId) motivos.push('sem categoria');
    const bruto = parseFloat(t.valor);
    if (t.tipo === 'despesa' && bruto < 0) motivos.push('despesa com valor negativo — confira o tipo');
    if (t.tipo === 'receita' && bruto < 0) motivos.push('receita com valor negativo — confira o tipo');
    if (v >= 50000 && v % 1000 === 0) motivos.push('valor redondo muito alto — confira se não é saldo/limite lido como valor');
    const dup = acharDuplicada(t, doMes, { dias: 3 });
    if (dup) motivos.push('parece duplicado de outro lançamento próximo');
    if (motivos.length && !suspeitoOculto(t.id || '', a, m, opcoes.ocultos)
        && !(dup && suspeitoOculto(dup.id || '', a, m, opcoes.ocultos))) {
      const d = dataTx(t);
      suspeitos.push({
        id: t.id || '', descricao: t.descricao || '(sem descrição)',
        valor: v, tipo: t.tipo || 'despesa', motivos,
        data: d ? d.toISOString().slice(0, 10) : '',
        duplicadoDe: dup?.id || '',
        par: dup ? {
          id: dup.id || '', descricao: dup.descricao || '(sem descrição)',
          valor: valorAbs(dup),
          data: dataTx(dup) ? dataTx(dup).toISOString().slice(0, 10) : '',
        } : null,
      });
    }
  }
  // Par duplicado aparece uma vez só, com os dois lado a lado (par).
  const vistos = new Set();
  const unicos = suspeitos.filter((item) => {
    if (item.duplicadoDe && vistos.has(item.duplicadoDe)) return false;
    if (item.id) vistos.add(item.id);
    return true;
  });
  return unicos.slice(0, 8);
}

// ---------- 3) Resumo do mês em linguagem simples ----------
// Só usa números já calculados (resumo/análise). Sem inventar valor.
// Resumo em no máximo 3 linhas: resultado, maior causa, próxima ação.
// Sem repetir a parede de números que já está no resto da Análise.
export function resumoIaLinhas({ resumo, analise, nomeMes } = {}) {
  if (!resumo || !resumo.quantidade) {
    return ['Ainda não há lançamentos neste mês para eu resumir. Lance receitas e despesas que eu acompanho daqui.'];
  }
  const linhas = [];
  linhas.push(
    `Em ${nomeMes || 'este mês'}, entraram ${fmtReais(resumo.receitas)} e saíram ${fmtReais(resumo.despesas)}. ` +
    (resumo.saldo >= 0 ? `Sobrou ${fmtReais(resumo.saldo)}.` : `Faltou ${fmtReais(Math.abs(resumo.saldo))} para fechar no zero.`));
  const top = resumo.despesasPorCategoria?.[0];
  if (top) {
    linhas.push(`Onde mais foi: ${top.categoria}, ${fmtReais(top.total)} (${top.percentual.toFixed(0)}% dos gastos).`);
  } else if (analise?.comparacao?.temBase && analise.comparacao.despesas !== null
      && Math.abs(analise.comparacao.despesas) >= 5) {
    const v = analise.comparacao.despesas;
    linhas.push(`Despesas ${v > 0 ? 'subiram' : 'caíram'} ${Math.abs(v).toFixed(0)}% vs mês anterior.`);
  }
  if (analise?.ritmo?.ehMesCorrente && analise.ritmo.livre !== null && analise.ritmo.livre < 0) {
    linhas.push(`Próxima ação: recupere cerca de ${fmtReais(analise.ritmo.recuperarPorDia)} por dia para zerar o mês já reservando as contas que ainda vencem.`);
  } else if (analise?.ritmo?.ehMesCorrente && analise.ritmo.podeGastarPorDia !== null) {
    linhas.push(`Próxima ação: segure ${fmtReais(analise.ritmo.podeGastarPorDia)} por dia nos gastos variáveis e o mês fecha no azul.`);
  } else if (analise?.recomendacoes?.[0]) {
    linhas.push(`Próxima ação: ${analise.recomendacoes[0]}`);
  }
  return linhas.slice(0, 3);
}

export function resumoIaTexto(entrada = {}) {
  return resumoIaLinhas(entrada).join(' ');
}

// Sugestões acionáveis a partir da análise já calculada.
export function sugestoesIa(analise) {
  if (!analise) return [];
  const saida = [];
  for (const rec of analise.recomendacoes || []) saida.push(rec);
  for (const al of analise.alertas || []) {
    if (al.nivel === 'critico' || al.nivel === 'atencao') saida.push(al.texto);
  }
  return [...new Set(saida)].slice(0, 5);
}

// ---------- 4) Ajuda: pergunta -> tópico do guia ----------
// Casa palavras da pergunta com assuntos conhecidos, no aparelho.
// Devolve a resposta curta e o título do tópico para abrir no guia.
const AJUDA = [
  [/saldo livre|posso gastar|quanto posso/, '💚 Saldo Livre Real: posso gastar hoje?', 'O Saldo Livre fica na aba Análise e já reserva recorrentes, parcelas, vencimentos e meta. Toque no número para ver a conta item por item.'],
  [/fatura|cartao|limite|fechamento|melhor dia/, '💳 Fatura sob controle: cartões e limite livre', 'Cadastre o cartão em Configurações → Cartões. A fatura completa fica na aba Análise; em Compromissos você simula em qual fatura a compra cai.'],
  [/recorrente|assinatura|todo mes|aluguel/, '💳 À vista, parcelada ou recorrente', 'Recorrente é liga/desliga, sem quantidade: repete todo mês até você desativar em Compromissos.'],
  [/parcela|parcelad|vezes/, '💳 À vista, parcelada ou recorrente', 'Parcelada: informe as vezes e se o valor é o total ou o de cada parcela. O app lança mês a mês.'],
  [/foto|comprovante|pdf|whatsapp|colar|pix/, '📷 Foto, PDF ou colar do WhatsApp', 'Toque no + → Adicionar foto/PDF ou Colar do WhatsApp. A leitura é no aparelho e nada salva antes de você confirmar.'],
  [/compartilh|convid|id do orcamento|pedido de acesso|membro/, '👥 Orçamentos: criar, compartilhar e entrar', 'Convide pelo e-mail em Configurações → Orçamentos, ou passe o ID: gera pedido e só entra com aprovação do dono.'],
  [/meta|guardar|poupar|viagem/, '📊 Dashboard, análise e metas', 'Metas ficam no Dashboard e em Transações, sincronizadas para quem compartilha o orçamento.'],
  [/categoria/, '🗂️ Categorias', 'Crie e edite na aba Categorias. A IA local sugere a categoria pelo seu histórico, sem sair do aparelho.'],
  [/reset|excluir orcamento|apagar tudo|zerar/, '🧹 Resetar ou excluir orçamento', 'Só o dono, em Configurações → Orçamentos, confirmando com o nome do orçamento.'],
  [/biometria|face id|digital|seguranca/, '🔐 Biometria e tema', 'Ative em Configurações → Segurança. O login continua sendo o Google.'],
  [/export|backup|csv|excel|relatorio/, '🔎 Transações: buscar e exportar', 'Em Transações → Exportar: CSV, Excel, PDF ou backup. Guarde em lugar seguro.'],
  [/notific|aviso/, '🔔 Notificações', 'Avisos do orçamento compartilhado ficam na aba Notificações; ative neste aparelho em Configurações.'],
  [/ia|inteligencia|privacidade|meus dados|voz|microfone|ditado/, '🤖 IA local: o que ela faz', 'A interpretação da frase e o aprendizado rodam neste aparelho. O ditado por voz (microfone do navegador ou do teclado) segue as regras do aparelho/sistema. Nada salva sem sua confirmação.'],
  [/lancar|adicionar|despesa|receita|gastei|recebi|falar ou escrever/, '➕ Lançar despesa ou receita', 'Toque no + e escolha Despesa ou Receita. Ou toque em “Falar ou escrever”, fale ou escreva “gastei 50 no mercado ontem”, confira a prévia e salve ali mesmo.'],
];

export const PERGUNTAS_RAPIDAS_IA = [
  'Como funciona o Saldo Livre?',
  'Como lanço falando ou escrevendo?',
  'Parcelada ou recorrente?',
  'Como cadastro um cartão?',
  'Como compartilho o orçamento?',
  'A IA guarda meus dados onde?',
];

export function responderAjuda(pergunta) {
  const p = normalizarTexto(pergunta);
  if (!p) return null;
  for (const [padrao, topico, resposta] of AJUDA) {
    if (padrao.test(p)) return { topico, resposta };
  }
  return {
    topico: null,
    resposta: 'Não achei isso no guia. Abra Configurações → Aprender a usar para ver todos os assuntos, ou chame o suporte do Grupo Servo no WhatsApp (71) 99200-3106.',
  };
}

// ---------- 5) Interpretação do comprovante (pós-OCR) ----------
// Depois da leitura da foto/PDF, a IA confere o que foi entendido:
// valor fora do padrão, possível saldo/limite, duplicada provável e
// categoria aprendida. Só avisa na prévia; quem confirma é a pessoa.
export function conferirComprovante({ descricao, valor, tipo = 'despesa', data } = {}, transacoes = [], categorias = []) {
  const avisos = [];
  const v = Math.abs(parseFloat(valor) || 0);
  if (v >= 50000 && v % 1000 === 0) {
    avisos.push('Valor redondo muito alto: confira se não é saldo ou limite do comprovante, e não o valor da compra.');
  }
  const dup = acharDuplicada({ descricao, valor: v, tipo, data: data || new Date().toISOString().slice(0, 10) }, transacoes, { dias: 3 });
  if (dup) avisos.push('Parece que esse lançamento já existe perto de hoje. Confira antes de salvar de novo.');
  const mesmaDescricao = (transacoes || []).filter((t) =>
    normalizarTexto(t.descricao) === normalizarTexto(descricao) && t.tipo === tipo);
  if (mesmaDescricao.length >= 3 && v > 0) {
    const med = mediana(mesmaDescricao.map(valorAbs));
    if (med > 0 && v >= med * 6) {
      avisos.push(`Valor bem acima do normal para “${descricao}” (normal em torno de ${fmtReais(med)}). Confira o valor lido.`);
    }
  }
  const categoria = categoriaAprendida(descricao, categorias, transacoes, tipo);
  return { avisos, categoria };
}

// ---------- 6) Falar ou escrever: frase -> prévia editável ----------
// Junta o interpretador de voz com pagamento/cartão e modo
// (à vista/parcelada/recorrente) detectados na frase, e com as
// sugestões de categoria. O resultado é só prévia: salvar é toque
// da pessoa, ali mesmo ou em Mais detalhes.
export const EXEMPLOS_IA = [
  'gastei 50 no mercado ontem no Pix',
  'paguei 120 de gasolina no cartão',
  'recebi 2.500 do cliente João',
  'comprei um tênis de 300 em 3x no cartão',
];

const dataLocalIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function detectarParcelas(norm) {
  const m = norm.match(/\b(?:em|de)\s*(\d{1,2})\s*(?:x|vezes)\b/)
    || norm.match(/\bparcelad[oa]\s*(?:em\s*)?(\d{1,2})?\b/)
    || norm.match(/\b(\d{1,2})\s*parcelas?\b/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n >= 2 && n <= 24 ? n : 0; // 0 = parcelada sem quantidade
}

function detectarPagamento(norm, cartoes = []) {
  let formaPagamento = '';
  if (/\bno pix\b|\bvia pix\b|\bpix\b/.test(norm)) formaPagamento = 'pix';
  else if (/cartao de debito|\bno debito\b|\bdebito\b/.test(norm)) formaPagamento = 'cartao-debito';
  else if (/cartao de credito|\bno credito\b|\bcredito\b|\bno cartao\b|\bcartao\b/.test(norm)) formaPagamento = 'cartao-credito';
  else if (/\bdinheiro\b|\bem especie\b/.test(norm)) formaPagamento = 'dinheiro';
  else if (/\bboleto\b/.test(norm)) formaPagamento = 'boleto';
  else if (/\btransferencia\b|\bted\b/.test(norm)) formaPagamento = 'transferencia';
  let cartaoId = '';
  if (formaPagamento === 'cartao-credito') {
    const achado = (cartoes || []).find((c) => {
      const nome = normalizarTexto(c?.nome);
      return nome && (norm.includes(nome) || norm.includes(nome.split(' ')[0]));
    });
    cartaoId = achado?.id || '';
  }
  return { formaPagamento, cartaoId };
}

function limparDescricaoIa(descricao) {
  let d = ` ${String(descricao || '')} `;
  const cortes = [
    /\s+no pix\s*$/i, /\s+via pix\s*$/i, /\s+no cartão( de crédito| de débito)?\s*$/i,
    /\s+no crédito\s*$/i, /\s+no débito\s*$/i, /\s+no dinheiro\s*$/i,
    /\s+em dinheiro\s*$/i, /\s+no boleto\s*$/i, /\s+por transferência\s*$/i,
    /\s+em \d{1,2}\s*(x|vezes)\s*$/i, /\s+parcelad[oa]( em \d{1,2}(x| vezes)?)?\s*$/i,
    /\s+todo mês\s*$/i, /\s+recorrente\s*$/i, /\s+à vista\s*$/i, /\s+a vista\s*$/i,
  ];
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const re of cortes) {
      if (re.test(d)) { d = d.replace(re, ' '); mudou = true; }
    }
  }
  d = d.replace(/\s+/g, ' ').trim()
    .replace(/^(de|da|do|em|no|na|com|para)\s+/i, '')
    .replace(/\s+(de|da|do|em|no|na|com|para)$/i, '')
    .replace(/^(pix|cartão|crédito|débito|dinheiro|boleto)$/i, '');
  return d ? d.charAt(0).toLocaleUpperCase('pt-BR') + d.slice(1) : '';
}

export function interpretarFraseIa(frase, { categorias = [], transacoes = [], cartoes = [], agora = new Date() } = {}) {
  const texto = String(frase || '').trim();
  const norm = normalizarTexto(texto);
  const r = interpretVoiceCommand(texto, { categories: categorias, now: agora, hint: 'transaction' });
  const parcelasDetectadas = detectarParcelas(norm);
  const recorrente = /\btodo mes\b|\bmensal\b|\brecorrente\b|\bassinatura\b/.test(norm);
  const modo = parcelasDetectadas !== null ? 'parcelada' : recorrente ? 'recorrente' : 'avista';
  let { formaPagamento, cartaoId } = detectarPagamento(norm, cartoes);
  if (modo === 'parcelada') {
    formaPagamento = 'cartao-credito';
    if (!cartaoId) cartaoId = detectarPagamento(`${norm} cartao`, cartoes).cartaoId;
  }
  let descricao = limparDescricaoIa(r.descricao);
  if (!descricao && r.categoriaNome) descricao = r.categoriaNome;
  const tipo = r.tipo === 'receita' ? 'receita' : 'despesa';
  const sugestoes = categoriasSugeridasIa(descricao || texto, categorias, transacoes, tipo);
  if (!descricao && sugestoes[0]?.nome) descricao = sugestoes[0].nome;
  // Categoria da frase manda; senão a sugestão mais forte vem
  // pré-selecionada, visível nos chips e fácil de trocar.
  const categoriaId = r.categoriaId || (r.categoriaNovaNome ? '' : sugestoes[0]?.categoriaId || '');
  return {
    frase: texto,
    tipo,
    tipoExplicito: !!r.tipoExplicito,
    valor: r.valor ?? null,
    descricao,
    data: r.data || dataLocalIso(agora),
    categoriaId,
    categoriaNovaNome: r.categoriaNovaNome || '',
    categoriaManual: false,
    formaPagamento: tipo === 'receita' ? '' : formaPagamento,
    cartaoId: tipo === 'receita' ? '' : cartaoId,
    modo,
    parcelas: modo === 'parcelada' ? (parcelasDetectadas || null) : null,
    sugestoes,
    confianca: r.confianca,
  };
}

// Campo faltante com pergunta guiada — a frase fica preservada na tela.
export function faltantesIa(estado) {
  const faltas = [];
  if (!estado) return [{ campo: 'frase', pergunta: 'Escreva ou fale a frase, ex.: “gastei 50 no mercado ontem”.' }];
  if (!(parseFloat(estado.valor) > 0)) {
    faltas.push({ campo: 'valor', pergunta: 'Faltou o valor: quanto foi? Toque no campo Valor ou corrija falando, ex.: “foi 60”.' });
  }
  if (!String(estado.descricao || '').trim()) {
    faltas.push({ campo: 'descricao', pergunta: 'Faltou a descrição: o que foi? Toque no campo Descrição para escrever.' });
  }
  if (!estado.tipoExplicito) {
    faltas.push({ campo: 'tipo', pergunta: 'Foi despesa ou receita? Toque numa das opções acima.' });
  }
  if (estado.modo === 'parcelada' && !(parseInt(estado.parcelas, 10) >= 2)) {
    faltas.push({ campo: 'parcelas', pergunta: 'Parcelada em quantas vezes? Informe a quantidade, ex.: “em 3x”.' });
  }
  if (!estado.data) {
    faltas.push({ campo: 'data', pergunta: 'Qual data? Toque no campo Data.' });
  }
  return faltas;
}

// Correção natural sobre a prévia, sem reescrever a frase inteira:
// “não foi 60”, “troca para ontem”, “no Pix”, “em 3x”, “era receita”…
function numeroCorrecao(texto) {
  const m = String(texto).match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!m) return null;
  const bruto = m[1];
  const valor = bruto.includes(',')
    ? parseFloat(bruto.replace(/\./g, '').replace(',', '.'))
    : /^\d{1,3}(\.\d{3})+$/.test(bruto)
      ? parseFloat(bruto.replace(/\./g, ''))
      : parseFloat(bruto);
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

export function aplicarCorrecaoIa(estado, correcao, { categorias = [], cartoes = [], agora = new Date() } = {}) {
  if (!estado) return null;
  const norm = normalizarTexto(correcao);
  if (!norm) return null;
  const novo = { ...estado };
  const mudou = [];

  const parcelas = detectarParcelas(norm);
  if (parcelas !== null) {
    novo.modo = 'parcelada';
    if (parcelas >= 2) novo.parcelas = parcelas;
    novo.formaPagamento = 'cartao-credito';
    mudou.push(parcelas >= 2 ? `parcelada em ${parcelas}x` : 'parcelada');
  } else if (/\ba vista\b/.test(norm)) {
    novo.modo = 'avista'; novo.parcelas = null; mudou.push('à vista');
  } else if (/\btodo mes\b|\brecorrente\b|\bmensal\b/.test(norm)) {
    novo.modo = 'recorrente'; novo.parcelas = null; mudou.push('recorrente todo mês');
  }

  const pagamento = detectarPagamento(norm, cartoes);
  if (pagamento.formaPagamento && parcelas === null) {
    novo.formaPagamento = pagamento.formaPagamento;
    novo.cartaoId = pagamento.cartaoId || (pagamento.formaPagamento === 'cartao-credito' ? novo.cartaoId : '');
    mudou.push('forma de pagamento');
  } else if (pagamento.cartaoId) {
    novo.cartaoId = pagamento.cartaoId;
  }

  const dias = { anteontem: -2, ontem: -1, hoje: 0, amanha: 1 };
  for (const [palavra, desloc] of Object.entries(dias)) {
    if (new RegExp(`\\b${palavra}\\b`).test(norm)) {
      const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + desloc);
      novo.data = dataLocalIso(d);
      mudou.push(palavra);
      break;
    }
  }
  const diaMatch = norm.match(/\bdia\s*(\d{1,2})\b/);
  if (diaMatch && !mudou.includes('ontem') && !mudou.includes('hoje')) {
    const dia = Math.min(31, Math.max(1, parseInt(diaMatch[1], 10)));
    novo.data = dataLocalIso(new Date(agora.getFullYear(), agora.getMonth(), dia));
    mudou.push(`dia ${dia}`);
  }

  if (/\b(era|e|foi|troca para|muda para)\s+receita\b/.test(norm)) {
    novo.tipo = 'receita'; novo.tipoExplicito = true; mudou.push('receita');
  } else if (/\b(era|e|foi|troca para|muda para)\s+despesa\b/.test(norm)) {
    novo.tipo = 'despesa'; novo.tipoExplicito = true; mudou.push('despesa');
  }

  const catMatch = norm.match(/categoria\s+(?:para\s+|de\s+)?(.+)$/);
  if (catMatch) {
    const alvo = catMatch[1].trim();
    const cat = (categorias || []).find((c) => normalizarTexto(c.nome) === alvo)
      || (categorias || []).find((c) => alvo.includes(normalizarTexto(c.nome)));
    if (cat) {
      novo.categoriaId = cat.id; novo.categoriaNovaNome = ''; novo.categoriaManual = true;
      mudou.push(`categoria ${cat.nome}`);
    }
  }

  // Valor por último e só com pista de correção, para “em 3x” ou
  // “dia 5” não virarem valor.
  if (parcelas === null && !diaMatch
      && /\b(nao foi|na verdade|foi|troca|muda|corrige|valor|era)\b/.test(norm)
      && !/\b(receita|despesa)\b/.test(norm)) {
    const valor = numeroCorrecao(correcao);
    if (valor !== null) { novo.valor = valor; mudou.push(`valor ${fmtReais(valor)}`); }
  }

  return mudou.length ? { estado: novo, mudou } : null;
}

// Alerta dentro da prévia, antes de salvar: duplicada e valor suspeito.
export function conferirPreviaIa(estado, transacoes = []) {
  if (!estado || !(parseFloat(estado.valor) > 0)) return [];
  const { avisos } = conferirComprovante(
    { descricao: estado.descricao, valor: estado.valor, tipo: estado.tipo, data: estado.data },
    transacoes, []);
  return avisos;
}
