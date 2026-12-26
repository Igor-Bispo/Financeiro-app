// Melhorias Servo Finanças: categoria automática, aviso de duplicada,
// orçamento por categoria, alerta de vencimento e relatório mensal
// compartilhável. Funções puras (sem rede) + aviso visual ao abrir.
// Nada aqui grava dados: quem salva continua sendo o fluxo normal
// (addTransactionWithNotifications), com compartilhamento e notificações.

export function normalizarTexto(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const tokens = (s) => normalizarTexto(s).split(' ').filter((t) => t.length >= 3);

export function dataTx(t) {
  const v = t?.dataEfetivacao || t?.dataLancamento || t?.data || t?.date || t?.createdAt;
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  return null;
}

const valorAbs = (t) => Math.abs(parseFloat(t?.valor) || 0);
export const fmtReais = (n) =>
  (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------- 1) Categoria automática ----------
// Primeiro aprende com o histórico do próprio orçamento (mesma loja/
// descrição já categorizada antes); depois usa palavras-chave conhecidas.
// Só sugere categoria que já existe — nunca cria categoria sozinho.
const REGRAS = [
  [/mercado|supermercado|atacadao|assai|carrefour|feira|hortifruti/, /mercado|alimenta|supermercado|feira/],
  [/farmacia|drogaria|drogasil|remedio|pague menos/, /saude|farmacia|remedio|medicamento/],
  [/posto|combustivel|gasolina|etanol|diesel|shell|ipiranga|pedagio|estacionamento/, /transporte|combustivel|carro|veiculo/],
  [/leroy|ferreira costa|material|ferramenta|parafuso|tinta|eletrica|hidraulica|construcao/, /material|ferramenta|obra|empresa|servico|trabalho/],
  [/aluguel|condominio|iptu/, /moradia|aluguel|casa/],
  [/energia|coelba|neoenergia|embasa|internet|telefone|celular/, /contas|moradia|utilidade|casa|servico/],
  [/restaurante|lanche|ifood|pizza|hamburguer|padaria|cafe/, /alimenta|restaurante|lazer|lanche/],
  [/escola|curso|faculdade|livro|material escolar/, /educacao|estudo|escola/],
  [/salario|pagamento de cliente|servico prestado|honorario/, /salario|renda|receita|servico/],
];

export function sugerirCategoria(descricao, categorias = [], transacoes = [], tipo = 'despesa') {
  const desc = normalizarTexto(descricao);
  if (!desc) return null;
  // Descrição genérica ou lixo de OCR não gera categoria: sem chute.
  if (/^(transferencia pix|pix recebido|pix enviado|comprovante foto|comprovante|despesa|receita)$/.test(desc)) return null;
  const letras = desc.replace(/[^a-z]/g, '').length;
  const vogais = (desc.match(/[aeiou]/g) || []).length;
  if (/(.)\1{4,}/.test(desc.replace(/ /g, ''))) return null;
  if (desc.split(' ').some((t) => t.length > 26)) return null;
  if (letras >= 8 && (vogais / letras > 0.72 || vogais / letras < 0.14)) return null;
  const cats = (categorias || []).filter((c) => c && c.id && (!c.tipo || c.tipo === tipo));
  if (!cats.length) return null;
  const porId = new Map(cats.map((c) => [c.id, c]));

  // Histórico: descrições parecidas já lançadas com categoria.
  const meusTokens = new Set(tokens(descricao));
  const votos = new Map();
  for (const t of transacoes || []) {
    if (!t?.categoriaId || !porId.has(t.categoriaId)) continue;
    if (tipo && t.tipo && t.tipo !== tipo) continue;
    const outra = normalizarTexto(t.descricao);
    if (!outra) continue;
    let pontos = 0;
    if (outra === desc) pontos = 5;
    else if (outra.length >= 4 && desc.length >= 4 && (outra.includes(desc) || desc.includes(outra))) pontos = 3;
    else {
      const comuns = tokens(t.descricao).filter((tk) => meusTokens.has(tk)).length;
      if (comuns >= 2) pontos = comuns;
    }
    if (pontos) votos.set(t.categoriaId, (votos.get(t.categoriaId) || 0) + pontos);
  }
  if (votos.size) {
    const [id] = [...votos.entries()].sort((a, b) => b[1] - a[1])[0];
    return { categoriaId: id, nome: porId.get(id).nome || '', motivo: 'pelo seu histórico' };
  }

  // Palavras-chave -> nome de categoria existente.
  for (const [padraoDesc, padraoCat] of REGRAS) {
    if (!padraoDesc.test(desc)) continue;
    const cat = cats.find((c) => padraoCat.test(normalizarTexto(c.nome)));
    if (cat) return { categoriaId: cat.id, nome: cat.nome || '', motivo: 'pela descrição' };
  }
  return null;
}

// ---------- 2) Aviso de duplicada ----------
export function acharDuplicada(nova, transacoes = [], { dias = 3 } = {}) {
  if (!nova) return null;
  const descNova = normalizarTexto(nova.descricao);
  const valorNova = Math.abs(parseFloat(nova.valor) || 0);
  if (!descNova || !valorNova) return null;
  const dataNova = dataTx(nova) || new Date();
  const tokensNova = new Set(tokens(nova.descricao));
  for (const t of transacoes || []) {
    if (!t || (nova.id && t.id === nova.id)) continue;
    if (nova.tipo && t.tipo && t.tipo !== nova.tipo) continue;
    if (Math.abs(valorAbs(t) - valorNova) > 0.009) continue;
    const d = dataTx(t);
    if (d && Math.abs(d - dataNova) > dias * 86400000) continue;
    const desc = normalizarTexto(t.descricao);
    if (!desc) continue;
    let parecida = desc === descNova || desc.includes(descNova) || descNova.includes(desc);
    if (!parecida) {
      const tk = tokens(t.descricao);
      const comuns = tk.filter((x) => tokensNova.has(x)).length;
      const uniao = new Set([...tk, ...tokensNova]).size || 1;
      parecida = comuns / uniao >= 0.6;
    }
    if (parecida) return t;
  }
  return null;
}

// ---------- 3) Orçamento por categoria ----------
export function resumoOrcamentoCategorias(categorias = [], transacoes = [], ano, mes) {
  const agora = new Date();
  const a = ano || agora.getFullYear();
  const m = mes || agora.getMonth() + 1;
  return (categorias || [])
    .filter((c) => c && parseFloat(c.limite) > 0)
    .map((c) => {
      const gasto = (transacoes || [])
        .filter((t) => t?.categoriaId === c.id && t?.tipo !== 'receita')
        .filter((t) => { const d = dataTx(t); return d && d.getFullYear() === a && d.getMonth() + 1 === m; })
        .reduce((s, t) => s + valorAbs(t), 0);
      const limite = parseFloat(c.limite) || 0;
      const percentual = limite > 0 ? (gasto / limite) * 100 : 0;
      return {
        id: c.id, nome: c.nome || 'Categoria', tipo: c.tipo || 'despesa',
        limite, gasto, disponivel: limite - gasto, percentual,
        status: percentual > 100 ? 'excedido' : percentual >= 80 ? 'alerta' : 'ok',
      };
    })
    .sort((x, y) => y.percentual - x.percentual);
}

// ---------- 4) Alerta de vencimento ----------
// Contas com vencimento explícito ainda não pagas (inclui vencidas) e
// recorrentes ativas cujo dia de vencimento cai nos próximos dias e que
// ainda não foram lançadas no mês da ocorrência.
export function proximosVencimentos({ transacoes = [], recorrentes = [] } = {}, { dias = 3, hoje = new Date() } = {}) {
  const inicio = new Date(hoje); inicio.setHours(0, 0, 0, 0);
  const fim = new Date(inicio); fim.setDate(fim.getDate() + dias);
  const saida = [];

  for (const t of transacoes || []) {
    if (!t || t.pago || t.status === 'pago') continue;
    const v = t.vencimento || t.dataVencimento;
    if (!v) continue;
    const d = typeof v.toDate === 'function' ? v.toDate() : dataTx({ data: v });
    if (!d || d > fim) continue;
    if (d < inicio && (inicio - d) > 30 * 86400000) continue; // vencida há muito: não insistir
    saida.push({
      descricao: t.descricao || 'Conta', valor: valorAbs(t), data: d,
      diasRestantes: Math.round((new Date(d).setHours(0, 0, 0, 0) - inicio) / 86400000),
      origem: 'conta',
    });
  }

  for (const r of recorrentes || []) {
    if (!r || r.ativa === false) continue;
    let dia = parseInt(r.diaVencimento || r.dia || '', 10);
    if (!dia && r.dataInicio) {
      const di = dataTx({ data: r.dataInicio });
      if (di) dia = di.getDate();
    }
    if (!dia) continue;
    // Próxima ocorrência do dia (este mês ou o seguinte).
    let ocorrencia = new Date(inicio.getFullYear(), inicio.getMonth(), Math.min(dia, 28));
    if (ocorrencia < inicio) ocorrencia = new Date(inicio.getFullYear(), inicio.getMonth() + 1, Math.min(dia, 28));
    if (ocorrencia > fim) continue;
    const jaLancada = (transacoes || []).some((t) => {
      if (!t?.recorrenteId || t.recorrenteId !== r.id) return false;
      const d = dataTx(t);
      return d && d.getFullYear() === ocorrencia.getFullYear() && d.getMonth() === ocorrencia.getMonth();
    });
    if (jaLancada) continue;
    saida.push({
      descricao: r.descricao || r.nome || 'Recorrente', valor: Math.abs(parseFloat(r.valor) || 0),
      data: ocorrencia,
      diasRestantes: Math.round((ocorrencia - inicio) / 86400000),
      origem: 'recorrente',
    });
  }

  return saida.sort((a, b) => a.data - b.data);
}

export function textoVencimento(v) {
  const quando = v.diasRestantes < 0
    ? `venceu há ${Math.abs(v.diasRestantes)} dia(s)`
    : v.diasRestantes === 0 ? 'vence hoje'
    : v.diasRestantes === 1 ? 'vence amanhã'
    : `vence em ${v.diasRestantes} dias`;
  return `${v.descricao} — ${fmtReais(v.valor)} (${quando})`;
}

// Aviso ao abrir o app, no máximo uma vez por dia por aparelho.
export async function verificarVencimentosAoAbrir() {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    const hojeChave = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('servo-vencimentos-aviso') === hojeChave) return null;
    // Espera o orçamento carregar (appState) sem travar a abertura.
    for (let i = 0; i < 30; i++) {
      if (window.appState?.currentUser && window.appState?.currentBudget &&
          Array.isArray(window.appState?.transactions)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!window.appState?.currentBudget) return null;
    const lista = proximosVencimentos({
      transacoes: window.appState.transactions || [],
      recorrentes: window.appState.recorrentes || [],
    });
    if (!lista.length) return null;
    localStorage.setItem('servo-vencimentos-aviso', hojeChave);
    document.getElementById('servo-vencimentos-banner')?.remove();
    const banner = document.createElement('div');
    banner.id = 'servo-vencimentos-banner';
    banner.setAttribute('role', 'alert');
    banner.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 12px);z-index:9998;background:#0b1e3a;color:#fff;border:1px solid #b6ff2e;border-radius:14px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:14px;';
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    banner.innerHTML = `<strong>⏰ Vencimento próximo</strong>` +
      lista.slice(0, 4).map((v) => `<div style="margin-top:4px;">${esc(textoVencimento(v))}</div>`).join('') +
      `<button type="button" style="margin-top:10px;background:#b6ff2e;color:#0b1e3a;border:0;border-radius:10px;padding:8px 14px;font-weight:700;">Entendi</button>`;
    banner.querySelector('button')?.addEventListener('click', () => banner.remove());
    document.body.appendChild(banner);
    return lista;
  } catch { return null; }
}

// ---------- 5) Relatório mensal compartilhável ----------
function resumoMesSimples(transacoes, categorias, ano, mes) {
  const doMes = (transacoes || []).filter((t) => {
    const d = dataTx(t);
    return d && d.getFullYear() === ano && d.getMonth() + 1 === mes;
  });
  const receitas = doMes.filter((t) => t.tipo === 'receita').reduce((s, t) => s + valorAbs(t), 0);
  const despesasLista = doMes.filter((t) => t.tipo !== 'receita');
  const despesas = despesasLista.reduce((s, t) => s + valorAbs(t), 0);
  const nomeCat = (id) => (categorias || []).find((c) => c.id === id)?.nome || 'Sem categoria';
  const porCat = new Map();
  for (const t of despesasLista) porCat.set(nomeCat(t.categoriaId), (porCat.get(nomeCat(t.categoriaId)) || 0) + valorAbs(t));
  const topCategorias = [...porCat.entries()].map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total).slice(0, 5);
  const maior = despesasLista.length
    ? despesasLista.reduce((m, t) => (valorAbs(t) > valorAbs(m) ? t : m)) : null;
  return { receitas, despesas, saldo: receitas - despesas, quantidade: doMes.length, topCategorias,
           maiorDespesa: maior ? { descricao: maior.descricao || '', valor: valorAbs(maior) } : null };
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
               'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function relatorioMensalTexto(transacoes = [], categorias = [], ano, mes) {
  const agora = new Date();
  const a = ano || agora.getFullYear();
  const m = mes || agora.getMonth() + 1;
  const atual = resumoMesSimples(transacoes, categorias, a, m);
  const anterior = resumoMesSimples(transacoes, categorias, m === 1 ? a - 1 : a, m === 1 ? 12 : m - 1);
  const linhas = [
    `📊 Servo Finanças — ${MESES[m - 1]} de ${a}`,
    `Receitas: ${fmtReais(atual.receitas)}`,
    `Despesas: ${fmtReais(atual.despesas)}`,
    `Saldo do mês: ${fmtReais(atual.saldo)}`,
    `Lançamentos: ${atual.quantidade}`,
  ];
  if (anterior.quantidade > 0) {
    const dif = atual.despesas - anterior.despesas;
    linhas.push(dif === 0
      ? 'Despesas iguais às do mês anterior.'
      : `Despesas ${dif > 0 ? 'subiram' : 'caíram'} ${fmtReais(Math.abs(dif))} vs mês anterior.`);
  }
  if (atual.topCategorias.length) {
    linhas.push('', 'Onde mais gastou:');
    for (const c of atual.topCategorias) linhas.push(`• ${c.categoria}: ${fmtReais(c.total)}`);
  }
  if (atual.maiorDespesa) linhas.push('', `Maior despesa: ${atual.maiorDespesa.descricao} — ${fmtReais(atual.maiorDespesa.valor)}`);
  return linhas.join('\n');
}
