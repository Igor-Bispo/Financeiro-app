// Importação de extrato OFX/CSV com prévia e aviso de duplicadas.
// Nada é salvo antes da prévia e da confirmação de quem importa.
// Salva pelo fluxo normal (addTransactionWithNotifications), sem tocar
// compartilhamento, notificações ou regra de segurança.

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function normalizarDescricao(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

// '2026-12-20' a partir de Date/string/Timestamp do Firestore
export function dataISO(v) {
  if (!v) return '';
  if (typeof v === 'string') {
    const s = v.trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const d = new Date(s);
    return isNaN(d) ? '' : dataISO(d);
  }
  const d = typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : new Date(v?.seconds ? v.seconds * 1000 : v));
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Valor pt-BR/en: "1.234,56", "-123.45", "R$ 50,00", "(50,00)"
export function parseValor(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/R\$/gi, '').trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { neg = true; s = s.slice(1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  s = s.replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? NaN : (neg ? -n : n);
}

function montar(data, descricao, valorAssinado, fitid) {
  const valor = Math.abs(valorAssinado);
  if (!data || !descricao || !isFinite(valor) || valor === 0) return null;
  return {
    data,
    descricao: String(descricao).replace(/\s+/g, ' ').trim().slice(0, 160),
    valor: Math.round(valor * 100) / 100,
    tipo: valorAssinado < 0 ? 'despesa' : 'receita',
    fitid: fitid ? String(fitid).trim() : null,
  };
}

export function parseOFX(texto) {
  const out = [];
  const blocos = String(texto || '').split(/<STMTTRN>/i).slice(1);
  for (const b of blocos) {
    const campo = (tag) => {
      const m = b.match(new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i'));
      return m ? m[1].trim() : '';
    };
    const dt = campo('DTPOSTED').replace(/\D/g, '');
    const data = dt.length >= 8 ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}` : '';
    const tx = montar(data, campo('MEMO') || campo('NAME') || campo('TRNTYPE'), parseValor(campo('TRNAMT')), campo('FITID'));
    if (tx) out.push(tx);
  }
  return out;
}

function dividirCSV(linha, delim) {
  const cols = []; let atual = ''; let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"' && linha[i + 1] === '"') { atual += '"'; i++; }
      else if (c === '"') aspas = false;
      else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === delim) { cols.push(atual); atual = ''; }
    else atual += c;
  }
  cols.push(atual);
  return cols.map((c) => c.trim());
}

export function parseCSV(texto) {
  const linhas = String(texto || '').split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const delim = [';', '\t', ','].sort((a, b) => linhas[0].split(b).length - linhas[0].split(a).length)[0];
  const grade = linhas.map((l) => dividirCSV(l, delim));
  const cab = grade[0].map(normalizarDescricao);
  const acha = (nomes) => cab.findIndex((c) => nomes.some((n) => c.includes(n)));
  let iData = acha(['data', 'date', 'dia']);
  let iDesc = acha(['descricao', 'historico', 'lancamento', 'memo', 'description', 'detalhe']);
  let iValor = acha(['valor', 'amount', 'montante', 'quantia']);
  const temCabecalho = iData >= 0 && iValor >= 0;
  if (!temCabecalho) { iData = 0; iDesc = 1; iValor = 2; }
  const out = [];
  for (const cols of grade.slice(temCabecalho ? 1 : 0)) {
    const tx = montar(dataISO(cols[iData]), cols[iDesc >= 0 ? iDesc : 1], parseValor(cols[iValor]), null);
    if (tx) out.push(tx);
  }
  return out;
}

export function parseExtrato(texto, nomeArquivo = '') {
  const t = String(texto || '');
  if (/\.ofx$/i.test(nomeArquivo) || /<OFX>|<STMTTRN>/i.test(t)) return parseOFX(t);
  return parseCSV(t);
}

export function chaveDuplicada(tx) {
  const data = dataISO(tx.data || tx.createdAt);
  const cents = Math.round(Math.abs(Number(tx.valor) || 0) * 100);
  return `${data}|${tx.tipo || ''}|${cents}|${normalizarDescricao(tx.descricao)}`;
}

// Marca duplicadas contra o orçamento e repetidas dentro do próprio arquivo.
// Contagem por chave: se já existem 1 igual e o arquivo traz 2, só a 1ª é
// duplicada do orçamento; a 2ª entra como nova (pode ser compra repetida real),
// mas repetições além disso no arquivo são sinalizadas.
export function marcarDuplicadas(importadas, existentes = []) {
  const fitids = new Set(existentes.map((t) => t.importFitId).filter(Boolean).map(String));
  const contagem = new Map();
  for (const t of existentes) contagem.set(chaveDuplicada(t), (contagem.get(chaveDuplicada(t)) || 0) + 1);
  const vistasNoArquivo = new Map();
  return importadas.map((tx) => {
    const chave = chaveDuplicada(tx);
    const noArquivo = (vistasNoArquivo.get(chave) || 0) + 1;
    vistasNoArquivo.set(chave, noArquivo);
    let duplicada = false; let motivo = '';
    if (tx.fitid && fitids.has(String(tx.fitid))) { duplicada = true; motivo = 'já importada antes'; }
    else if (noArquivo <= (contagem.get(chave) || 0)) { duplicada = true; motivo = 'já existe no orçamento'; }
    else if (noArquivo > 1) { duplicada = true; motivo = 'repetida no arquivo'; }
    return { ...tx, duplicada, motivo, selecionada: !duplicada };
  });
}

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtData = (iso) => { const [a, m, d] = String(iso).split('-'); return d ? `${d}/${m}/${a}` : iso; };

async function lerArquivo(file) {
  const buf = await file.arrayBuffer();
  let texto = new TextDecoder('utf-8').decode(buf);
  if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(buf);
  return texto;
}

export function mostrarPreviaImportacao(itens, { onConfirmar } = {}) {
  document.getElementById('import-extrato-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'import-extrato-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Prévia da importação de extrato');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(2,8,23,.72);display:flex;align-items:flex-end;justify-content:center;padding:0;';
  const nDup = itens.filter((i) => i.duplicada).length;
  overlay.innerHTML = `
    <div style="background:var(--card-bg,#0f1f3d);color:inherit;width:100%;max-width:560px;max-height:92dvh;display:flex;flex-direction:column;border-radius:18px 18px 0 0;padding:16px 14px calc(14px + env(safe-area-inset-bottom));box-sizing:border-box;">
      <h2 style="margin:0 0 4px;font-size:17px;">Prévia do extrato</h2>
      <p id="import-resumo" style="margin:0 0 10px;font-size:13px;opacity:.85;"></p>
      <div id="import-lista" style="overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:6px;padding-right:2px;">
        ${itens.map((tx, i) => `
        <label style="display:flex;gap:10px;align-items:center;padding:9px 10px;border:1px solid rgba(148,163,184,.35);border-radius:12px;${tx.duplicada ? 'opacity:.75;' : ''}">
          <input type="checkbox" data-import-idx="${i}" ${tx.selecionada ? 'checked' : ''} style="width:20px;height:20px;flex:0 0 auto;" />
          <span style="flex:1;min-width:0;">
            <span style="display:block;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(tx.descricao)}</span>
            <span style="display:block;font-size:12px;opacity:.8;">${fmtData(tx.data)} · ${tx.tipo === 'receita' ? 'Receita' : 'Despesa'}${tx.duplicada ? ` · <strong style="color:#f59e0b;">Duplicada: ${esc(tx.motivo)}</strong>` : ''}</span>
          </span>
          <strong style="font-size:14px;color:${tx.tipo === 'receita' ? '#22c55e' : '#f87171'};">${tx.tipo === 'receita' ? '+' : '−'} ${fmtBRL(tx.valor)}</strong>
        </label>`).join('')}
      </div>
      <p id="import-status" role="status" style="margin:10px 0 0;font-size:13px;min-height:18px;"></p>
      <div style="display:flex;gap:10px;margin-top:10px;">
        <button id="import-cancelar" type="button" style="flex:1;min-height:48px;border-radius:12px;">Cancelar</button>
        <button id="import-confirmar" type="button" style="flex:2;min-height:48px;border-radius:12px;font-weight:700;"></button>
      </div>
      <p style="margin:8px 0 0;font-size:12px;opacity:.75;">Nada é salvo até você confirmar. Duplicadas vêm desmarcadas — marque só se quiser importar mesmo assim.</p>
    </div>`;
  document.body.appendChild(overlay);
  const resumo = overlay.querySelector('#import-resumo');
  const confirmar = overlay.querySelector('#import-confirmar');
  const status = overlay.querySelector('#import-status');
  const atualizar = () => {
    const sel = [...overlay.querySelectorAll('[data-import-idx]:checked')].length;
    resumo.textContent = `${itens.length} transação(ões) no arquivo${nDup ? ` · ${nDup} duplicada(s) sinalizada(s)` : ''} · ${sel} selecionada(s)`;
    confirmar.textContent = sel ? `Importar ${sel} selecionada(s)` : 'Nada selecionado';
    confirmar.disabled = !sel;
  };
  overlay.addEventListener('change', atualizar);
  atualizar();
  overlay.querySelector('#import-cancelar').addEventListener('click', () => overlay.remove());
  confirmar.addEventListener('click', async () => {
    const escolhidas = [...overlay.querySelectorAll('[data-import-idx]:checked')].map((el) => itens[Number(el.dataset.importIdx)]);
    if (!escolhidas.length) return;
    confirmar.disabled = true;
    try {
      const resultado = await onConfirmar(escolhidas, (feitas, total) => { status.textContent = `Importando ${feitas} de ${total}…`; });
      status.textContent = resultado?.mensagem || 'Importação concluída.';
      setTimeout(() => overlay.remove(), 900);
    } catch (e) {
      status.textContent = `Não consegui importar: ${e?.message || e}`;
      confirmar.disabled = false;
    }
  });
  return overlay;
}

export async function abrirImportacaoExtrato() {
  const budget = window.appState?.currentBudget;
  const user = window.appState?.currentUser;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento antes de importar.');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.ofx,.csv,text/csv,application/x-ofx';
  input.style.display = 'none';
  document.body.appendChild(input);
  const file = await new Promise((resolve) => {
    input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
    input.click();
  });
  input.remove();
  if (!file) return null;
  const texto = await lerArquivo(file);
  const importadas = parseExtrato(texto, file.name);
  if (!importadas.length) throw new Error('Não achei transações nesse arquivo. Confira se é um extrato OFX ou CSV do banco.');
  const { list } = await import('@data/repositories/transactionsRepo.js');
  const existentes = await list({ budgetId: budget.id });
  const itens = marcarDuplicadas(importadas, existentes);
  return mostrarPreviaImportacao(itens, {
    onConfirmar: async (escolhidas, progresso) => {
      const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
      let salvas = 0; const erros = [];
      for (const tx of escolhidas) {
        try {
          await addTransactionWithNotifications({
            descricao: tx.descricao,
            valor: tx.valor,
            tipo: tx.tipo,
            categoriaId: null,
            data: tx.data,
            origemImportacao: /\.ofx$/i.test(file.name) ? 'ofx' : 'csv',
            importFitId: tx.fitid || null,
          });
          salvas++;
        } catch (e) { erros.push(tx.descricao); }
        progresso?.(salvas + erros.length, escolhidas.length);
      }
      try { window.forceUIUpdate?.(); } catch {}
      if (!salvas) throw new Error('nenhuma transação foi salva. Tente de novo.');
      const mensagem = `${salvas} lançamento(s) importado(s) com sucesso${erros.length ? ` — ${erros.length} falhou(aram)` : ''}`;
      try { window.Snackbar?.show?.(mensagem, erros.length ? 'warning' : 'success'); } catch {}
      return { mensagem };
    },
  });
}
