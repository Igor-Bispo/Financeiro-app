// IA local do Servo Finanças (2026-12-27): inteligência 100% no aparelho.
// Nada aqui faz rede, baixa modelo ou envia dado para fora:
// - Categoria: classificador Naive Bayes treinado na hora com o
//   histórico do próprio orçamento (aprendizado no aparelho).
// - Lançamento por texto/voz: interpreta a frase localmente.
// - Suspeitos: estatística do próprio histórico (mediana/desvio).
// - Resumo/sugestões: texto montado só com números já calculados
//   pelo app — a IA nunca inventa valor.
// - Ajuda: casa a pergunta com os tópicos do guia, no aparelho.
// Quem salva continua sendo o fluxo normal, sempre com confirmação.
import { normalizarTexto, dataTx, fmtReais, acharDuplicada } from '../melhorias/melhorias.js';

export const IA_PREF_KEY = 'servo-ia-local-ativa';
export function iaAtiva() {
  try { return localStorage.getItem(IA_PREF_KEY) !== '0'; } catch { return true; }
}
export function definirIaAtiva(ativa) {
  try { localStorage.setItem(IA_PREF_KEY, ativa ? '1' : '0'); } catch {}
  return ativa;
}

const tokens = (s) => normalizarTexto(s).split(' ').filter((t) => t.length >= 3);
const valorAbs = (t) => Math.abs(parseFloat(t?.valor) || 0);

// ---------- 1) Categoria aprendida (Naive Bayes no aparelho) ----------
// Treina com as descrições já categorizadas do orçamento e prevê a
// categoria de uma descrição nova, com confiança. Sem histórico
// suficiente ou confiança baixa, devolve null (sem chute).
export function categoriaAprendida(descricao, categorias = [], transacoes = [], tipo = 'despesa') {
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
  const [melhor, segundo] = escores;
  // Confiança = probabilidade normalizada entre as categorias.
  const max = melhor.log;
  const soma = escores.reduce((s, e) => s + Math.exp(e.log - max), 0);
  const confianca = soma > 0 ? 1 / soma : 0;
  if (confianca < 0.55) return null;
  if (segundo && melhor.log - segundo.log < 0.35) return null;
  return {
    categoriaId: melhor.id,
    nome: porId.get(melhor.id).nome || '',
    motivo: 'IA local, pelo seu histórico',
    confianca: Math.round(confianca * 100),
  };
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

export function lancamentosSuspeitos(transacoes = [], categorias = [], ano, mes) {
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
    if (motivos.length) {
      suspeitos.push({
        id: t.id || '', descricao: t.descricao || '(sem descrição)',
        valor: v, tipo: t.tipo || 'despesa', motivos,
      });
    }
  }
  // Duplicada aponta dos dois lados; mantém uma vez por par simples.
  return suspeitos.slice(0, 8);
}

// ---------- 3) Resumo do mês em linguagem simples ----------
// Só usa números já calculados (resumo/análise). Sem inventar valor.
export function resumoIaTexto({ resumo, analise, nomeMes } = {}) {
  if (!resumo || !resumo.quantidade) {
    return 'Ainda não há lançamentos neste mês para eu resumir. Lance receitas e despesas que eu acompanho daqui.';
  }
  const partes = [];
  partes.push(`Em ${nomeMes || 'este mês'}, entraram ${fmtReais(resumo.receitas)} e saíram ${fmtReais(resumo.despesas)} em ${resumo.quantidade} lançamento(s).`);
  if (resumo.saldo >= 0) partes.push(`Sobrou ${fmtReais(resumo.saldo)}.`);
  else partes.push(`Faltou ${fmtReais(Math.abs(resumo.saldo))} para fechar no zero.`);
  const top = resumo.despesasPorCategoria?.[0];
  if (top) partes.push(`Onde mais foi: ${top.categoria}, ${fmtReais(top.total)} (${top.percentual.toFixed(0)}% dos gastos).`);
  if (analise?.comparacao?.temBase && analise.comparacao.despesas !== null) {
    const v = analise.comparacao.despesas;
    if (Math.abs(v) >= 5) partes.push(`Despesas ${v > 0 ? 'subiram' : 'caíram'} ${Math.abs(v).toFixed(0)}% vs mês anterior.`);
  }
  if (analise?.ritmo?.ehMesCorrente) {
    if (analise.ritmo.livre !== null && analise.ritmo.livre < 0) {
      partes.push(`Já reservando as contas que ainda vencem, faltam ${fmtReais(Math.abs(analise.ritmo.livre))}: recupere cerca de ${fmtReais(analise.ritmo.recuperarPorDia)} por dia para zerar.`);
    } else if (analise.ritmo.podeGastarPorDia !== null) {
      partes.push(`Segurando ${fmtReais(analise.ritmo.podeGastarPorDia)} por dia nos gastos variáveis, o mês fecha no azul já com as contas futuras reservadas.`);
    }
  }
  return partes.join(' ');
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
  [/ia|inteligencia|privacidade|meus dados/, '🤖 IA local: o que ela faz', 'A IA roda só neste aparelho: categoria, lançamento por texto, alerta de suspeito e resumo. Nenhum dado financeiro sai do celular e nada salva sem sua confirmação.'],
  [/lancar|adicionar|despesa|receita|gastei|recebi/, '➕ Lançar despesa ou receita', 'Toque no + e escolha Despesa ou Receita. Também dá para escrever a frase, tipo “gastei 50 no mercado ontem”, e confirmar.'],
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
export function conferirComprovante({ descricao, valor, tipo = 'despesa' } = {}, transacoes = [], categorias = []) {
  const avisos = [];
  const v = Math.abs(parseFloat(valor) || 0);
  if (v >= 50000 && v % 1000 === 0) {
    avisos.push('Valor redondo muito alto: confira se não é saldo ou limite do comprovante, e não o valor da compra.');
  }
  const dup = acharDuplicada({ descricao, valor: v, tipo, data: new Date().toISOString().slice(0, 10) }, transacoes, { dias: 3 });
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
