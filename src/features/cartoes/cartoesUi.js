// Telas da Fatura sob controle: resumo no Dashboard, cartões no topo
// de Compromissos e cadastro em Configurações. Só apresentação +
// cadastro local: quem calcula é cartoes.js (puro) e nada aqui cria
// lançamento nem mexe no saldo — a fatura lê as parcelas que já
// existem. Parcelas sem vínculo com cartão cadastrado aparecem como
// comprometido ESTIMADO, rotulado (o app não guarda de qual cartão
// cada parcela é).
import {
  calcularFatura, simularCompraCartao, comprometidoSemVinculo,
  lerCartoes, salvarCartoes, validarCartao, normalizarCartao,
} from './cartoes.js';
import { parseValor } from '../saldo-livre/saldoLivre.js';
import { fmtBRL } from '../saldo-livre/saldoLivreUi.js';
import { showConfirmationModal } from '../ui/confirmModal.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
));
const fmtData = (d) => d
  ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
  : '—';

export function budgetIdCartoes() {
  return window?.appState?.currentBudget?.id || 'padrao';
}

function avisarCartoes(mensagem) {
  try { window.Snackbar?.show?.(mensagem, 'success'); } catch {}
  try { window.dispatchEvent(new CustomEvent('servo:cartoes-updated')); } catch {}
}

// Com um cartão só, as parcelas sem vínculo entram como estimado nele.
// Com vários, não entram em nenhum (não contar a mesma parcela em
// todos): o estimado sem vínculo aparece separado.
function resultados(cartoes, transacoes, hoje = new Date()) {
  const lista = (cartoes || []).filter(Boolean);
  return lista.map((c) => calcularFatura(c, transacoes, hoje,
    { incluirSemVinculo: lista.length === 1 }));
}

function notaEstimado(r, variosCartoes, semVinculo) {
  const partes = [];
  if (r.temEstimado) {
    partes.push('Inclui parcelas do cartão sem vínculo com cartão cadastrado, como comprometido estimado.');
  }
  if (variosCartoes && semVinculo?.total > 0) {
    partes.push(`Parcelas sem cartão vinculado (estimado, fora dos limites acima): ${fmtBRL(semVinculo.total)}.`);
  }
  partes.push('Compra à vista no cartão não tem marcação no app e não entra nesta conta.');
  return partes.join(' ');
}

// ---------- Resumo no Dashboard (abaixo do Saldo Livre) ----------
export function faturaResumoHtml(cartoes, transacoes, hoje = new Date()) {
  const lista = (cartoes || []).filter(Boolean);
  if (!lista.length) return '';
  const rs = resultados(lista, transacoes, hoje);
  const semVinculo = lista.length > 1
    ? comprometidoSemVinculo(lista, transacoes, hoje) : null;
  const linhas = rs.map((r) => `
    <div class="ft-resumo-linha">
      <span class="ft-resumo-nome">💳 ${esc(r.cartao.nome)}
        <small>fecha dia ${r.proximoFechamento.getDate()} (${esc(r.avisoFecha.toLowerCase())}) · vence ${fmtData(r.vencimentoAtual)}</small>
      </span>
      <span class="ft-resumo-valor">${esc(fmtBRL(r.faturaAtual))}
        <small class="${r.estourouLimite ? 'ft-negativo' : ''}">limite livre ${esc(fmtBRL(r.limiteLivre))}</small>
      </span>
    </div>`).join('');
  return `
  <div class="mb-8 dash-summary-wrap">
    <section class="ft-card" aria-label="Fatura sob controle">
      <div class="ft-topo">
        <span class="ft-titulo">💳 Fatura sob controle</span>
        <span class="ft-selo">${esc(rs[0].avisoFecha)}</span>
      </div>
      <p class="ft-frase">Fatura atual: <strong>${esc(fmtBRL(rs.reduce((s, r) => s + r.faturaAtual, 0)))}</strong>
        <span>fecha dia ${rs[0].proximoFechamento.getDate()}</span></p>
      ${linhas}
      <p class="ft-nota">${esc(notaEstimado(rs[0], lista.length > 1, semVinculo))}</p>
      <button type="button" class="ft-btn" data-ft-ir-compromissos>Ver cartões em Compromissos</button>
    </section>
  </div>`;
}

export function setupFaturaResumo(container) {
  container?.querySelector('[data-ft-ir-compromissos]')
    ?.addEventListener('click', () => { window.location.hash = '#/recorrentes'; });
}

// ---------- Cartões no topo de Compromissos ----------
function cartaoDetalheHtml(r, variosCartoes, semVinculo) {
  const pct = r.percentualLimite === null ? 0 : Math.min(100, Math.max(0, r.percentualLimite));
  return `
  <article class="ft-card ft-card--detalhe" data-ft-cartao="${esc(r.cartao.id || '')}">
    <div class="ft-topo">
      <span class="ft-titulo">💳 ${esc(r.cartao.nome)}</span>
      <span class="ft-selo">${esc(r.avisoFecha)}</span>
    </div>
    <p class="ft-frase">Fatura atual: <strong>${esc(fmtBRL(r.faturaAtual))}</strong>
      <span>fecha dia ${r.proximoFechamento.getDate()} (${fmtData(r.proximoFechamento)}) · vence ${fmtData(r.vencimentoAtual)}</span></p>
    <div class="ft-barra" role="img" aria-label="Limite comprometido: ${r.percentualLimite ?? 0}% de ${esc(fmtBRL(r.cartao.limite))}">
      <span class="ft-barra-fill${r.estourouLimite ? ' ft-barra-fill--estourou' : ''}" style="width:${pct.toFixed(0)}%"></span>
    </div>
    <ul class="ft-conta">
      <li><span>Limite do cartão</span><strong>${esc(fmtBRL(r.cartao.limite))}</strong></li>
      <li><span>Fatura atual (fecha ${fmtData(r.proximoFechamento)})</span><strong>− ${esc(fmtBRL(r.faturaAtual))}</strong></li>
      <li><span>Próxima fatura (fecha ${fmtData(r.fechamentoSeguinte)}, vence ${fmtData(r.vencimentoProxima)})</span><strong>− ${esc(fmtBRL(r.proximaFatura))}</strong></li>
      <li><span>Parcelas depois da próxima</span><strong>− ${esc(fmtBRL(r.alemDaProxima))}</strong></li>
      <li class="ft-conta-total"><span>Limite livre real</span>
        <strong class="${r.estourouLimite ? 'ft-negativo' : ''}">${esc(fmtBRL(r.limiteLivre))}</strong></li>
    </ul>
    ${r.estourouLimite
      ? `<p class="ft-alerta">🔴 Comprometido passa do limite em ${esc(fmtBRL(Math.abs(r.limiteLivre)))}.</p>` : ''}
    <p class="ft-nota">🗓️ Melhor dia de comprar: <strong>dia ${r.melhorDiaComprar.getDate()} (${fmtData(r.melhorDiaComprar)})</strong>,
      logo após o fechamento — a compra cai na próxima fatura e só vence ${fmtData(r.vencimentoProxima)}.
      Comprar hoje cai na fatura atual, que ${esc(r.avisoFecha.toLowerCase())} e vence ${fmtData(r.vencimentoAtual)}.</p>
    <p class="ft-nota">${esc(notaEstimado(r, variosCartoes, semVinculo))}</p>
    <div class="ft-sim">
      <label for="ft-sim-${esc(r.cartao.id || 'x')}">Comprar hoje cai onde? Valor (R$)</label>
      <div class="ft-sim-linha">
        <input id="ft-sim-${esc(r.cartao.id || 'x')}" data-ft-sim-input type="text"
          inputmode="decimal" autocomplete="off" placeholder="0,00">
        <button type="button" class="ft-btn ft-btn--sim" data-ft-sim-btn>Simular</button>
      </div>
      <div class="ft-sim-resultado" data-ft-sim-resultado aria-live="polite"></div>
    </div>
  </article>`;
}

export function compromissosCartoesHtml(cartoes, transacoes, hoje = new Date()) {
  const lista = (cartoes || []).filter(Boolean);
  const cabecalho = `
    <div class="flex items-center gap-2 mb-4">
      <div class="w-1 h-6 bg-gradient-to-b from-blue-500 to-green-500 rounded-full"></div>
      <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">💳 Cartões — fatura sob controle</h2>
    </div>`;
  if (!lista.length) {
    return `<div class="mb-8">${cabecalho}
      <div class="ft-card">
        <p class="ft-frase">Nenhum cartão cadastrado ainda.</p>
        <p class="ft-nota">Cadastre nome, limite, dia de fechamento e dia de vencimento em
          Configurações → Cartões. Aí o app mostra a fatura atual, quando fecha,
          o limite livre real (já descontando as parcelas futuras) e o melhor dia de comprar.</p>
        <button type="button" class="ft-btn" data-ft-ir-config>Cadastrar cartão em Configurações</button>
      </div>
    </div>`;
  }
  const rs = resultados(lista, transacoes, hoje);
  const semVinculo = lista.length > 1
    ? comprometidoSemVinculo(lista, transacoes, hoje) : null;
  return `<div class="mb-8">${cabecalho}
    <div class="ft-lista">${rs.map((r) => cartaoDetalheHtml(r, lista.length > 1, semVinculo)).join('')}</div>
  </div>`;
}

export function setupCompromissosCartoes(container, cartoes, transacoes, hoje = new Date()) {
  container?.querySelector('[data-ft-ir-config]')
    ?.addEventListener('click', () => { window.location.hash = '#/settings'; });
  const lista = (cartoes || []).filter(Boolean);
  const rs = resultados(lista, transacoes, hoje);
  container?.querySelectorAll('[data-ft-cartao]')?.forEach((el) => {
    const r = rs.find((x) => String(x.cartao.id || '') === el.getAttribute('data-ft-cartao'));
    if (!r) return;
    const input = el.querySelector('[data-ft-sim-input]');
    const saida = el.querySelector('[data-ft-sim-resultado]');
    const simular = () => {
      const valor = parseValor(input?.value);
      if (!(valor > 0)) {
        saida.innerHTML = '<p>Digite um valor maior que zero para simular.</p>';
        return;
      }
      const s = simularCompraCartao(r, valor);
      saida.innerHTML = `
        <p>Comprando <strong>${esc(fmtBRL(s.valor))} hoje</strong>, cai na <strong>fatura atual</strong>
          (${esc(r.avisoFecha.toLowerCase())}, vence ${fmtData(s.vencimentoAtual)}):
          fatura vai para <strong>${esc(fmtBRL(s.novaFaturaAtual))}</strong> e o limite livre para
          <strong class="${s.estouraLimite ? 'ft-negativo' : ''}">${esc(fmtBRL(s.novoLimiteLivre))}</strong>${s.estouraLimite ? ' — <strong>passa do limite</strong>' : ''}.</p>
        <p>Esperando o melhor dia (<strong>${fmtData(s.melhorDiaComprar)}</strong>), cai na próxima fatura
          (${esc(fmtBRL(s.proximaComCompra))}, vence ${fmtData(s.vencimentoProxima)}):
          ganha <strong>${s.diasGanhosEsperando} dias</strong> para pagar.</p>
        <p class="ft-nota">A simulação não salva nada.</p>`;
    };
    el.querySelector('[data-ft-sim-btn]')?.addEventListener('click', simular);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') simular(); });
    input?.addEventListener('input', () => { if (parseValor(input.value) > 0) simular(); });
  });
}

// ---------- Cadastro em Configurações ----------
export function settingsCartoesHtml() {
  return `
    <div class="settings-section">
      <div class="settings-section-head"><div class="settings-section-bar"></div><h2>💳 Cartões</h2></div>
      <div class="u-card settings-card">
        <p>Cadastre cada cartão com limite, dia de fechamento e dia de vencimento.
          A fatura atual, o limite livre real e o melhor dia de comprar aparecem completos
          na aba Análise, resumidos no Dashboard e no topo de Compromissos.</p>
        <div class="ft-lista" data-ft-settings-lista></div>
        <form class="ft-form" data-ft-form>
          <label>Nome do cartão<input data-ft-nome type="text" placeholder="Ex: Cartão principal" autocomplete="off" /></label>
          <label>Limite (R$)<input data-ft-limite type="text" inputmode="decimal" placeholder="3000" autocomplete="off" /></label>
          <div class="ft-form-row">
            <label>Fecha dia<input data-ft-fechamento type="number" min="1" max="31" inputmode="numeric" placeholder="25" /></label>
            <label>Vence dia<input data-ft-vencimento type="number" min="1" max="31" inputmode="numeric" placeholder="5" /></label>
          </div>
          <div class="ft-form-actions">
            <button type="submit" class="ft-btn" data-ft-salvar>💳 Cadastrar cartão</button>
            <button type="button" class="ft-btn ft-btn--outline" data-ft-cancelar hidden>Cancelar edição</button>
          </div>
        </form>
        <p class="ft-nota">Guardado <strong>neste aparelho, por orçamento</strong> (igual às metas):
          não vai para a nuvem nem para quem compartilha o orçamento. As parcelas já
          lançadas entram como comprometido estimado, porque o app não guarda de qual
          cartão cada parcela é.</p>
        <p data-ft-settings-status role="status"></p>
      </div>
    </div>`;
}

export function setupSettingsCartoes(scope = document) {
  const form = scope.querySelector?.('[data-ft-form]');
  if (!form || form.dataset.ftBound === '1') return;
  form.dataset.ftBound = '1';
  const listaEl = scope.querySelector('[data-ft-settings-lista]');
  const status = scope.querySelector('[data-ft-settings-status]');
  const nomeEl = form.querySelector('[data-ft-nome]');
  const limiteEl = form.querySelector('[data-ft-limite]');
  const fechaEl = form.querySelector('[data-ft-fechamento]');
  const venceEl = form.querySelector('[data-ft-vencimento]');
  const salvarBtn = form.querySelector('[data-ft-salvar]');
  const cancelarBtn = form.querySelector('[data-ft-cancelar]');
  let editandoId = null;

  const dizer = (msg) => { if (status) status.textContent = msg; };
  const limpar = () => {
    editandoId = null;
    nomeEl.value = ''; limiteEl.value = ''; fechaEl.value = ''; venceEl.value = '';
    salvarBtn.textContent = '💳 Cadastrar cartão';
    cancelarBtn.hidden = true;
  };
  const pintar = () => {
    const cartoes = lerCartoes(budgetIdCartoes());
    listaEl.innerHTML = cartoes.length ? cartoes.map((c) => `
      <div class="ft-settings-item">
        <span class="ft-resumo-nome">💳 ${esc(c.nome)}
          <small>limite ${esc(fmtBRL(c.limite))} · fecha dia ${c.diaFechamento} · vence dia ${c.diaVencimento}</small>
        </span>
        <span class="ft-settings-acoes">
          <button type="button" class="ft-acao" data-ft-editar="${esc(c.id)}" aria-label="Editar ${esc(c.nome)}">✏️</button>
          <button type="button" class="ft-acao ft-acao--danger" data-ft-excluir="${esc(c.id)}" aria-label="Excluir ${esc(c.nome)}">🗑️</button>
        </span>
      </div>`).join('')
      : '<p class="ft-nota">Nenhum cartão cadastrado neste orçamento ainda.</p>';
    listaEl.querySelectorAll('[data-ft-editar]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = lerCartoes(budgetIdCartoes())
          .find((x) => x.id === b.getAttribute('data-ft-editar'));
        if (!c) return;
        editandoId = c.id;
        nomeEl.value = c.nome;
        limiteEl.value = String(c.limite).replace('.', ',');
        fechaEl.value = c.diaFechamento;
        venceEl.value = c.diaVencimento;
        salvarBtn.textContent = 'Salvar cartão';
        cancelarBtn.hidden = false;
        nomeEl.focus?.();
      });
    });
    listaEl.querySelectorAll('[data-ft-excluir]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cartoes2 = lerCartoes(budgetIdCartoes());
        const c = cartoes2.find((x) => x.id === b.getAttribute('data-ft-excluir'));
        if (!c) return;
        const ok = await showConfirmationModal({
          title: `Excluir o cartão "${c.nome}"?`,
          message: 'Só sai o cadastro do cartão neste aparelho. Nenhum lançamento é apagado.',
          confirmText: 'Excluir cartão',
          variant: 'danger',
        });
        if (!ok) return;
        salvarCartoes(budgetIdCartoes(), cartoes2.filter((x) => x.id !== c.id));
        if (editandoId === c.id) limpar();
        pintar();
        dizer(`Cartão "${c.nome}" excluído.`);
        avisarCartoes('Cartão excluído');
      });
    });
  };

  cancelarBtn.addEventListener('click', () => { limpar(); dizer(''); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const dados = {
      id: editandoId || undefined,
      nome: nomeEl.value,
      limite: parseValor(limiteEl.value),
      diaFechamento: Number(fechaEl.value),
      diaVencimento: Number(venceEl.value),
    };
    const erro = validarCartao(dados);
    if (erro) { dizer(erro); return; }
    const cartao = normalizarCartao(dados);
    const cartoes = lerCartoes(budgetIdCartoes());
    const i = cartoes.findIndex((c) => c.id === cartao.id);
    if (i >= 0) cartoes[i] = cartao; else cartoes.push(cartao);
    salvarCartoes(budgetIdCartoes(), cartoes);
    const editado = i >= 0;
    limpar();
    pintar();
    dizer(editado ? `Cartão "${cartao.nome}" atualizado.` : `Cartão "${cartao.nome}" cadastrado. Veja a fatura completa na aba Análise.`);
    avisarCartoes(editado ? 'Cartão atualizado' : 'Cartão cadastrado');
  });
  pintar();
}
