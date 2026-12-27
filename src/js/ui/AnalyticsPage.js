// Minimal, clean AnalyticsPage implementation
import perf from '@core/telemetry/perf.js';
import { mountPeriodIndicator } from '../../ui/PeriodIndicator.js';
import { eventBus } from '@core/events/eventBus.js';

export function renderTelemetrySection(container, { _year, _month } = {}) {
  try {
    if (!perf || typeof perf.isEnabled !== 'function' || !perf.isEnabled()) return;
    const log = Array.isArray(perf.getLog ? perf.getLog() : []) ? perf.getLog() : [];
    const root = container || document.getElementById('app-root') || document.body;
    const el = document.createElement('div'); el.className = 'analytics-telemetry';
    const title = document.createElement('h3'); title.textContent = 'Telemetria Local'; el.appendChild(title);

    // Controls: count, event filter, min duration, export
    const controls = document.createElement('div'); controls.className = 'telem-controls';
    const countEl = document.createElement('div'); countEl.id = 'telem-count'; countEl.style.fontWeight = '600'; controls.appendChild(countEl);

    const eventSel = document.createElement('select'); eventSel.setAttribute('data-testid', 'telem-event-filter');
    const optAll = document.createElement('option'); optAll.value = ''; optAll.textContent = 'Todos eventos'; eventSel.appendChild(optAll);
    const events = Array.from(new Set((log || []).map(l => l.event).filter(Boolean)));
    events.forEach(ev => { const o = document.createElement('option'); o.value = ev; o.textContent = ev; eventSel.appendChild(o); });
    controls.appendChild(eventSel);

    const minInput = document.createElement('input'); minInput.setAttribute('data-testid', 'telem-min-duration'); minInput.type = 'number'; minInput.placeholder = 'Min ms'; minInput.style.width = '80px'; controls.appendChild(minInput);

    const exportBtn = document.createElement('button'); exportBtn.setAttribute('data-testid', 'telem-export'); exportBtn.textContent = 'Exportar CSV'; controls.appendChild(exportBtn);

    el.appendChild(controls);

    const list = document.createElement('ul'); list.id = 'telem-list'; el.appendChild(list);

    const buildFiltered = () => {
      const ev = eventSel.value || null;
      const min = Number(minInput.value) || 0;
      return (log || []).filter(l => {
        if (ev && l.event !== ev) return false;
        if (typeof l.durationMs === 'number' && l.durationMs < min) return false;
        return true;
      });
    };

    const renderList = () => {
      const items = buildFiltered();
      countEl.textContent = String(items.length);
      list.innerHTML = '';
      items.slice(0, 200).forEach(it => {
        const li = document.createElement('li'); li.textContent = `${it.ts || it.ts === 0 ? it.ts : ''} ${it.event || ''} ${(it.durationMs || 0).toFixed(1)}ms`;
        list.appendChild(li);
      });
    };

    eventSel.addEventListener('change', renderList);
    minInput.addEventListener('input', renderList);

    exportBtn.addEventListener('click', () => {
      try {
        const items = buildFiltered();
        const header = 'ts,event,durationMs,meta';
        const rows = items.map(it => {
          const ts = it.ts || '';
          const meta = JSON.stringify(it.extra || {});
          return `${ts},${(it.event||'')},${(it.durationMs||0)},${meta}`;
        });
        const csv = [header].concat(rows).join('\n');
        try { window.__lastExportCsv = csv; } catch {}
      } catch {}
    });

    // initial render
    renderList();
    root.appendChild(el);
  } catch {
    // keep safe in tests
  }
}

// Análises de verdade: resumo do mês com os dados já carregados em
// window.appState (mesma fonte do dashboard), sem nova busca no Firestore.
function periodoSelecionado() {
  const agora = new Date();
  let ano = window?.appState?.selectedYear || agora.getFullYear();
  let mes = window?.appState?.selectedMonth || agora.getMonth() + 1;
  try {
    const ym = new URLSearchParams((window.location.hash || '').split('?')[1] || '').get('ym');
    const m = ym && ym.match(/^(\d{4})-(\d{2})$/);
    if (m) { ano = +m[1]; mes = +m[2]; }
  } catch {}
  return { ano, mes };
}

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export async function renderResumoMensal(holder) {
  const { resumoMes, csvDoMes, formatarReais, chaveMes } =
    await import('../../features/analytics/relatorioMensal.js');
  const { analiseAvancada } = await import('../../features/analytics/analiseAvancada.js');
  const { ano, mes } = periodoSelecionado();
  const transacoes = window?.appState?.transactions || [];
  const categorias = window?.appState?.categories || [];
  const r = resumoMes(transacoes, categorias, ano, mes);
  let metasAnalise = [];
  try {
    const { lerMetas } = await import('../../features/busca-metas/buscaMetas.js');
    metasAnalise = lerMetas(window?.appState?.currentBudget?.id || 'padrao');
  } catch {}
  const a = analiseAvancada(transacoes, categorias, window?.appState?.recorrentes || [], ano, mes, new Date(), metasAnalise);
  // Saldo Livre completo + Fatura completa moram aqui na Análise
  // (não aparecem no Dashboard). Carregados
  // sob demanda: quem não abre a Análise não baixa essas telas.
  let saldoLivreObj = null; let saldoLivreHtml = ''; let faturaHtml = '';
  try {
    const [{ calcularSaldoLivre }, slUi, cartoesMod, cartoesUi] = await Promise.all([
      import('../../features/saldo-livre/saldoLivre.js'),
      import('../../features/saldo-livre/saldoLivreUi.js'),
      import('../../features/cartoes/cartoes.js'),
      import('../../features/cartoes/cartoesUi.js'),
    ]);
    saldoLivreObj = calcularSaldoLivre({ transacoes, recorrentes: window?.appState?.recorrentes || [], metas: metasAnalise, ano, mes, hoje: new Date() });
    const nomeMesSl = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    saldoLivreHtml = `<div id="analise-saldo-livre">${slUi.saldoLivreCardHtml(saldoLivreObj, nomeMesSl)}</div>`;
    const cartoes = cartoesMod.lerCartoes(window?.appState?.currentBudget?.id || 'padrao');
    faturaHtml = `<div id="analise-fatura">${cartoesUi.compromissosCartoesHtml(cartoes, transacoes, new Date())}</div>`;
    var setupAnaliseCards = () => {
      try { slUi.setupSaldoLivre(secao, saldoLivreObj); } catch {}
      try { cartoesUi.setupCompromissosCartoes(secao, cartoes, transacoes, new Date()); } catch {}
    };
  } catch {}
  // IA local (resumo, suspeitos, sugestões, ajuda) sob demanda.
  let iaHtml = ''; let iaUiMod = null;
  try {
    iaUiMod = await import('../../features/ia-local/iaUi.js');
    iaHtml = iaUiMod.iaCardHtml({
      resumo: r, analise: a, transacoes, categorias, ano, mes,
      nomeMes: new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
    });
  } catch {}
  const fmtPct = (v) => (v === null || v === undefined ? '—' : `${v.toFixed(0)}%`);
  const fmtVar = (v) => (v === null || v === undefined ? 'sem base' : `${v > 0 ? '+' : ''}${v.toFixed(0)}%`);
  const coresSituacao = { saudavel: '#16a34a', atencao: '#d97706', critica: '#dc2626', 'sem-dados': '#64748b' };
  const rotulosSituacao = { saudavel: 'Saudável', atencao: 'Atenção', critica: 'Crítica', 'sem-dados': 'Sem dados' };
  const card = (titulo, corpo) => `<div class="analytics-section"><div class="settings-section-head"><div class="settings-section-bar"></div><h2>${titulo}</h2></div><div class="u-card analytics-card">${corpo}</div></div>`;
  const linha = (rotulo, valorHtml) => `<div style="display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:4px 0"><span style="opacity:.8">${rotulo}</span><strong style="text-align:right">${valorHtml}</strong></div>`;
  const nomeMes = new Date(ano, mes - 1, 1)
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const secao = document.createElement('section');
  secao.id = 'analytics-resumo';
  secao.className = 'tab-container analytics-page';
  const barras = a.categoriasAnalise.slice(0, 8).map((c) => `
    <div style="margin:10px 0">
      <div style="display:flex;justify-content:space-between;gap:10px;font-size:14px">
        <span style="flex:1 1 52%;min-width:0;overflow-wrap:anywhere">${escapar(c.categoria)}</span>
        <strong style="flex:0 1 44%;text-align:right">${formatarReais(c.total)} · ${c.percentual.toFixed(0)}% dos gastos${c.percentualRenda !== null ? ` · ${c.percentualRenda.toFixed(0)}% da renda` : ''}</strong>
      </div>
      <div style="height:8px;border-radius:4px;background:rgba(127,127,127,.25)">
        <div style="height:8px;border-radius:4px;width:${Math.min(100, c.percentual)}%;background:#2563eb"></div>
      </div>
    </div>`).join('');

  secao.innerHTML = `
    <div class="tab-header"><h2 class="tab-title-highlight">📈 Análises</h2><div id="analytics-period-indicator"></div></div>
    <div class="tab-content"><div class="content-spacing">
    ${saldoLivreHtml}
    ${faturaHtml}
    ${iaHtml}
    <div class="analytics-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>📊 Resumo do mês</h2></div>
      <div class="analytics-summary">
        <div class="analytics-summary-head"><div><h3>Visão Geral</h3><p>${escapar(nomeMes)} · ${r.quantidade} lançamento(s)</p></div>
        <div class="analytics-summary-saldo"><strong>${formatarReais(r.saldo)}</strong><span>${r.saldo >= 0 ? '✓ Saldo Positivo' : '⚠️ Saldo Negativo'}</span></div></div>
        <div class="analytics-summary-grid">
          <div><span>💚 Receitas</span><strong class="analytics-pos">${formatarReais(r.receitas)}</strong></div>
          <div><span>💸 Despesas</span><strong class="analytics-neg">${formatarReais(r.despesas)}</strong></div>
        </div>
      </div>
    </div>
    ${card('Diagnóstico do mês', `
      <p style="margin:0 0 8px"><strong style="color:${coresSituacao[a.situacao]};font-size:17px">${rotulosSituacao[a.situacao]}</strong></p>
      <p style="margin:0 0 8px;font-size:14px">${escapar(a.situacaoTexto)}</p>
      ${linha('Taxa de poupança', fmtPct(a.taxaPoupanca))}
      ${linha('Comprometimento da renda', fmtPct(a.comprometimento))}
      <p style="margin:8px 0 0;font-size:12px;opacity:.65">Análise inteligente feita no próprio aparelho, com seus lançamentos. Nenhum dado sai do aplicativo.</p>`)}
    ${r.quantidade === 0
      ? '<p style="margin:20px 0">Nenhum lançamento neste mês ainda. Registre receitas e despesas para ver a análise completa.</p>'
      : `
      ${card('Comparação com o mês anterior', a.comparacao.temBase ? `
        ${linha('Receitas', `${formatarReais(a.anterior.receitas)} → ${formatarReais(r.receitas)} (${fmtVar(a.comparacao.receitas)})`)}
        ${linha('Despesas', `${formatarReais(a.anterior.despesas)} → ${formatarReais(r.despesas)} (${fmtVar(a.comparacao.despesas)})`)}
        ${linha('Saldo', `${formatarReais(a.anterior.saldo)} → ${formatarReais(r.saldo)} (${fmtVar(a.comparacao.saldo)})`)}`
        : '<p style="margin:0;font-size:14px">Sem lançamentos no mês anterior para comparar.</p>')}
      ${card('Gastos por categoria', `${barras}
        ${a.concentracaoTop3 !== null ? linha('Concentração (3 maiores)', fmtPct(a.concentracaoTop3)) : ''}
        ${r.maiorDespesa ? linha('Maior despesa', `${escapar(r.maiorDespesa.descricao)} · ${formatarReais(r.maiorDespesa.valor)}`) : ''}
        ${a.queMaisCresceram.length ? `<p style="margin:10px 0 4px;font-size:14px"><strong>Que mais cresceram:</strong></p>${a.queMaisCresceram.map((c) => linha(escapar(c.categoria), `+${formatarReais(c.diferenca)} (${fmtVar(c.variacao)})`)).join('')}` : ''}`)}
      ${card('Ritmo do mês', `
        ${linha('Gasto médio por dia', formatarReais(a.ritmo.gastoMedioDia))}
        ${a.ritmo.ehMesCorrente ? `
          ${linha('Dias restantes', String(a.ritmo.diasRestantes))}
          ${linha('Projeção de despesas no fechamento', formatarReais(a.ritmo.projecaoDespesas))}
          ${linha('Projeção de saldo', formatarReais(a.ritmo.projecaoSaldo))}
          ${a.ritmo.livre !== null && a.ritmo.livre < 0 ? linha('Pode gastar por dia', 'R$ 0,00 — mês negativo') + linha('Recuperar por dia para zerar', formatarReais(a.ritmo.recuperarPorDia)) : a.ritmo.podeGastarPorDia !== null ? linha('Pode gastar por dia (já reservando contas futuras)', formatarReais(a.ritmo.podeGastarPorDia)) : ''}`
          : linha('Mês fechado', `${a.ritmo.diasNoMes} dias`)}`)}
      ${card('Compromissos recorrentes', a.recorrentes.quantidade ? `
        ${linha('Recorrentes ativas (despesa)', String(a.recorrentes.quantidade))}
        ${linha('Total mensal fixo', formatarReais(a.recorrentes.total))}
        ${linha('Peso na renda', fmtPct(a.recorrentes.pesoRenda))}
        ${linha('Peso nas despesas', fmtPct(a.recorrentes.pesoDespesas))}`
        : '<p style="margin:0;font-size:14px">Nenhuma despesa recorrente ativa carregada.</p>')}
      ${a.vencimentosProximos.length ? card('Vencimentos ainda neste mês', a.vencimentosProximos.map((v) => linha(`Dia ${v.dia} · ${escapar(v.descricao)}`, formatarReais(v.valor))).join('')) : ''}
      ${card('Alertas inteligentes', a.alertas.map((al) => `<p style="margin:6px 0;font-size:14px;border-left:4px solid ${al.nivel === 'critico' ? '#dc2626' : al.nivel === 'atencao' ? '#d97706' : al.nivel === 'ok' ? '#16a34a' : '#2563eb'};padding-left:10px">${escapar(al.texto)}</p>`).join(''))}
      ${card('Recomendações práticas', `<ol style="margin:0;padding-left:20px;font-size:14px">${a.recomendacoes.map((rec) => `<li style="margin:6px 0">${escapar(rec)}</li>`).join('')}</ol>`)}
      `}
    <div class="analytics-actions">
      <button id="analytics-exportar-csv" class="u-btn u-btn--primary">Exportar relatório</button>
      <button id="analytics-imprimir" class="u-btn u-btn--outline">Imprimir / PDF</button>
    </div></div></div>`;
  holder.appendChild(secao);
  try { if (typeof setupAnaliseCards === 'function') setupAnaliseCards(); } catch {}
  try { iaUiMod?.setupIaCard(secao); } catch {}
  try {
    const foco = sessionStorage.getItem('servo:analise-foco');
    if (foco) {
      sessionStorage.removeItem('servo:analise-foco');
      const alvo = secao.querySelector(foco === 'fatura' ? '#analise-fatura' : '#analise-saldo-livre');
      if (alvo) setTimeout(() => alvo.scrollIntoView({ block: 'start' }), 60);
    }
  } catch {}
  try { mountPeriodIndicator(secao.querySelector('#analytics-period-indicator')); } catch {}

  secao.querySelector('#analytics-exportar-csv')?.addEventListener('click', () => {
    const blob = new Blob([csvDoMes(r, categorias)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `relatorio-${chaveMes(ano, mes)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  secao.querySelector('#analytics-imprimir')?.addEventListener('click', () => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html><head><title>Relatório ${chaveMes(ano, mes)}</title></head>
      <body style="font-family:system-ui,sans-serif;padding:24px">
      <h1>Relatório mensal — ${escapar(nomeMes)}</h1>
      <p>Receitas: ${formatarReais(r.receitas)}<br>Despesas: ${formatarReais(r.despesas)}<br>
      <strong>Saldo: ${formatarReais(r.saldo)}</strong></p>
      <h2>Despesas por categoria</h2>
      ${r.despesasPorCategoria.map((c) => `<p>${escapar(c.categoria)}: ${formatarReais(c.total)} (${c.percentual.toFixed(0)}%)</p>`).join('')}
      </body></html>`);
    w.document.close();
    w.print();
  });
  return secao;
}

let analyticsPeriodListener = false;
export async function renderAnalytics(container) {
  const root = container || document.getElementById('app-root') || document.body;
  if (!analyticsPeriodListener) {
    analyticsPeriodListener = true;
    eventBus.on('period:changed', () => {
      try {
        if ((window.location.hash || '').startsWith('#/analytics')) {
          queueMicrotask(() => renderAnalytics(root));
        }
      } catch {}
    });
  }
  root.innerHTML = '';
  const holder = document.createElement('div'); holder.id = 'analytics-sections'; root.appendChild(holder);
  await renderResumoMensal(holder);
  renderTelemetrySection(holder, {});
  return root;
}
export const AnalyticsPage={render:async()=>{const el=document.createElement('div');await renderAnalytics(el);return el;}};
