// Adicionar despesa/receita por foto de comprovante (Pix, nota, recibo).
// A leitura (OCR) roda no próprio aparelho; nada é enviado para servidor
// nosso e nada é salvo antes da prévia editável e da confirmação.
// Salva pelo fluxo normal (addTransactionWithNotifications), sem tocar
// compartilhamento, notificações ou regra de segurança.
import { parseValor, dataISO, marcarDuplicadas } from './extratoImport.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MESES = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function extrairValor(texto) {
  const linhas = String(texto || '').split(/\r?\n/);
  const candidatos = [];
  linhas.forEach((linha, i) => {
    const rotulo = /(valor|total|quantia|montante)/i.test(linha);
    const alvo = rotulo && !/R\$/i.test(linha) ? `${linha} ${linhas[i + 1] || ''}` : linha;
    for (const m of alvo.matchAll(/R\$\s*([\d.]+,\d{2})/g)) {
      const v = parseValor(m[1]);
      if (isFinite(v) && v > 0) candidatos.push({ v, peso: rotulo ? 3 : 1 });
    }
  });
  if (!candidatos.length) {
    for (const m of String(texto || '').matchAll(/\b([\d.]+,\d{2})\b/g)) {
      const v = parseValor(m[1]);
      if (isFinite(v) && v > 0 && v < 1000000) candidatos.push({ v, peso: 0 });
    }
  }
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b.peso - a.peso || b.v - a.v);
  return Math.round(candidatos[0].v * 100) / 100;
}

export function extrairData(texto) {
  const t = String(texto || '');
  let m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return dataISO(`${m[1]}/${m[2]}/${m[3]}`);
  m = semAcento(t).match(/\b(\d{1,2}) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})\b/);
  if (m) return `${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return dataISO(new Date());
}

export function extrairDescricao(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const ruido = /^(pix|comprovante|valor|data|banco|agencia|conta|codigo|chave|cpf|cnpj|central|sac|ouvidoria|em caso|conta de origem|fazer login|escolha)/i;
  // Nome logo após "Pix realizado/enviado/recebido" costuma ser quem recebeu.
  const idx = linhas.findIndex((l) => /pix (realizado|enviado|recebido|em andamento)/i.test(semAcento(l)));
  const candidatas = [];
  if (idx >= 0) candidatas.push(...linhas.slice(idx + 1, idx + 6));
  candidatas.push(...linhas);
  for (const l of candidatas) {
    const limpa = l.replace(/^[^A-Za-zÀ-ÿ]+/, '').trim();
    if (limpa.length < 3 || limpa.length > 70) continue;
    if (ruido.test(semAcento(limpa))) continue;
    if (/R\$|\d{2}\/\d{2}\/\d{4}|@|https?:|^\d+$/.test(limpa)) continue;
    if ((limpa.match(/[A-Za-zÀ-ÿ]/g) || []).length < 3) continue;
    return limpa.slice(0, 80);
  }
  return 'Comprovante (foto)';
}

export function parseComprovante(texto) {
  const t = semAcento(texto);
  const receita = /(pix recebido|valor recebido|recebido de|credito recebido|deposito recebido)/.test(t);
  return {
    descricao: extrairDescricao(texto),
    valor: extrairValor(texto),
    data: extrairData(texto),
    tipo: receita ? 'receita' : 'despesa',
  };
}

async function lerFotoOCR(file, progresso) {
  // Tesseract.js sob demanda (só baixa quando a pessoa usa a foto).
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('sem internet para baixar o leitor de foto'));
      document.head.appendChild(s);
    });
  }
  const worker = await window.Tesseract.createWorker('por', 1, {
    logger: (m) => { if (m.status === 'recognizing text') progresso?.(Math.round((m.progress || 0) * 100)); },
  });
  try {
    const { data } = await worker.recognize(file);
    return data?.text || '';
  } finally {
    await worker.terminate().catch(() => {});
  }
}

export function mostrarPreviaFoto({ fotoUrl, dados, categorias = [], duplicada = false, motivo = '', onConfirmar } = {}) {
  document.getElementById('foto-comprovante-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'foto-comprovante-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Prévia da despesa por foto');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(2,8,23,.72);display:flex;align-items:flex-end;justify-content:center;';
  const campo = 'width:100%;min-height:46px;border-radius:10px;padding:8px 10px;box-sizing:border-box;font-size:16px;';
  overlay.innerHTML = `
    <div style="background:var(--card-bg,#0f1f3d);color:inherit;width:100%;max-width:560px;max-height:94dvh;overflow-y:auto;border-radius:18px 18px 0 0;padding:16px 14px calc(14px + env(safe-area-inset-bottom));box-sizing:border-box;">
      <h2 style="margin:0 0 4px;font-size:17px;">Confira antes de salvar</h2>
      <p style="margin:0 0 10px;font-size:13px;opacity:.85;">Li a foto e preenchi abaixo. Corrija o que precisar — nada é salvo até você confirmar.</p>
      ${fotoUrl ? `<img src="${esc(fotoUrl)}" alt="Foto do comprovante" style="width:100%;max-height:180px;object-fit:contain;border-radius:12px;margin-bottom:10px;" />` : ''}
      ${duplicada ? `<p style="margin:0 0 10px;font-size:13px;color:#f59e0b;"><strong>Atenção:</strong> já existe lançamento igual no orçamento (${esc(motivo)}). Salve só se for outra compra mesmo.</p>` : ''}
      <label style="display:block;font-size:13px;margin-bottom:8px;">Descrição<input id="foto-descricao" type="text" value="${esc(dados?.descricao || '')}" style="${campo}" /></label>
      <div style="display:flex;gap:10px;">
        <label style="flex:1;font-size:13px;">Valor (R$)<input id="foto-valor" type="text" inputmode="decimal" value="${dados?.valor ? String(dados.valor).replace('.', ',') : ''}" placeholder="0,00" style="${campo}" /></label>
        <label style="flex:1;font-size:13px;">Data<input id="foto-data" type="date" value="${esc(dados?.data || '')}" style="${campo}" /></label>
      </div>
      <label style="display:block;font-size:13px;margin-top:8px;">Tipo
        <select id="foto-tipo" style="${campo}">
          <option value="despesa" ${dados?.tipo !== 'receita' ? 'selected' : ''}>Despesa (saiu)</option>
          <option value="receita" ${dados?.tipo === 'receita' ? 'selected' : ''}>Receita (entrou)</option>
        </select>
      </label>
      <label style="display:block;font-size:13px;margin-top:8px;">Categoria — qual é?
        <select id="foto-categoria" style="${campo}"></select>
      </label>
      <p id="foto-status" role="status" style="margin:10px 0 0;font-size:13px;min-height:18px;"></p>
      <div style="display:flex;gap:10px;margin-top:10px;">
        <button id="foto-cancelar" type="button" style="flex:1;min-height:48px;border-radius:12px;">Cancelar</button>
        <button id="foto-confirmar" type="button" style="flex:2;min-height:48px;border-radius:12px;font-weight:700;">Salvar no orçamento</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const selTipo = overlay.querySelector('#foto-tipo');
  const selCategoria = overlay.querySelector('#foto-categoria');
  const pintarCategorias = () => {
    const lista = (categorias || []).filter((c) => !c.tipo || c.tipo === selTipo.value);
    selCategoria.innerHTML = '<option value="">Sem categoria</option>' + lista.map((c) => `<option value="${esc(c.id)}">${esc(c.nome || 'Categoria')}</option>`).join('');
  };
  pintarCategorias();
  selTipo.addEventListener('change', pintarCategorias);
  const status = overlay.querySelector('#foto-status');
  const confirmar = overlay.querySelector('#foto-confirmar');
  overlay.querySelector('#foto-cancelar').addEventListener('click', () => overlay.remove());
  confirmar.addEventListener('click', async () => {
    const descricao = overlay.querySelector('#foto-descricao').value.trim();
    const valor = Math.abs(parseValor(overlay.querySelector('#foto-valor').value));
    const data = overlay.querySelector('#foto-data').value;
    const tipo = overlay.querySelector('#foto-tipo').value;
    const categoriaId = overlay.querySelector('#foto-categoria').value || null;
    if (!descricao) { status.textContent = 'Escreva uma descrição.'; return; }
    if (!isFinite(valor) || valor <= 0) { status.textContent = 'Confira o valor: precisa ser maior que zero.'; return; }
    if (!data) { status.textContent = 'Escolha a data.'; return; }
    confirmar.disabled = true;
    try {
      const r = await onConfirmar({ descricao, valor: Math.round(valor * 100) / 100, data, tipo, categoriaId });
      status.textContent = r?.mensagem || 'Salvo no orçamento aberto.';
      setTimeout(() => overlay.remove(), 900);
    } catch (e) {
      status.textContent = `Não consegui salvar: ${e?.message || e}`;
      confirmar.disabled = false;
    }
  });
  return overlay;
}

export async function abrirDespesaPorFoto() {
  const budget = window.appState?.currentBudget;
  const user = window.appState?.currentUser;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento antes de adicionar por foto.');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp,image/heic,image/*,application/pdf,.pdf,.jpg,.jpeg';
  input.style.display = 'none';
  document.body.appendChild(input);
  const file = await new Promise((resolve) => {
    input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
    input.click();
  });
  input.remove();
  if (!file) return null;
  return processarFotoComprovante(file, budget);
}

// iPhone sem Atalho: a pessoa copia a foto no WhatsApp (abrir a foto ->
// Compartilhar -> Copiar) e cola aqui. O Safari lê a imagem da área de
// transferência com o toque no botão (ele pode pedir confirmação de colar).
export async function fotoDaAreaTransferencia(clipboard = globalThis.navigator?.clipboard) {
  if (!clipboard?.read) {
    throw new Error('Este navegador não deixa colar foto. Use “Adicionar por foto” e escolha a imagem salva.');
  }
  let itens;
  try {
    itens = await clipboard.read();
  } catch {
    throw new Error('Não consegui colar. Copie a foto no WhatsApp de novo e toque em colar, aceitando o aviso do iPhone.');
  }
  for (const item of itens || []) {
    const tipo = (item.types || []).find((t) => t.startsWith('image/') || t === 'application/pdf');
    if (!tipo) continue;
    const blob = await item.getType(tipo);
    const ext = tipo.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
    return new File([blob], `comprovante-colado.${ext}`, { type: tipo });
  }
  throw new Error('Não achei foto copiada. No WhatsApp, abra a foto, toque em Compartilhar e depois em Copiar. Volte aqui e toque em colar.');
}

export async function abrirDespesaPorFotoColada() {
  const budget = window.appState?.currentBudget;
  const user = window.appState?.currentUser;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento antes de colar a foto.');
  const file = await fotoDaAreaTransferencia();
  return processarFotoComprovante(file, budget);
}

// Núcleo comum: foto escolhida no aparelho, colada da área de transferência,
// compartilhada do WhatsApp (share target) ou vinda do Atalho do iPhone.
// Prévia sempre antes de salvar.
export const ehPDF = (file) => file?.type === 'application/pdf' || /\.pdf$/i.test(file?.name || '');

// PDF de comprovante: desenha a 1ª página como imagem JPEG no aparelho
// (pdf.js sob demanda) e segue o mesmo fluxo de foto/OCR/prévia.
export async function pdfParaImagem(file) {
  const pdfjs = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs';
  const dados = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: dados }).promise;
  const pagina = await pdf.getPage(1);
  const viewport = pagina.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(viewport.width, 1800);
  canvas.height = Math.round(viewport.height * (canvas.width / viewport.width));
  await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: pagina.getViewport({ scale: 2 * (canvas.width / viewport.width) }) }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Não consegui abrir o PDF.');
  return new File([blob], 'comprovante-pdf.jpg', { type: 'image/jpeg' });
}

export async function processarFotoComprovante(file, budget = window.appState?.currentBudget) {
  if (!file || !budget) throw new Error('Entre e selecione um orçamento antes de adicionar por foto.');
  if (ehPDF(file)) file = await pdfParaImagem(file);

  const fotoUrl = URL.createObjectURL(file);
  let dados = { descricao: '', valor: null, data: dataISO(new Date()), tipo: 'despesa' };
  let avisoLeitura = '';
  try {
    const texto = await lerFotoOCR(file);
    dados = parseComprovante(texto);
    if (!dados.valor) avisoLeitura = 'Não consegui ler o valor da foto — preencha na prévia.';
  } catch {
    avisoLeitura = 'Não consegui ler a foto agora — preencha os dados na prévia.';
  }

  let duplicada = false; let motivo = '';
  try {
    if (dados.valor) {
      const { list } = await import('@data/repositories/transactionsRepo.js');
      const existentes = await list({ budgetId: budget.id });
      const [item] = marcarDuplicadas([{ ...dados, fitid: null }], existentes);
      duplicada = !!item?.duplicada; motivo = item?.motivo || '';
    }
  } catch { /* aviso de duplicada é complementar */ }

  let categorias = window.appState?.categories || [];
  if (!categorias.length) {
    try {
      const repo = await import('@data/repositories/categoriesRepo.js');
      categorias = await repo.list({ budgetId: budget.id });
    } catch { categorias = []; }
  }
  const overlay = mostrarPreviaFoto({
    fotoUrl, dados, categorias, duplicada, motivo,
    onConfirmar: async (tx) => {
      const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
      await addTransactionWithNotifications({
        descricao: tx.descricao, valor: tx.valor, tipo: tx.tipo,
        categoriaId: tx.categoriaId || null, data: tx.data, origemImportacao: 'foto', importFitId: null,
      });
      try { window.forceUIUpdate?.(); } catch {}
      return { mensagem: 'Salvo no orçamento aberto.' };
    },
  });
  if (avisoLeitura) overlay.querySelector('#foto-status').textContent = avisoLeitura;
  return overlay;
}

// --- Foto compartilhada (WhatsApp -> Servo Finanças, sem custo) ---
// Android/desktop: share_target do manifest faz POST /compartilhar-foto e o
// service worker guarda a imagem neste cache. iPhone: o Safari não tem share
// target; o Atalho (Shortcuts) abre o app com #foto=<base64>. Nos dois casos
// a foto fica guardada no aparelho até a pessoa entrar e confirmar na prévia.
export const FOTO_CACHE = 'servo-financas-foto-compartilhada';
export const FOTO_CACHE_KEY = '/foto-compartilhada-pendente';

export function base64ParaBlob(base64, tipo = 'image/jpeg') {
  const limpo = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

export function fotoDoHash(hash) {
  const m = String(hash || '').match(/^#foto=(.+)$/s);
  if (!m) return null;
  let dados = m[1];
  try { dados = decodeURIComponent(dados); } catch { /* base64 puro */ }
  const tipo = dados.match(/^data:([^;]+);base64,/)?.[1] || 'image/jpeg';
  return base64ParaBlob(dados, tipo);
}

async function guardarFotoPendente(blob) {
  const cache = await caches.open(FOTO_CACHE);
  await cache.put(FOTO_CACHE_KEY, new Response(blob, {
    headers: { 'Content-Type': blob.type || 'image/jpeg', 'X-Servo-Foto-Em': String(Date.now()) },
  }));
}

async function lerFotoPendente() {
  if (!('caches' in window)) return null;
  const cache = await caches.open(FOTO_CACHE);
  const resp = await cache.match(FOTO_CACHE_KEY);
  if (!resp) return null;
  const em = Number(resp.headers.get('X-Servo-Foto-Em') || 0);
  if (em && Date.now() - em > 24 * 60 * 60 * 1000) { await cache.delete(FOTO_CACHE_KEY); return null; }
  return resp;
}

// Chamado na abertura do app: se chegou foto compartilhada, espera o login e
// o orçamento carregarem e abre a prévia. Sem foto pendente, não faz nada.
export async function consumirFotoCompartilhada() {
  if (window.__servoFotoConsumindo) return null;
  window.__servoFotoConsumindo = true;
  try {
    const hash = window.__servoFotoHash || (location.hash.startsWith('#foto=') ? location.hash : '');
    if (hash) {
      try { await guardarFotoPendente(fotoDoHash(hash)); } catch { /* segue sem guardar */ }
      window.__servoFotoHash = '';
      try { history.replaceState(null, '', `${location.pathname}${location.search}#/dashboard`); } catch {}
    }
    if (new URLSearchParams(location.search).has('foto-compartilhada')) {
      try { history.replaceState(null, '', `${location.pathname}#/dashboard`); } catch {}
    }
    const pendente = await lerFotoPendente().catch(() => null);
    if (!pendente) return null;
    // Espera entrar e o orçamento abrir (a foto continua guardada se demorar).
    for (let i = 0; i < 120; i++) {
      if (window.appState?.currentUser && window.appState?.currentBudget) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const budget = window.appState?.currentBudget;
    if (!window.appState?.currentUser || !budget) return null;
    const blob = await pendente.blob();
    const cache = await caches.open(FOTO_CACHE);
    await cache.delete(FOTO_CACHE_KEY);
    const file = new File([blob], 'comprovante-compartilhado.jpg', { type: blob.type || 'image/jpeg' });
    return await processarFotoComprovante(file, budget);
  } finally {
    window.__servoFotoConsumindo = false;
  }
}
