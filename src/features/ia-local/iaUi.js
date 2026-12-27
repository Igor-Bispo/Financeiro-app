// Interface da IA local: entrada única “Falar ou escrever” com prévia
// editável e salvar ali mesmo, e card acionável na Análise.
// Interpretação/aprendizado neste aparelho; ditado segue o aparelho.
import '../../css/ia-local.css';
import {
  iaAtiva, iaVozAtiva, resumoIaLinhas, lancamentosSuspeitos, responderAjuda,
  PERGUNTAS_RAPIDAS_IA, EXEMPLOS_IA, PRIVACIDADE_IA_CURTA,
  privacidadeIaVista, marcarPrivacidadeIaVista, frasesRecentesIa,
  guardarFraseRecenteIa, interpretarFraseIa, aplicarCorrecaoIa, faltantesIa,
  conferirPreviaIa, categoriasSugeridasIa, aprenderCategoriaIa,
  marcarSuspeitoIa,
} from './iaLocal.js';
import { fmtReais } from '../melhorias/melhorias.js';
import { FORMAS_PAGAMENTO, dadosFormaPagamento } from '../cartoes/formaPagamento.js';
import { lerCartoes } from '../cartoes/cartoes.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBr = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR') : '');

// ---------------- Análise: resumo 3 linhas + suspeitos acionáveis ----------------
export function iaCardHtml({ resumo, analise, transacoes, categorias, ano, mes, nomeMes }) {
  // IA desligada: card some da Análise (manual e resto intactos).
  if (!iaAtiva()) return '';
  const suspeitos = lancamentosSuspeitos(transacoes, categorias, ano, mes);
  const linhas = resumoIaLinhas({ resumo, analise, nomeMes });
  return `<div class="analytics-section" id="analise-ia-local">
    <div class="settings-section-head"><div class="settings-section-bar"></div><h2>🤖 IA local</h2></div>
    <div class="u-card analytics-card">
      ${linhas.map((l) => `<p class="ia-resumo-linha">${esc(l)}</p>`).join('')}
      ${suspeitos.length ? `<p style="margin:12px 0 4px;font-size:14px"><strong>⚠️ Confira estes lançamentos:</strong></p>
        ${suspeitos.map((s) => `
        <div class="ia-suspeito" data-suspeito="${esc(s.id)}">
          <button type="button" class="ia-suspeito-main" data-acao="corrigir" data-id="${esc(s.id)}"
            aria-label="Abrir lançamento ${esc(s.descricao)} para corrigir">
            <strong>${esc(s.descricao)}</strong> · ${fmtReais(s.valor)}${s.data ? ` · ${dataBr(s.data)}` : ''}<br>
            <span style="opacity:.85">${esc(s.motivos.join('; '))}</span>
          </button>
          ${s.par ? `<div class="ia-suspeito-par">
            <div><strong>${esc(s.descricao)}</strong><br>${fmtReais(s.valor)}${s.data ? `<br>${dataBr(s.data)}` : ''}</div>
            <div><strong>${esc(s.par.descricao)}</strong><br>${fmtReais(s.par.valor)}${s.par.data ? `<br>${dataBr(s.par.data)}` : ''}</div>
          </div>` : ''}
          <div class="ia-suspeito-acoes">
            <button type="button" data-acao="corrigir" data-id="${esc(s.id)}">Corrigir</button>
            <button type="button" data-acao="ok" data-id="${esc(s.id)}">Está correto</button>
            <button type="button" data-acao="mes" data-id="${esc(s.id)}">Ignorar neste mês</button>
          </div>
        </div>`).join('')}`
        : '<p style="margin:8px 0;font-size:14px">✅ Nenhum lançamento suspeito neste mês.</p>'}
      <p class="ia-nota" id="ia-suspeito-nota" aria-live="polite"></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button type="button" class="u-btn u-btn--primary" id="ia-falar-escrever">🎤 Falar ou escrever</button>
      </div>
      <div style="margin-top:16px">
        <strong style="font-size:14px">Pergunte sobre o app</strong>
        <div class="ia-exemplos" style="margin-top:8px">
          ${PERGUNTAS_RAPIDAS_IA.map((q) => `<button type="button" class="ia-chip" data-pergunta="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
        <span class="ia-ajuda-linha">
          <input id="ia-ajuda-pergunta" type="text" placeholder="Ex.: como funciona o Saldo Livre?" aria-label="Pergunte sobre o app">
          <button type="button" class="u-btn u-btn--outline" id="ia-ajuda-btn">Perguntar</button>
        </span>
        <p id="ia-ajuda-resposta" style="margin:8px 0 0;font-size:14px;line-height:1.45" aria-live="polite"></p>
        <div id="ia-ajuda-guia" style="margin-top:8px"></div>
      </div>
      <p class="ia-nota">🔒 Interpretação e aprendizado neste aparelho. Ditado por voz segue as regras do aparelho/sistema. Nada salva sem sua confirmação.</p>
    </div></div>`;
}

export function setupIaCard(root, { ano, mes, transacoes } = {}) {
  if (!root) return;
  root.querySelector('#ia-falar-escrever')?.addEventListener('click', () => abrirFalarOuEscrever());
  const agora = new Date();
  const anoRef = ano || window?.appState?.selectedYear || agora.getFullYear();
  const mesRef = mes || window?.appState?.selectedMonth || agora.getMonth() + 1;
  root.querySelectorAll('[data-acao]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { acao, id } = btn.dataset;
      if (acao === 'corrigir') {
        const tx = (transacoes || window?.appState?.transactions || []).find((t) => t.id === id);
        if (tx) window.showAddTransactionModal?.(tx);
        return;
      }
      marcarSuspeitoIa(id, acao, anoRef, mesRef);
      btn.closest('[data-suspeito]')?.remove();
      const nota = root.querySelector('#ia-suspeito-nota');
      if (nota) {
        nota.textContent = acao === 'ok'
          ? 'Marcado como correto neste aparelho. Não aviso de novo deste lançamento.'
          : 'Ignorado neste mês neste aparelho.';
      }
    });
  });
  const perguntar = (texto) => {
    const input = root.querySelector('#ia-ajuda-pergunta');
    const saida = root.querySelector('#ia-ajuda-resposta');
    const guiaBox = root.querySelector('#ia-ajuda-guia');
    const pergunta = texto ?? input?.value ?? '';
    if (input && texto) input.value = texto;
    const r = responderAjuda(pergunta);
    if (!r) return;
    if (saida) saida.textContent = r.resposta;
    if (guiaBox) {
      guiaBox.innerHTML = r.topico
        ? `<button type="button" class="u-btn u-btn--outline" id="ia-abrir-guia">📚 Abrir no guia: ${esc(r.topico)}</button>`
        : '';
      guiaBox.querySelector('#ia-abrir-guia')?.addEventListener('click', async () => {
        const { abrirGuia } = await import('../onboarding/guia.js');
        abrirGuia(r.topico);
      });
    }
  };
  root.querySelector('#ia-ajuda-btn')?.addEventListener('click', () => perguntar());
  root.querySelector('#ia-ajuda-pergunta')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); perguntar(); }
  });
  root.querySelectorAll('[data-pergunta]').forEach((chip) => {
    chip.addEventListener('click', () => perguntar(chip.dataset.pergunta));
  });
}

// ---------------- Salvar da prévia, com Desfazer ----------------
async function salvarPreviaIa(estado) {
  const user = window?.appState?.currentUser;
  const budget = window?.appState?.currentBudget;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento para salvar.');
  let categoriaId = estado.categoriaId || null;
  if (!categoriaId && estado.categoriaNovaNome) {
    const { createCategory } = await import('../categories/service.js');
    const criada = await createCategory({ nome: estado.categoriaNovaNome, tipo: estado.tipo, limite: null });
    categoriaId = criada.id;
  }
  const dados = {
    descricao: estado.descricao.trim(),
    valor: Math.round(parseFloat(estado.valor) * 100) / 100,
    tipo: estado.tipo,
    categoriaId,
    data: estado.data,
    ...dadosFormaPagamento(estado.formaPagamento, estado.cartaoId, estado.tipo, estado.modo),
  };
  const svc = await import('../transactions/service.js');
  let ids = [];
  let recorrenteId = null;
  if (estado.modo === 'recorrente') {
    const { addRecorrente } = await import('../recorrentes/service.js');
    recorrenteId = await addRecorrente(user.uid, budget.id, {
      descricao: dados.descricao, valor: dados.valor, valorTotal: dados.valor,
      categoriaId: dados.categoriaId, tipo: dados.tipo, dataInicio: dados.data,
      diaLancamento: Number(String(dados.data).split('-')[2]) || 1,
      parcelasRestantes: null, parcelasTotal: null, ativa: true,
      formaPagamento: dados.formaPagamento, cartaoId: dados.cartaoId,
      efetivarMesAtual: true,
    });
    const id = await svc.addTransactionWithNotifications(
      { ...dados, recorrenteId, recorrenteNome: dados.descricao }, { silencioso: true });
    ids = [id].filter(Boolean);
  } else if (estado.modo === 'parcelada' && parseInt(estado.parcelas, 10) > 1) {
    const { gerarParcelasCartao } = await import('../busca-metas/buscaMetas.js');
    ids = await svc.addTransactionsWithNotifications(
      gerarParcelasCartao(dados, parseInt(estado.parcelas, 10)), { silencioso: true });
  } else {
    const id = await svc.addTransactionWithNotifications(dados, { silencioso: true });
    ids = [id].filter(Boolean);
  }
  // Correção de categoria aprende neste aparelho, reversível em Configurações.
  if (estado.categoriaCorrigida && categoriaId) {
    const cat = (window?.appState?.categories || []).find((c) => c.id === categoriaId);
    if (cat) aprenderCategoriaIa(dados.descricao, cat, dados.tipo);
  }
  guardarFraseRecenteIa(estado.frase);
  window.refreshCurrentView?.();
  return { ids, recorrenteId, dados };
}

async function desfazerSalvarIa({ ids, recorrenteId }) {
  const repo = await import('../../data/repositories/transactionsRepo.js');
  for (const id of ids || []) {
    try { await repo.remove(id); } catch {}
  }
  if (recorrenteId) {
    try {
      const { deleteRecorrente } = await import('../recorrentes/service.js');
      await deleteRecorrente(window?.appState?.currentUser?.uid, recorrenteId);
    } catch {}
  }
  window.refreshCurrentView?.();
}

// ---------------- Folha Falar ou escrever ----------------
export async function abrirFalarOuEscrever(opcoes = {}) {
  if (!iaAtiva()) {
    window.Snackbar?.show?.('A IA local está desligada neste aparelho. Ligue em Configurações → IA local. O lançamento manual continua igual.', 'info');
    return null;
  }
  document.getElementById('ia-falar-overlay')?.remove();
  const abridor = document.activeElement;
  const categorias = window?.appState?.categories || [];
  const transacoes = window?.appState?.transactions || [];
  const cartoes = lerCartoes(window?.appState?.currentBudget?.id || 'padrao');
  const recentes = frasesRecentesIa().filter((f) => !EXEMPLOS_IA.includes(f));
  const vozLigada = iaVozAtiva();
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  const overlay = document.createElement('div');
  overlay.id = 'ia-falar-overlay';
  overlay.className = 'ia-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'ia-falar-titulo');
  overlay.innerHTML = `
    <div class="ia-folha">
      <div class="ia-topo">
        <h2 id="ia-falar-titulo">🎤 Falar ou escrever</h2>
        <button type="button" class="ia-fechar" id="ia-fechar" aria-label="Fechar">✕</button>
      </div>
      <p class="ia-lead">Fale ou escreva como você fala. Confira a prévia, toque num campo para corrigir e salve ali mesmo.</p>
      ${privacidadeIaVista() ? '' : `
      <div class="ia-privacidade" id="ia-privacidade">
        <strong>Antes de começar:</strong> ${esc(PRIVACIDADE_IA_CURTA)}
        <div class="ia-acoes"><button type="button" class="ia-btn ia-btn--salvar" id="ia-privacidade-ok">Entendi, continuar</button></div>
      </div>`}
      <div id="ia-corpo" ${privacidadeIaVista() ? '' : 'hidden'}>
        <div class="ia-exemplos" aria-label="Exemplos tocáveis">
          ${EXEMPLOS_IA.map((e) => `<button type="button" class="ia-chip" data-exemplo="${esc(e)}">${esc(e)}</button>`).join('')}
          ${recentes.map((e) => `<button type="button" class="ia-chip" data-exemplo="${esc(e)}">↺ ${esc(e)}</button>`).join('')}
        </div>
        <label class="ia-campo" for="ia-frase">Sua frase</label>
        <div class="ia-frase-linha">
          <textarea class="ia-frase" id="ia-frase" rows="2" autocomplete="off"
            placeholder="gastei 50 no mercado ontem no Pix"></textarea>
          <button type="button" class="ia-mic" id="ia-mic" aria-pressed="false"
            aria-label="Falar pelo microfone" ${vozLigada && Reconhecimento ? '' : 'disabled'}>🎤</button>
        </div>
        <p class="ia-nota" id="ia-voz-nota">${vozLigada
          ? (Reconhecimento
            ? 'Toque no microfone e fale, ou dite pelo teclado. A voz segue as regras do aparelho/sistema; a interpretação é neste aparelho.'
            : 'Microfone do navegador não disponível aqui: dite pelo teclado (tecla do microfone) ou escreva. A interpretação é neste aparelho.')
          : 'Voz desligada em Configurações → IA local. Escreva a frase ou religue a voz lá.'}</p>
        <p class="ia-erro" id="ia-erro" aria-live="polite" hidden></p>
        <div id="ia-previa-box"></div>
        <p class="ia-nota">Corrigiu algo? Escreva ou fale a correção, ex.: “não foi 60”, “troca para ontem”, “no Pix”, “em 3x” — e toque em Aplicar correção.</p>
        <div class="ia-acoes">
          <button type="button" class="ia-btn" id="ia-corrigir-frase">Aplicar correção</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const fraseEl = overlay.querySelector('#ia-frase');
  const erroEl = overlay.querySelector('#ia-erro');
  const previaBox = overlay.querySelector('#ia-previa-box');
  let estado = null;
  let reconhecimento = null;
  let ouvindo = false;

  // Teclado aberto não cobre prévia/botões: folha acompanha a área visível.
  const ajustarViewport = () => {
    if (window.visualViewport) overlay.style.height = `${window.visualViewport.height}px`;
  };
  ajustarViewport();
  window.visualViewport?.addEventListener('resize', ajustarViewport);

  const fechar = () => {
    try { reconhecimento?.stop(); } catch {}
    window.visualViewport?.removeEventListener('resize', ajustarViewport);
    overlay.remove();
    try { abridor?.focus?.({ preventScroll: true }); } catch {}
  };
  overlay.querySelector('#ia-fechar').addEventListener('click', fechar);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) fechar(); });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { fechar(); return; }
    if (e.key !== 'Tab') return;
    const focaveis = [...overlay.querySelectorAll('button:not(:disabled), input, select, textarea')]
      .filter((el) => el.offsetParent !== null);
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  });
  overlay.querySelector('#ia-privacidade-ok')?.addEventListener('click', () => {
    marcarPrivacidadeIaVista();
    overlay.querySelector('#ia-privacidade')?.remove();
    overlay.querySelector('#ia-corpo').hidden = false;
    fraseEl.focus();
  });

  const mostrarErro = (texto) => {
    erroEl.hidden = !texto;
    erroEl.textContent = texto || '';
  };

  function renderPrevia() {
    if (!estado) { previaBox.innerHTML = ''; return; }
    const faltas = faltantesIa(estado);
    const falta = (campo) => faltas.some((f) => f.campo === campo);
    const avisos = conferirPreviaIa(estado, transacoes);
    const catsTipo = categorias.filter((c) => !c.tipo || c.tipo === estado.tipo);
    const opcoesCat = [
      `<option value="" ${!estado.categoriaId && !estado.categoriaNovaNome ? 'selected' : ''}>Sem categoria</option>`,
      ...(estado.categoriaNovaNome
        ? [`<option value="__nova__" selected>Criar categoria ${esc(estado.categoriaNovaNome)}</option>`] : []),
      ...catsTipo.map((c) => `<option value="${esc(c.id)}" ${estado.categoriaId === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`),
    ].join('');
    const opcoesForma = FORMAS_PAGAMENTO.map(([v, rotulo]) =>
      `<option value="${v}" ${estado.formaPagamento === v ? 'selected' : ''}>${rotulo}</option>`).join('');
    const opcoesCartao = [
      `<option value="" ${!estado.cartaoId ? 'selected' : ''}>Cartão não informado (estimado)</option>`,
      ...cartoes.map((c) => `<option value="${esc(c.id)}" ${String(estado.cartaoId) === String(c.id) ? 'selected' : ''}>💳 ${esc(c.nome)}</option>`),
    ].join('');
    const seg = (campo, valor, rotulo) =>
      `<button type="button" data-seg="${campo}" data-valor="${valor}" aria-pressed="${estado[campo] === valor}">${rotulo}</button>`;

    previaBox.innerHTML = `
    <div class="ia-previa" aria-live="polite">
      <h3>Confira e toque para corrigir</h3>
      <div class="ia-grade">
        <div class="ia-campo ia-campo--largo ${falta('tipo') ? 'ia-campo--falta' : ''}">Tipo
          <div class="ia-segmento" role="group" aria-label="Tipo">
            ${seg('tipo', 'despesa', '💸 Despesa')}${seg('tipo', 'receita', '💰 Receita')}
          </div>
        </div>
        <label class="ia-campo ${falta('valor') ? 'ia-campo--falta' : ''}">Valor (R$)
          <input id="ia-c-valor" type="number" inputmode="decimal" step="0.01" min="0"
            value="${estado.valor ?? ''}" placeholder="0,00">
        </label>
        <label class="ia-campo ${falta('data') ? 'ia-campo--falta' : ''}">Data
          <input id="ia-c-data" type="date" value="${esc(estado.data || '')}">
        </label>
        <label class="ia-campo ia-campo--largo ${falta('descricao') ? 'ia-campo--falta' : ''}">Descrição
          <input id="ia-c-descricao" type="text" value="${esc(estado.descricao || '')}" placeholder="O que foi?">
        </label>
        <label class="ia-campo ia-campo--largo">Categoria
          <select id="ia-c-categoria">${opcoesCat}</select>
        </label>
        ${estado.sugestoes?.length ? `<div class="ia-campo--largo">
          <span style="font-size:13px;font-weight:700">Sugestões (toque para usar)</span>
          <div class="ia-sugestoes">
            ${estado.sugestoes.map((s) => `
              <button type="button" class="ia-sugestao" data-sugestao="${esc(s.categoriaId)}"
                aria-pressed="${estado.categoriaId === s.categoriaId}">${esc(s.nome)}
                <small>${esc(s.motivo)}</small></button>`).join('')}
          </div>
          ${estado.categoriaCorrigida ? '<p class="ia-nota">Ao salvar, lembro desta correção neste aparelho. Dá para apagar em Configurações → IA local.</p>' : ''}
        </div>` : ''}
        ${estado.tipo === 'despesa' ? `
        <label class="ia-campo">Pagamento
          <select id="ia-c-forma" ${estado.modo === 'parcelada' ? 'disabled' : ''}>${opcoesForma}</select>
        </label>
        <label class="ia-campo" ${estado.formaPagamento === 'cartao-credito' ? '' : 'hidden'}>Qual cartão?
          <select id="ia-c-cartao">${opcoesCartao}</select>
        </label>` : ''}
        <div class="ia-campo ia-campo--largo">Como lançar
          <div class="ia-segmento" role="group" aria-label="Como lançar">
            ${seg('modo', 'avista', 'À vista')}${seg('modo', 'parcelada', 'Parcelada')}${seg('modo', 'recorrente', 'Recorrente')}
          </div>
        </div>
        ${estado.modo === 'parcelada' ? `
        <label class="ia-campo ${falta('parcelas') ? 'ia-campo--falta' : ''}">Quantas vezes?
          <input id="ia-c-parcelas" type="number" inputmode="numeric" min="2" max="24" step="1"
            value="${estado.parcelas ?? ''}" placeholder="3">
        </label>
        <p class="ia-nota" style="align-self:end">${estado.valor > 0 && estado.parcelas >= 2
          ? `${estado.parcelas}x de ${fmtReais(estado.valor / estado.parcelas)} — total ${fmtReais(estado.valor)}, um lançamento por mês.`
          : 'O valor acima é o total da compra.'}</p>` : ''}
        ${estado.modo === 'recorrente'
          ? '<p class="ia-nota ia-campo--largo">♻️ Repete todo mês, sem quantidade e sem data para acabar. Desative em Compromissos quando quiser.</p>' : ''}
      </div>
      ${avisos.map((a) => `<p class="ia-alerta">⚠️ ${esc(a)}</p>`).join('')}
      ${faltas.map((f) => `<p class="ia-erro">${esc(f.pergunta)}</p>`).join('')}
      <div class="ia-acoes">
        <button type="button" class="ia-btn" id="ia-mais-detalhes">Mais detalhes</button>
        <button type="button" class="ia-btn ia-btn--salvar" id="ia-salvar" ${faltas.length ? 'disabled' : ''}>Salvar lançamento</button>
      </div>
    </div>`;

    const ligar = (sel, evento, fn) => previaBox.querySelector(sel)?.addEventListener(evento, fn);
    previaBox.querySelectorAll('[data-seg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const { seg: campo, valor } = btn.dataset;
        estado[campo] = valor;
        if (campo === 'tipo') {
          estado.tipoExplicito = true;
          if (valor === 'receita') { estado.formaPagamento = ''; estado.cartaoId = ''; }
          estado.sugestoes = categoriasSugeridasIa(estado.descricao, categorias, transacoes, valor);
          if (!estado.categoriaManual) estado.categoriaId = estado.sugestoes[0]?.categoriaId || '';
        }
        if (campo === 'modo' && valor === 'parcelada') {
          estado.formaPagamento = 'cartao-credito';
          if (!(estado.parcelas >= 2)) estado.parcelas = 2;
        }
        renderPrevia();
      });
    });
    ligar('#ia-c-valor', 'input', (e) => { estado.valor = parseFloat(e.target.value) || null; atualizarSalvar(); });
    ligar('#ia-c-valor', 'change', () => renderPrevia());
    ligar('#ia-c-data', 'change', (e) => { estado.data = e.target.value; renderPrevia(); });
    ligar('#ia-c-descricao', 'input', (e) => {
      estado.descricao = e.target.value;
      // Não troca categoria silenciosamente depois que a pessoa escolheu.
      if (!estado.categoriaManual) {
        estado.sugestoes = categoriasSugeridasIa(estado.descricao, categorias, transacoes, estado.tipo);
      }
      atualizarSalvar();
    });
    ligar('#ia-c-descricao', 'change', () => renderPrevia());
    const escolherCategoria = (id) => {
      const anterior = estado.categoriaId;
      estado.categoriaId = id === '__nova__' ? '' : id;
      if (id !== '__nova__') estado.categoriaNovaNome = '';
      estado.categoriaManual = true;
      estado.categoriaCorrigida = !!id && id !== '__nova__' && id !== anterior;
      renderPrevia();
    };
    ligar('#ia-c-categoria', 'change', (e) => escolherCategoria(e.target.value));
    previaBox.querySelectorAll('[data-sugestao]').forEach((btn) => {
      btn.addEventListener('click', () => escolherCategoria(btn.dataset.sugestao));
    });
    ligar('#ia-c-forma', 'change', (e) => {
      estado.formaPagamento = e.target.value;
      if (estado.formaPagamento !== 'cartao-credito') estado.cartaoId = '';
      renderPrevia();
    });
    ligar('#ia-c-cartao', 'change', (e) => { estado.cartaoId = e.target.value; });
    ligar('#ia-c-parcelas', 'input', (e) => { estado.parcelas = parseInt(e.target.value, 10) || null; atualizarSalvar(); });
    ligar('#ia-c-parcelas', 'change', () => renderPrevia());

    function atualizarSalvar() {
      const btn = previaBox.querySelector('#ia-salvar');
      if (btn) btn.disabled = faltantesIa(estado).length > 0;
    }

    previaBox.querySelector('#ia-mais-detalhes')?.addEventListener('click', () => {
      const dados = {
        tipo: estado.tipo, valor: estado.valor, descricao: estado.descricao,
        data: estado.data, categoriaId: estado.categoriaId || undefined,
        categoriaNovaNome: estado.categoriaNovaNome || undefined,
        formaPagamento: estado.formaPagamento || undefined,
        cartaoId: estado.cartaoId || undefined,
        modoLancamento: estado.modo, parcelas: estado.parcelas || undefined,
      };
      fechar();
      window.showAddTransactionModal?.(dados);
    });

    previaBox.querySelector('#ia-salvar')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Salvando…';
      try {
        const salvo = await salvarPreviaIa(estado);
        fechar();
        const rotulo = estado.tipo === 'receita' ? 'Receita' : 'Despesa';
        window.Snackbar?.show?.(
          `${rotulo} de ${fmtReais(estado.valor)} salva com sucesso`, 'success', 8000,
          {
            label: 'Desfazer',
            onClick: async () => {
              await desfazerSalvarIa(salvo);
              window.Snackbar?.show?.('Lançamento desfeito', 'success');
            },
          });
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Salvar lançamento';
        mostrarErro(err?.message || 'Não consegui salvar. Sua frase e a prévia continuam aqui.');
      }
    });
  }

  function interpretar(texto) {
    const limpo = String(texto || '').trim();
    if (limpo.length < 3) {
      estado = null;
      renderPrevia();
      mostrarErro(limpo ? 'Escreva um pouco mais, ex.: “gastei 50 no mercado ontem”.' : '');
      return;
    }
    const anterior = estado;
    estado = interpretarFraseIa(limpo, { categorias, transacoes, cartoes });
    // Escolha manual de categoria não é trocada silenciosamente ao
    // reinterpretar a frase.
    if (anterior?.categoriaManual && anterior.categoriaId) {
      estado.categoriaId = anterior.categoriaId;
      estado.categoriaManual = true;
      estado.categoriaCorrigida = anterior.categoriaCorrigida;
    }
    mostrarErro('');
    renderPrevia();
  }

  let timer = null;
  fraseEl.addEventListener('input', () => {
    fraseEl.style.height = 'auto';
    fraseEl.style.height = `${Math.min(120, fraseEl.scrollHeight)}px`;
    clearTimeout(timer);
    timer = setTimeout(() => interpretar(fraseEl.value), 350);
  });
  overlay.querySelectorAll('[data-exemplo]').forEach((chip) => {
    chip.addEventListener('click', () => {
      fraseEl.value = chip.dataset.exemplo;
      interpretar(fraseEl.value);
      fraseEl.focus();
    });
  });
  overlay.querySelector('#ia-corrigir-frase').addEventListener('click', () => {
    const texto = fraseEl.value.trim();
    if (!estado) { interpretar(texto); return; }
    const resultado = aplicarCorrecaoIa(estado, texto, { categorias, cartoes });
    if (!resultado) {
      mostrarErro('Não entendi a correção. Tente “não foi 60”, “troca para ontem”, “no Pix” ou “em 3x” — sua frase continua aqui.');
      return;
    }
    estado = resultado.estado;
    mostrarErro('');
    renderPrevia();
    const nota = document.createElement('p');
    nota.className = 'ia-nota';
    nota.textContent = `Corrigido: ${resultado.mudou.join(', ')}. Confira a prévia e salve.`;
    previaBox.appendChild(nota);
  });

  // Microfone do navegador (quando existe e a voz está ligada).
  const micBtn = overlay.querySelector('#ia-mic');
  micBtn?.addEventListener('click', () => {
    if (!Reconhecimento || !vozLigada) return;
    if (ouvindo) { try { reconhecimento?.stop(); } catch {} return; }
    reconhecimento = new Reconhecimento();
    reconhecimento.lang = 'pt-BR';
    reconhecimento.interimResults = true;
    reconhecimento.continuous = false;
    ouvindo = true;
    micBtn.setAttribute('aria-pressed', 'true');
    micBtn.textContent = '⏹️';
    mostrarErro('Ouvindo… fale a frase, ex.: “gastei 50 no mercado ontem”.');
    reconhecimento.onresult = (event) => {
      let texto = '';
      for (const resultado of event.results) texto += resultado[0]?.transcript || '';
      if (texto.trim()) {
        // Se já há prévia, a fala nova pode ser correção natural.
        if (estado && aplicarCorrecaoIa(estado, texto, { categorias, cartoes })) {
          fraseEl.value = texto.trim();
          overlay.querySelector('#ia-corrigir-frase').click();
        } else {
          fraseEl.value = texto.trim();
          interpretar(fraseEl.value);
        }
      }
    };
    reconhecimento.onerror = (event) => {
      const mensagens = {
        'not-allowed': 'Microfone não liberado. Libere nas permissões do aparelho ou dite/escreva no campo — sua frase continua aqui.',
        'service-not-allowed': 'Ditado não liberado neste aparelho. Dite pelo teclado ou escreva a frase.',
        'no-speech': 'Não ouvi nenhuma fala. Toque no microfone e fale perto dele, ou escreva.',
        network: 'O ditado do aparelho falhou. Tente de novo ou escreva a frase.',
      };
      mostrarErro(mensagens[event.error] || 'Não consegui reconhecer a voz agora. Escreva ou dite pelo teclado.');
    };
    reconhecimento.onend = () => {
      ouvindo = false;
      micBtn.setAttribute('aria-pressed', 'false');
      micBtn.textContent = '🎤';
    };
    try { reconhecimento.start(); } catch {
      ouvindo = false;
      micBtn.setAttribute('aria-pressed', 'false');
      micBtn.textContent = '🎤';
      mostrarErro('Não consegui abrir o microfone. Dite pelo teclado ou escreva a frase.');
    }
  });

  if (opcoes.frase) {
    fraseEl.value = opcoes.frase;
    if (privacidadeIaVista()) interpretar(opcoes.frase);
  }
  if (privacidadeIaVista()) setTimeout(() => fraseEl.focus(), 60);
  return overlay;
}

// Compatibilidade com chamadas antigas.
export const abrirLancamentoPorTexto = abrirFalarOuEscrever;
