// Minimal, safe dashboard that calculates and renders summary using plain strings
import { eventBus } from '@core/events/eventBus.js';
import { mountPeriodIndicator } from '../../ui/PeriodIndicator.js';
import { getSelectedPeriod } from '@core/utils/globalUtils.js';
import { showMessageModal } from '../ui/confirmModal.js';
import { buildWhatsAppReport, shareWhatsAppReport } from './whatsappReport.js';
import { metasSectionHtml, setupMetasSection, budgetIdAtual } from '../busca-metas/metasUi.js';
import { lerMetas } from '../busca-metas/buscaMetas.js';
import { calcularSaldoLivre } from '../saldo-livre/saldoLivre.js';
import { lerCartoes, calcularFatura } from '../cartoes/cartoes.js';

let listenersAttached = false;
// lastContainer era usado para re-render local; removido com mountPeriodIndicator

export function renderDashboard(container) {
  // Render somente se a rota ativa for Dashboard (quando chamado sem container explícito)
  try {
    if (!container) {
      const hh = (window.location.hash || '').split('?')[0];
      if (hh && hh !== '#/dashboard' && hh !== '#/') return;
    }
  } catch {}
  var target = container || document.getElementById('app-content');
  if (!target) return;

  // target é resolvido a cada render

  // Attach listeners once to refresh when data or period changes
  if (!listenersAttached) {
    try {
      // Only rerender when the active route is Dashboard by omitting the container (route guard at top)
      const rerender = () => queueMicrotask(() => renderDashboard());
      eventBus.on('transactions:updated', rerender);
      eventBus.on('categories:updated', rerender);
      eventBus.on('budget:changed', rerender);
      eventBus.on('period:changed', rerender);
      // Atualizar também quando abas emitirem atualização explícita de resumo
      eventBus.on('summary:updated', rerender);
      eventBus.on('app:ready', rerender);
      eventBus.on('recorrentes:updated', rerender);
      eventBus.on('recorrentes:changed', rerender);
      try { window.addEventListener('servo:metas-updated', rerender); } catch {}
      try { window.addEventListener('servo:cartoes-updated', rerender); } catch {}
      listenersAttached = true;
    } catch {
      // eventBus may not be available in some tests; ignore
    }
  }

  // Resolve selected period
  if (!window.appState) window.appState = {};
  var sel = getSelectedPeriod();
  var year = sel.year;
  var month = sel.month;
  var monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  var monthName = monthNames[Math.max(0, Math.min(11, month - 1))] || '';
  var ymKey = String(year) + '-' + String(month).padStart(2, '0');

  // Helpers to parse dates
  function toJsDate(v) {
    try {
      if (!v) return null;
      if (v && typeof v.toDate === 'function') return v.toDate();
      if (v && v.seconds) return new Date(v.seconds * 1000);
      if (typeof v === 'string') {
        var m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12);
      }
      var d = new Date(v);
      return isNaN(d) ? null : d;
    } catch {
      return null;
    }
  }
  function getTxDate(t) {
    if (!t) return null;
    var candidates = [t.dataEfetivacao, t.dataLancamento, t.data, t.date, t.dataTransacao, t.createdAt]; // mesma prioridade de Transações/Análise/Saldo Livre
    for (var i=0;i<candidates.length;i++) {
      var d = toJsDate(candidates[i]);
      if (d) return d;
    }
    return null;
  }
  function getYearMonthKey(d) {
    if (!d) return '';
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    return y + '-' + m;
  }
  // Robust amount parser compatible with legacy formats (e.g., "R$ 1.234,56", "-1234.56")
  function parseAmount(val) {
    try {
      if (val === null || val === undefined) return 0;
      if (typeof val === 'number') return val;
      var s = String(val).trim();
      // keep digits, comma, dot, minus; drop currency and other chars
      s = s.replace(/[^0-9,.-]/g, '');
      // remove thousands separators (dot) when followed by 3 digits
      s = s.replace(/\.(?=\d{3}(?:\D|$))/g, '');
      // convert decimal comma to dot
      s = s.replace(',', '.');
      var n = parseFloat(s);
      return isNaN(n) ? 0 : n;
    } catch {
      return 0;
    }
  }
  function formatBR(n) {
    try {
      return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      return (Number(n || 0).toFixed(2));
    }
  }

  // Gather data from global state
  var txAll = (window.appState && Array.isArray(window.appState.transactions)) ? window.appState.transactions : [];
  var cats = (window.appState && Array.isArray(window.appState.categories)) ? window.appState.categories : [];
  var tx = txAll.filter(function(t){ return getYearMonthKey(getTxDate(t)) === ymKey; });

  var receitas = 0, despesas = 0;
  for (var i=0;i<tx.length;i++) {
    var txx = tx[i];
    var raw = (txx.valor !== null && txx.valor !== undefined ? txx.valor : txx.amount);
    var v = parseAmount(raw);
    var tipo = txx.tipo || txx.type || (v >= 0 ? 'receita' : 'despesa');
    if (tipo === 'receita') receitas += Math.abs(v); else despesas += Math.abs(v);
  }
  var saldo = receitas - despesas;
  var totalTransacoes = tx.length;

  // Orçamento: usar valorTotal do orçamento atual, ou somar limites de categorias de despesa
  var orcado = 0;
  try {
    var currentBudget = window.appState && window.appState.currentBudget;
    if (currentBudget && currentBudget.valorTotal) {
      orcado = parseAmount(currentBudget.valorTotal);
    } else {
      for (var ci=0; ci<cats.length; ci++) {
        var c = cats[ci];
        if (!c) continue;
        var lim = parseAmount(c.limite);
        var tipoCat = (c.tipo || 'despesa');
        if (lim > 0 && tipoCat === 'despesa') orcado += lim;
      }
    }
  } catch {}

  // Gasto por categoria no mês para calcular alertas (>=70% do limite)
  var gastoPorCategoria = Object.create(null);
  for (var gx=0; gx<tx.length; gx++) {
    var tgc = tx[gx];
    var _vt=parseAmount(tgc.valor !== null && tgc.valor !== undefined ? tgc.valor : tgc.amount); if ((tgc.tipo || tgc.type || (_vt >= 0 ? 'receita' : 'despesa')) !== 'despesa') continue;
    var cidg = tgc.categoriaId || tgc.categoryId;
    if (!cidg) continue;
    var vv = Math.abs(parseAmount(tgc.valor !== null && tgc.valor !== undefined ? tgc.valor : tgc.amount));
    gastoPorCategoria[cidg] = (gastoPorCategoria[cidg] || 0) + vv;
  }
  var totalAlertas = 0;
  for (var ca=0; ca<cats.length; ca++) {
    var cc = cats[ca];
    if (!cc) continue;
    var limv = parseAmount(cc.limite);
    if (limv > 0) {
      var gasto = gastoPorCategoria[cc.id] || 0;
      var perc = limv > 0 ? (gasto / limv) : 0;
      if (perc >= 0.7) totalAlertas++;
    }
  }
  var progressoReal = (orcado > 0) ? Math.max(despesas / orcado, 0) : 0;
  var progressoOrcado = Math.min(progressoReal, 1); // só a barra satura; o número mostra o estouro real
  var estourouOrcado = orcado > 0 && despesas > orcado;

  // Top categorias (despesas)
  var map = Object.create(null);
  for (var j=0;j<tx.length;j++) {
    var t = tx[j];
    var _vt2=parseAmount(t.valor !== null && t.valor !== undefined ? t.valor : t.amount); if ((t.tipo || t.type || (_vt2 >= 0 ? 'receita' : 'despesa')) !== 'despesa') continue;
    var cid = t.categoriaId || t.categoryId || (t.categoria && t.categoria.id) || 'sem-categoria';
    var val = parseAmount(t.valor !== null && t.valor !== undefined ? t.valor : t.amount);
    map[cid] = (map[cid] || 0) + Math.abs(val);
  }
  var topArr = [];
  for (var cid in map) {
    if (!Object.prototype.hasOwnProperty.call(map, cid)) continue;
    var catName = 'Outros';
    for (var c=0;c<cats.length;c++) {
      if (cats[c].id === cid) { catName = cats[c].nome || 'Outros'; break; }
    }
    topArr.push({ id: cid, nome: catName, valor: map[cid] });
  }
  topArr.sort(function(a,b){ return b.valor - a.valor; });
  if (topArr.length > 5) topArr = topArr.slice(0,5);

  // Render using plain string concatenation
  var html = '';
  html += '<div class="tab-container dash-compact">';
  html += '  <div class="tab-header">';
  html += '    <h2 class="tab-title-highlight servo-topo"><span class="servo-emblema-topo" role="img" aria-label="Emblema Servo"></span> Servo Finanças · Dashboard</h2>';
  html += '    <div id="dash-period-indicator"></div>';
  html += '  </div>';
  html += '  <div class="tab-content">';
  html += '    <div class="content-spacing">';

  // Resumo essencial clicável: Saldo Livre e Fatura completos ficam
  // na aba Análise (pedido do Igor Bispo); aqui só o número que importa.
  var saldoLivre = null;
  try {
    saldoLivre = calcularSaldoLivre({
      transacoes: txAll,
      recorrentes: (window.appState && Array.isArray(window.appState.recorrentes)) ? window.appState.recorrentes : [],
      metas: lerMetas(budgetIdAtual()),
      ano: year, mes: month, hoje: new Date(),
    });
  } catch {}
  var cartoesDash = [];
  try { cartoesDash = lerCartoes(budgetIdAtual()); } catch {}
  var faturaDash = null;
  try {
    if (cartoesDash.length) {
      var rsDash = cartoesDash.map(function(c){ return calcularFatura(c, txAll, new Date(), { incluirSemVinculo: cartoesDash.length === 1 }); });
      faturaDash = {
        total: rsDash.reduce(function(a,r){ return a + r.faturaAtual; }, 0),
        livre: rsDash.reduce(function(a,r){ return a + r.limiteLivre; }, 0),
        fechaDia: rsDash[0].proximoFechamento.getDate(),
      };
    }
  } catch {}
  var slTitulo = !saldoLivre || !saldoLivre.temDados ? 'Sem lançamentos no mês'
    : saldoLivre.livre < 0 ? 'Faltam R$ ' + formatBR(Math.abs(saldoLivre.livre))
    : saldoLivre.livre === 0 ? 'Zero a zero no mês'
    : (saldoLivre.ehMesCorrente ? 'Pode gastar R$ ' : 'Livre R$ ') + formatBR(saldoLivre.livre);
  var slSub = !saldoLivre || !saldoLivre.temDados ? 'ver na Análise ›'
    : saldoLivre.livre < 0 ? 'recuperar ≈ R$ ' + formatBR(Math.abs(saldoLivre.livrePorDia)) + '/dia ›'
    : '≈ R$ ' + formatBR(saldoLivre.livrePorDia) + '/dia · ver conta ›';
  html += '      <div class="dash-essencial" role="group" aria-label="Saldo Livre e Fatura, detalhe na Análise">';
  html += '        <button type="button" class="dash-essencial-item" data-ir-analise="saldo"><span class="dash-essencial-rotulo">💚 Saldo Livre</span><strong>' + slTitulo + '</strong><small>' + slSub + '</small></button>';
  if (faturaDash) {
    html += '        <button type="button" class="dash-essencial-item" data-ir-analise="fatura"><span class="dash-essencial-rotulo">💳 Fatura atual</span><strong>R$ ' + formatBR(faturaDash.total) + '</strong><small>fecha dia ' + faturaDash.fechaDia + ' · limite livre R$ ' + formatBR(faturaDash.livre) + ' ›</small></button>';
  } else {
    html += '        <button type="button" class="dash-essencial-item" data-ir-config-cartoes><span class="dash-essencial-rotulo">💳 Fatura</span><strong>Sem cartão</strong><small>cadastrar em Configurações ›</small></button>';
  }
  html += '      </div>';

  // Resumo
  html += '      <div class="mb-8 dash-summary-wrap">';
  html += '        <div class="flex items-center gap-2 mb-4 dash-section-head">';
  html += '          <div class="w-1 h-6 bg-gradient-to-b from-blue-500 to-green-500 rounded-full"></div>';
  html += '          <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">📈 Resumo Financeiro</h2>';
  html += '        </div>';
  html += '        <div class="bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-700 rounded-2xl shadow-xl p-6 md:p-8 text-white dash-overview">';
  html += '          <div class="flex items-center justify-between mb-6 dash-overview-head">';
  html += '            <div><h3 class="text-xl md:text-2xl font-bold">Visão Geral</h3>';
  html += '            <p class="text-sm opacity-90">' + monthName + ' ' + year + ' • ' + String(totalTransacoes) + ' transações</p></div>';
  html += '            <div class="text-right">';
  html += '              <div class="text-2xl md:text-3xl font-bold ' + (saldo >= 0 ? 'text-green-200' : 'text-red-200') + '">R$ ' + formatBR(saldo) + '</div>';
  html += '              <p class="text-xs opacity-90">' + (saldo > 0 ? '✓ Saldo Positivo' : saldo < 0 ? '⚠️ Saldo Negativo' : 'Saldo zerado no período') + '</p>';
  html += '            </div>';
  html += '          </div>';
  html += '          <div class="grid grid-cols-2 gap-4 dash-money-grid">';
  html += '            <div class="rounded-xl p-5 bg-white/15 backdrop-blur-sm flex items-center justify-between dash-money-card">';
  html += '              <div class="flex items-center gap-3"><span class="text-2xl">💚</span><span class="text-sm opacity-90">Receitas</span></div>';
  html += '              <div class="text-2xl md:text-3xl font-bold text-green-200">R$ ' + formatBR(receitas) + '</div>';
  html += '            </div>';
  html += '            <div class="rounded-xl p-5 bg-white/15 backdrop-blur-sm flex items-center justify-between dash-money-card">';
  html += '              <div class="flex items-center gap-3"><span class="text-2xl">💸</span><span class="text-sm opacity-90">Despesas</span></div>';
  html += '              <div class="text-2xl md:text-3xl font-bold text-red-200">R$ ' + formatBR(despesas) + '</div>';
  html += '            </div>';
  html += '          </div>';
  // Orçado + progresso
  html += '          <div class="mt-4 rounded-xl p-4 bg-white/10 backdrop-blur-sm dash-progress">';
  html += '            <div class="flex items-center justify-between mb-2">';
  html += '              <div class="text-sm font-medium">Progresso do Orçamento</div>';
  html += '              <div class="text-sm font-bold">' + (orcado > 0 ? (progressoReal*100).toFixed(1).replace('.', ',') + '% usado' : 'sem limite definido') + '</div>';
  html += '            </div>';
  html += '            <div class="w-full bg-white/20 rounded-full h-3 overflow-hidden">';
  html += '              <div class="' + (estourouOrcado ? 'bg-red-400' : 'bg-white') + ' h-3 rounded-full transition-all" style="width:' + Math.min(progressoOrcado*100, 100).toFixed(1) + '%"></div>';
  html += '            </div>';
  // Detalhes: valores de Despesas e Orçado
  html += '            <div class="flex items-center justify-between text-xs opacity-90 mt-2">';
  html += '              <span>Despesas: R$ ' + formatBR(despesas) + '</span>';
  html += '              <span>Orçado: R$ ' + formatBR(orcado) + '</span>';
  html += '            </div>';
  if (estourouOrcado) html += '            <div class="text-xs font-bold text-red-200 mt-2">🚨 Estourou o orçado em R$ ' + formatBR(despesas - orcado) + '</div>';
  html += '            <div class="flex items-center justify-between text-xs opacity-90 mt-2">';
  html += '              <span class="' + (totalAlertas>0 ? 'cursor-pointer hover:underline bg-red-500/20 px-2 py-0.5 rounded-full' : '') + '" ' + (totalAlertas>0 ? 'onclick="window.showCategoriasAlertaModal && window.showCategoriasAlertaModal()"' : '') + '>' + (totalAlertas>0 ? ('⚠️ ' + totalAlertas + ' alerta(s)') : 'Sem alertas de limite') + '</span>';
  html += '              <span>' + (totalTransacoes === 0 ? 'Sem lançamentos no período' : saldo > 0 ? '📈 Saldo do período positivo' : saldo < 0 ? '📉 Revisar gastos' : 'Saldo zerado no período') + '</span>';
  html += '            </div>';
  html += '          </div>';
  html += '          <button type="button" id="dash-whatsapp-report" class="dash-whatsapp-btn" aria-label="Enviar relatório atual no WhatsApp">💬 Enviar relatório no WhatsApp</button>';
  html += '        </div>';
  html += '      </div>';

  // Metas de economia aparecendo no Dashboard (gerenciar em Transações)
  try { html += metasSectionHtml('dashboard'); } catch {}

  // Recent transactions (last 5)
  try {
    var recent = tx.slice().sort(function(a,b){
      var da = getTxDate(a) || new Date(0);
      var db = getTxDate(b) || new Date(0);
      return db - da;
    }).slice(0,5);
    html += '      <div class="mb-8 dash-summary-wrap">';
    html += '        <div class="flex items-center gap-2 mb-4 dash-section-head">';
    html += '          <div class="w-1 h-6 bg-gradient-to-b from-green-500 to-blue-500 rounded-full"></div>';
    html += '          <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">💳 Atividade Recente</h2>';
    html += '        </div>';
    html += '        <div class="u-card overflow-hidden">';
    html += '          <div class="p-4">';
    html += '            <div class="flex items-center justify-between mb-4">';
    html += '              <div class="text-sm font-medium text-gray-700 dark:text-gray-300">Últimas Transações</div>';
    html += '              <button onclick="window.showAddTransactionModal && window.showAddTransactionModal()" class="u-btn u-btn--primary mobile-btn">+ Nova Transação</button>';
    html += '            </div>';
    if (recent.length === 0) {
      html += '            <div class="empty-state">\n              <div class="empty-icon">🧾</div>\n              <div class="empty-text">Sem transações neste período</div>\n              <div class="mt-2"><button class="u-btn u-btn--primary" onclick="window.showAddTransactionModal && window.showAddTransactionModal()">Adicionar transação</button></div>\n            </div>';
    } else {
      for (var r=0;r<recent.length;r++) {
        var rt = recent[r];
        var cat = cats.find(function(c){ return c.id === (rt.categoriaId || rt.categoryId); });
        var sign = (rt.tipo || 'despesa') === 'receita' ? '+' : '-';
        var amount = Math.abs(parseAmount(rt.valor !== null && rt.valor !== undefined ? rt.valor : rt.amount));
        var d = getTxDate(rt);
        var dStr = d ? d.toLocaleDateString() : '';
        // parcela info quando recorrente
        var parcInfo = '';
        try {
          if (rt.recorrenteId && (rt.parcelaAtual || rt.parcelasTotal)) {
            var pa = (rt.parcelaAtual !== null && rt.parcelaAtual !== undefined) ? rt.parcelaAtual : '';
            var pt = (rt.parcelasTotal !== null && rt.parcelasTotal !== undefined) ? rt.parcelasTotal : '';
            if (pa || pt) parcInfo = ' • ' + (pa || '?') + '/' + (pt || '?');
          }
        } catch {}
        html += '            <div class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-xl mb-2">';
        html += '              <div class="flex items-center gap-3 min-w-0">';
        html += '                <div class="w-3 h-3 rounded-full" style="background-color: ' + (cat && cat.cor || '#6B7280') + '"></div>';
        html += '                <div class="min-w-0">';
        html += '                  <div class="font-medium text-gray-900 dark:text-gray-100 truncate">' + (rt.descricao || rt.description || 'Transação') + '</div>';
        html += '                  <div class="text-xs text-gray-500 dark:text-gray-400">' + (cat && cat.nome || 'Sem categoria') + ' • ' + dStr + parcInfo + '</div>';
        html += '                </div>';
        html += '              </div>';
        html += '              <div class="font-bold ' + ((rt.tipo || 'despesa') === 'receita' ? 'text-green-600' : 'text-red-600') + '">' + sign + 'R$ ' + formatBR(amount) + '</div>';
        html += '            </div>';
      }
    }
    html += '          </div>';
    html += '        </div>';
    html += '      </div>';
  } catch {}

  html += '    </div>';
  html += '  </div>';
  html += '</div>';

  try {
    var _hoje=new Date(); _hoje.setHours(0,0,0,0); var _lim=new Date(_hoje); _lim.setDate(_lim.getDate()+3);
    var _contas=(window.appState?.transactions||[]).filter(function(t){ if(!t||t.pago||t.status==='pago') return false; var v=t.vencimento||t.dataVencimento||t.data; if(!v) return false; var d=v.toDate?v.toDate():new Date(v); return d>=_hoje&&d<=_lim; });
    if(_contas.length){ var _total=_contas.reduce(function(s,c){return s+Number(c.valor||0)},0); html='<div style="background:#FEF3C7;color:#92400E;padding:14px;border-radius:14px;margin:0 0 12px;font-weight:700;box-sizing:border-box">⚠️ '+_contas.length+' conta(s) vencendo, total R$ '+formatBR(_total)+'</div>'+html; }
  } catch {}
  target.innerHTML = html;

  try { setupMetasSection(target, 'dashboard'); } catch {}
  try {
    target.querySelectorAll('[data-ir-analise]').forEach(function(b){
      b.addEventListener('click', function(){
        try { sessionStorage.setItem('servo:analise-foco', b.getAttribute('data-ir-analise')); } catch {}
        window.location.hash = '#/analytics';
      });
    });
    target.querySelector('[data-ir-config-cartoes]')?.addEventListener('click', function(){ window.location.hash = '#/settings'; });
  } catch {}

  // Botão WhatsApp: gera o relatório atual na hora do clique e compartilha
  try {
    var waBtn = target.querySelector('#dash-whatsapp-report');
    if (waBtn) {
      waBtn.addEventListener('click', async function() {
        try {
          waBtn.disabled = true;
          var texto = buildWhatsAppReport(window.appState || {}, getSelectedPeriod());
          await shareWhatsAppReport(texto);
        } catch (err) {
          try { showMessageModal({ title: 'Não foi possível compartilhar', variant: 'error', message: 'Não consegui abrir o WhatsApp neste aparelho. Tente de novo.' }); } catch {}
        } finally {
          waBtn.disabled = false;
        }
      });
    }
  } catch {}

  // Mount or update period indicator (reutilizável)
  try { mountPeriodIndicator('#dash-period-indicator'); } catch {}

  // Modal seguro para categorias em alerta (>=70% do limite)
  try {
    window.showCategoriasAlertaModal = async function() {
      try {
        const now2 = new Date();
        const y2 = (window.appState && window.appState.selectedYear) || now2.getFullYear();
        const m2 = (window.appState && window.appState.selectedMonth) || (now2.getMonth() + 1);
        const ym2 = String(y2) + '-' + String(m2).padStart(2, '0');

        // Recalcular gastos por categoria do mês atual
        const allTx = Array.isArray(window.appState?.transactions) ? window.appState.transactions : [];
        const monthTx = allTx.filter(function(t){ return getYearMonthKey(getTxDate(t)) === ym2; });
        const allCats = Array.isArray(window.appState?.categories) ? window.appState.categories : [];

        const catsData = allCats
          .filter(function(c){ return (c && (c.tipo || 'despesa') === 'despesa' && parseAmount(c.limite) > 0); })
          .map(function(c){
            var gasto = 0;
            for (var i=0;i<monthTx.length;i++) {
              var t = monthTx[i];
              var _vt2=parseAmount(t.valor !== null && t.valor !== undefined ? t.valor : t.amount); if ((t.tipo || t.type || (_vt2 >= 0 ? 'receita' : 'despesa')) !== 'despesa') continue;
              var cid = t.categoriaId || t.categoryId;
              if (cid === c.id) gasto += Math.abs(parseAmount(t.valor !== null && t.valor !== undefined ? t.valor : t.amount));
            }
            var limite = parseAmount(c.limite);
            var pct = limite > 0 ? (gasto / limite) * 100 : 0;
            return {
              id: c.id,
              nome: c.nome || 'Categoria',
              cor: c.cor || '#4F46E5',
              limite: limite,
              gasto: gasto,
              pct: pct
            };
          })
          .filter(function(x){ return x.pct >= 70; })
          .sort(function(a,b){ return b.pct - a.pct; });

        const headerNote = '<div class="mb-3 text-xs text-gray-600 dark:text-gray-300">Mostrando categorias com uso do limite ≥ 70% em ' + monthName + ' ' + year + '.</div>';

        let bodyHtml = headerNote;
        if (!catsData.length) {
          bodyHtml += '<div class="text-center py-6">\
            <div class="text-3xl mb-2">✅</div>\
            <div class="text-gray-700 dark:text-gray-200">Nenhuma categoria em alerta</div>\
          </div>';
        } else {
          bodyHtml += '<div class="space-y-3">';
          for (var k=0;k<catsData.length;k++) {
            var c3 = catsData[k];
            var barCls = (c3.pct >= 100) ? 'bg-red-500' : (c3.pct >= 90) ? 'bg-red-400' : (c3.pct >= 75) ? 'bg-yellow-500' : 'bg-orange-500';
            bodyHtml += '\
              <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">\
                <div class="flex items-center justify-between mb-2">\
                  <div class="flex items-center gap-2">\
                    <div class="w-3 h-3 rounded-full" style="background-color:' + c3.cor + '"></div>\
                    <span class="font-medium text-sm text-gray-900 dark:text-gray-100">' + c3.nome + '</span>\
                  </div>\
                  <span class="font-bold text-sm ' + (c3.pct>=100 ? 'text-red-600' : (c3.pct>=90 ? 'text-orange-600' : 'text-gray-900 dark:text-gray-100')) + '">R$ ' + formatBR(c3.gasto) + '</span>\
                </div>\
                <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">\
                  <span>Limite: R$ ' + formatBR(c3.limite) + '</span>\
                  <span>' + c3.pct.toFixed(1) + '%</span>\
                </div>\
                <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">\
                  <div class="' + barCls + ' h-2 rounded-full" style="width:' + Math.min(c3.pct, 100).toFixed(1) + '%"></div>\
                </div>\
                <div class="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Restante: R$ ' + formatBR(Math.max(c3.limite - c3.gasto, 0)) + '</div>\
              </div>';
          }
          bodyHtml += '</div>';
        }
        const { Modal } = await import('@js/ui/Modal.js');
        const overlay = Modal({ title: 'Categorias em alerta', content: bodyHtml, onClose: function(){ try{ document.getElementById('app-modal')?.remove(); } catch{} } });
        document.body.appendChild(overlay);
      } catch (err) {
        console.error('Falha ao abrir modal de categorias em alerta', err);
        try { showMessageModal({ title: 'Não foi possível abrir', variant: 'error', message: 'Erro ao abrir modal: ' + (err?.message || err) }); } catch {}
      }
    };
  } catch {}
}
