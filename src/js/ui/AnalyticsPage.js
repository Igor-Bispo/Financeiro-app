// Minimal, clean AnalyticsPage implementation
import perf from '@core/telemetry/perf.js';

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
  const { ano, mes } = periodoSelecionado();
  const transacoes = window?.appState?.transactions || [];
  const categorias = window?.appState?.categories || [];
  const r = resumoMes(transacoes, categorias, ano, mes);
  const nomeMes = new Date(ano, mes - 1, 1)
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const secao = document.createElement('section');
  secao.id = 'analytics-resumo';
  secao.style.cssText = 'width:100%;box-sizing:border-box;padding:16px;';
  const barras = r.despesasPorCategoria.slice(0, 8).map((c) => `
    <div style="margin:10px 0">
      <div style="display:flex;justify-content:space-between;font-size:14px">
        <span>${escapar(c.categoria)}</span>
        <strong>${formatarReais(c.total)} (${c.percentual.toFixed(0)}%)</strong>
      </div>
      <div style="height:8px;border-radius:4px;background:rgba(127,127,127,.25)">
        <div style="height:8px;border-radius:4px;width:${Math.min(100, c.percentual)}%;background:#2563eb"></div>
      </div>
    </div>`).join('');

  secao.innerHTML = `
    <h2 style="margin:0 0 4px;font-size:20px">Análises</h2>
    <p style="margin:0 0 16px;opacity:.75;text-transform:capitalize">${escapar(nomeMes)} · ${r.quantidade} lançamento(s)</p>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center">
      <div><div style="font-size:12px;opacity:.75">Receitas</div><strong style="color:#16a34a">${formatarReais(r.receitas)}</strong></div>
      <div><div style="font-size:12px;opacity:.75">Despesas</div><strong style="color:#dc2626">${formatarReais(r.despesas)}</strong></div>
      <div><div style="font-size:12px;opacity:.75">Saldo</div><strong>${formatarReais(r.saldo)}</strong></div>
    </div>
    ${r.quantidade === 0
      ? '<p style="margin:20px 0">Nenhum lançamento neste mês ainda.</p>'
      : `<h3 style="margin:20px 0 4px;font-size:16px">Despesas por categoria</h3>${barras}
         ${r.maiorDespesa ? `<p style="margin:14px 0 0;font-size:14px">Maior despesa: <strong>${escapar(r.maiorDespesa.descricao)}</strong> · ${formatarReais(r.maiorDespesa.valor)}</p>` : ''}`}
    <div style="display:flex;gap:8px;margin-top:20px">
      <button id="analytics-exportar-csv" style="flex:1;padding:12px;border:0;border-radius:12px;background:#2563eb;color:#fff;font-size:15px">Exportar relatório</button>
      <button id="analytics-imprimir" style="flex:1;padding:12px;border:0;border-radius:12px;background:#0f2a5c;color:#fff;font-size:15px">Imprimir / PDF</button>
    </div>`;
  holder.appendChild(secao);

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

export async function renderAnalytics(container) {
  const root = container || document.getElementById('app-root') || document.body;
  root.innerHTML = '';
  const holder = document.createElement('div'); holder.id = 'analytics-sections'; root.appendChild(holder);
  await renderResumoMensal(holder);
  renderTelemetrySection(holder, {});
  return root;
}
export const AnalyticsPage={render:async()=>{const el=document.createElement('div');await renderAnalytics(el);return el;}};
