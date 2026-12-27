// Relatório atual do mês para enviar no WhatsApp (botão no Dashboard).
// Funções puras/testáveis: monta o texto a partir do appState e compartilha
// pelo compartilhamento nativo quando disponível, senão abre o WhatsApp
// para escolher o contato. Nenhum dado é alterado.

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export function parseValor(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val).trim().replace(/[^0-9,.-]/g, '');
  s = s.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

export function formatBRL(n) {
  return 'R$ ' + Number(n || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

function txDate(t) {
  const candidates = [t?.dataEfetivacao, t?.dataLancamento, t?.data, t?.date, t?.dataTransacao, t?.createdAt];
  for (const c of candidates) {
    if (!c) continue;
    const m = typeof c === 'string' ? c.trim().match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3], 12)
      : typeof c.toDate === 'function' ? c.toDate()
      : c.seconds ? new Date(c.seconds * 1000) : new Date(c);
    if (d && !Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export function buildWhatsAppReport(state = {}, period = {}, now = new Date()) {
  const year = Number(period.year) || now.getFullYear();
  const month = Math.max(1, Math.min(12, Number(period.month) || now.getMonth() + 1));
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  const txAll = Array.isArray(state.transactions) ? state.transactions : [];
  const cats = Array.isArray(state.categories) ? state.categories : [];
  const tx = txAll.filter((t) => {
    const d = txDate(t);
    return d && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === ym;
  });

  let receitas = 0;
  let despesas = 0;
  const porCategoria = new Map();
  for (const t of tx) {
    const v = Math.abs(parseValor(t.valor ?? t.amount));
    const bruto = parseValor(t.valor ?? t.amount); const tipo = t.tipo || t.type || (bruto >= 0 ? 'receita' : 'despesa');
    if (tipo === 'receita') {
      receitas += v;
    } else {
      despesas += v;
      const cid = t.categoriaId || t.categoryId || t.categoria?.id || 'sem-categoria';
      porCategoria.set(cid, (porCategoria.get(cid) || 0) + v);
    }
  }
  const saldo = receitas - despesas;

  const topCategorias = [...porCategoria.entries()]
    .map(([id, valor]) => ({
      nome: cats.find((c) => c.id === id)?.nome || 'Outros',
      valor,
    }))
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 5);

  const recorrentes = (Array.isArray(state.recorrentes) ? state.recorrentes : [])
    .filter((r) => r && r.ativa !== false && (r.tipo || 'despesa') !== 'receita')
    .map((r) => ({
      nome: r.descricao || r.nome || 'Recorrente',
      valor: Math.abs(parseValor(r.valor ?? r.amount)),
    }))
    .sort((a, b) => b.valor - a.valor);
  const totalRecorrentes = recorrentes.reduce((s, r) => s + r.valor, 0);

  const budget = state.currentBudget || {};
  const orcado = parseValor(budget.valorTotal) ||
    cats.filter((c) => (c.tipo || 'despesa') === 'despesa')
      .reduce((s, c) => s + Math.max(0, parseValor(c.limite)), 0);

  const linhas = [
    `*Servo Finanças — Relatório de ${MESES[month - 1]}/${year}*`,
  ];
  if (budget.nome) linhas.push(`Orçamento: *${budget.nome}*`);
  linhas.push(
    '',
    `💚 Receitas: *${formatBRL(receitas)}*`,
    `💸 Despesas: *${formatBRL(despesas)}*`,
    `${saldo >= 0 ? '✅' : '⚠️'} Saldo: *${formatBRL(saldo)}*`,
    `🧾 ${tx.length} lançamento(s) no mês`,
  );
  if (orcado > 0) {
    const pct = (despesas / orcado) * 100;
    linhas.push(`🎯 Orçado: ${formatBRL(orcado)} (${pct.toFixed(1).replace('.', ',')}% usado${despesas > orcado ? ` — estourou em ${formatBRL(despesas - orcado)}` : ''})`);
  }
  if (topCategorias.length) {
    linhas.push('', '*Top categorias de despesa:*');
    topCategorias.forEach((c, i) => {
      const pct = despesas > 0 ? ` (${((c.valor / despesas) * 100).toFixed(0)}%)` : '';
      linhas.push(`${i + 1}. ${c.nome}: ${formatBRL(c.valor)}${pct}`);
    });
  }
  if (recorrentes.length) {
    linhas.push('', `*Recorrentes ativas:* ${recorrentes.length} · ${formatBRL(totalRecorrentes)}/mês`);
    recorrentes.slice(0, 5).forEach((r) => linhas.push(`• ${r.nome}: ${formatBRL(r.valor)}`));
  }
  if (!tx.length) linhas.push('', 'Sem lançamentos neste mês ainda.');
  linhas.push('', `_Gerado em ${now.toLocaleDateString('pt-BR')} às ${
    now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} pelo Servo Finanças_`);
  return linhas.join('\n');
}

export function whatsappShareUrl(text) {
  // Sem número: o WhatsApp abre para escolher o contato.
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

export async function shareWhatsAppReport(text, env = {}) {
  const nav = env.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
  const win = env.window ?? (typeof window !== 'undefined' ? window : null);
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'Servo Finanças — Relatório do mês', text });
      return 'share';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      // Sem compartilhamento nativo utilizável: cai para o WhatsApp.
    }
  }
  if (win && typeof win.open === 'function') {
    win.open(whatsappShareUrl(text), '_blank', 'noopener');
    return 'whatsapp';
  }
  throw new Error('Não foi possível abrir o compartilhamento neste aparelho.');
}
