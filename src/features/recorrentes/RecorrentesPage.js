import { calcularStatusRecorrente, loadRecorrentes, aplicarRecorrentesDoMes, deleteRecorrente as svcDeleteRecorrente, updateRecorrente as svcUpdateRecorrente } from './service.js';
import { eventBus } from '@core/events/eventBus.js';
import { mountPeriodIndicator } from '../../ui/PeriodIndicator.js';
import { showConfirmationModal, showMessageModal } from '../ui/confirmModal.js';
import { resumoParcelasCartaoDoMes } from '../busca-metas/buscaMetas.js';
import { dataTx } from '../melhorias/melhorias.js';
import { parseValor } from '../saldo-livre/saldoLivre.js';
import { lerCartoes } from '../cartoes/cartoes.js';
import { compromissosCartoesHtml, setupCompromissosCartoes, budgetIdCartoes } from '../cartoes/cartoesUi.js';

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const fmtValor = (n) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function render(container) {
  const root = document.createElement('div');
  root.className = 'recorrentes-page';

  // Header padrão das abas (sem seletor interativo de período)
  const header = document.createElement('div');
  header.className = 'tab-header mb-6';
  header.innerHTML = '<h2 class="tab-title-highlight">📌 Compromissos</h2>';
  root.appendChild(header);

  // Card inicial com ação
  const content = document.createElement('div');
  content.className = 'recorrentes-content';
  content.innerHTML = `
    <div class="bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 p-6">
      <div class="flex justify-between items-center mb-6">
        <h3 class="text-lg font-bold text-gray-900 dark:text-white">🔁 Gerenciar Recorrentes</h3>
  <button onclick="window.showAddRecorrenteModal && window.showAddRecorrenteModal()" class="u-btn u-btn--primary mobile-btn">
          ➕ Nova Recorrente
        </button>
      </div>
      <div class="text-center py-8">
        <div class="text-4xl mb-4">♻️</div>
        <p class="text-gray-600 dark:text-gray-400">Carregando seus recorrentes…</p>
        <p class="text-sm text-gray-500 dark:text-gray-500 mt-2">Carregando recorrentes...</p>
      </div>
    </div>
  `;
  root.appendChild(content);

  // Limpar container e adicionar
  if (container) {
    container.innerHTML = '';
    container.appendChild(root);
  }

  // Carregar e renderizar visão completa
  await renderRecorrentes();
}

// Render completo seguindo o padrão de tab-container
export async function renderRecorrentes() {
  try {
    // Render somente se a rota ativa for Recorrentes
    const hh = (window.location.hash || '').split('?')[0];
    if (hh !== '#/recorrentes') {
      return;
    }
    // Rate limit para evitar piscadas
    const now = Date.now();
    if (window.__lastRecorrentesRender && (now - window.__lastRecorrentesRender) < 300) {
      return;
    }
    window.__lastRecorrentesRender = now;

    // Garantir dados carregados
    await loadRecorrentes();

    const content = document.getElementById('app-content');
    const { year: selYear, month: selMonth } = getSelectedPeriod();

    // Preparar lista ordenada e status
    const items = (window.appState.recorrentes || []).slice().sort((a, b) => String(a.descricao || a.nome || '').localeCompare(String(b.descricao || b.nome || '')));
    const transacoes = window.appState.transactions || [];

    const mesesNomes = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const monthName = mesesNomes[selMonth - 1] || '';

  // Métricas do resumo
  let total = items.length;
    let aplicadasMes = 0;
    let pendentesMes = 0;
    let valorPotencialMes = 0;
    let valorAplicadoMes = 0;
    let valorPendenteMes = 0;
    // Só despesa entra no "total a pagar": recorrente de receita não é
    // conta para pagar.
    let valorRecorrentesPagarMes = 0;
    for (const it of items) {
      const ativo = it.ativa !== false;
      const v = Math.abs(parseValor(it.valor));
      const ehDespesa = it.tipo !== 'receita';
      const st = calcularStatusRecorrente(it, transacoes, selYear, selMonth);
      const aplicadaEsteMes = !!st?.foiEfetivadaEsteMes;
      const estaNaJanela = !st?.aposUltimaParcela && !st?.antesDaPrimeiraParcela;

      // Contabilizar como aplicada mesmo que esteja inativa após auto-inativação
      if (aplicadaEsteMes) {
        valorPotencialMes += v;
        if (ehDespesa) valorRecorrentesPagarMes += Math.abs(v);
        aplicadasMes++;
        valorAplicadoMes += v;
        continue;
      }

      // Pendentes contam somente se ainda ativas e dentro da janela do mês
      if (ativo && estaNaJanela) {
        valorPotencialMes += v;
        if (ehDespesa) valorRecorrentesPagarMes += Math.abs(v);
        pendentesMes++;
        valorPendenteMes += v;
      }
    }
    // Parcelas do cartão do mês entram aqui para a pessoa saber quanto
    // tem a pagar no mês: recorrentes + cartão, sem duplicar parcela
    // que já nasceu de uma recorrente.
    const cartaoMes = resumoParcelasCartaoDoMes(transacoes, selYear, selMonth);
    const totalPagarMes = valorRecorrentesPagarMes + cartaoMes.total;
  // Observação: breakdown ativas/inativas foi removido do subtítulo para seguir o padrão das outras páginas.
    const ativasPeriodo = aplicadasMes + pendentesMes; // Ativas no mês (na janela): aplicadas + pendentes

    // Habilitar modo compacto automático em telas pequenas
    const compactClass = (typeof window !== 'undefined' && window.innerWidth <= 480) ? 'recorrentes-compact' : '';
    content.innerHTML = `
      <div class="tab-container ${compactClass}">
        <div class="tab-header flex items-center justify-between">
          <h2 class="tab-title-highlight">📌 Compromissos</h2>
          <div id="rec-period-indicator"></div>
        </div>
        <div class="tab-content">
          <div class="content-spacing">
            ${compromissosCartoesHtml(lerCartoes(budgetIdCartoes()), transacoes)}
            <!-- ========== SEÇÃO 1: RESUMO ========== -->
            <div class="mb-8">
              <div class="flex items-center gap-2 mb-4">
                <div class="w-1 h-6 bg-gradient-to-b from-purple-500 to-green-500 rounded-full"></div>
                <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">💡 Resumo</h2>
              </div>
              <div class="bg-gradient-to-br from-purple-500 via-green-500 to-teal-600 rounded-2xl shadow-xl p-6 md:p-8 text-white mb-6 summary-card">
                <div class="flex items-center justify-between mb-6">
                  <div>
                    <h3 class="text-xl md:text-2xl font-bold">Visão Geral</h3>
                    <p class="text-xs opacity-90 mt-1">Período: ${String(selMonth).padStart(2,'0')}/${selYear}</p>
                    <button id="rec-summary-toggle" class="text-[11px] underline opacity-90 mt-1 hover:opacity-100 focus:outline-none">Mostrar detalhes</button>
                  </div>
                  <div class="text-right">
                    <div class="text-2xl md:text-3xl font-bold summary-value">R$ ${fmtValor(totalPagarMes)}</div>
                    <p class="text-xs opacity-90">Total a pagar no mês</p>
                    <p class="text-xs opacity-90 mt-1">Recorrentes R$ ${fmtValor(valorRecorrentesPagarMes)} + Cartão R$ ${fmtValor(cartaoMes.total)}</p>
                  </div>
                </div>
                <div id="rec-summary-details" class="hidden text-[12px] md:text-xs opacity-90 bg-white bg-opacity-10 rounded-lg p-3 mb-4">
                  <div class="flex flex-col gap-1">
                    <div>Total de recorrentes cadastradas: <strong>${total}</strong></div>
                    <div>Recorrentes a pagar: <strong>R$ ${fmtValor(valorRecorrentesPagarMes)}</strong></div>
                    <div>Parcelas do cartão (${cartaoMes.quantidade}): <strong>R$ ${fmtValor(cartaoMes.total)}</strong></div>
                    <div>Total a pagar no mês: <strong>R$ ${fmtValor(totalPagarMes)}</strong></div>
                    <div class="opacity-90">Dica: use as setas no topo para navegar entre meses.</div>
                  </div>
                </div>
                <div class="rec-summary-grid">
                  <div class="rec-stat">
                    <div class="rec-stat-icon">✅</div>
                    <div class="text-2xl md:text-3xl font-bold summary-value">${aplicadasMes}</div>
                    <div class="rec-stat-label">Aplicadas</div>
                    <div class="text-xs opacity-90 mt-1">R$ ${valorAplicadoMes.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
                  </div>
                  <div class="rec-stat">
                    <div class="rec-stat-icon">⏳</div>
                    <div class="text-2xl md:text-3xl font-bold summary-value">${pendentesMes}</div>
                    <div class="rec-stat-label">Pendentes</div>
                    <div class="text-xs opacity-90 mt-1">R$ ${valorPendenteMes.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
                  </div>
                  <div class="rec-stat">
                    <div class="rec-stat-icon">🟢</div>
                    <div class="text-2xl md:text-3xl font-bold summary-value">${ativasPeriodo}</div>
                    <div class="rec-stat-label">Ativas</div>
                  </div>
                </div>
              </div>
            </div>
            <div class="mb-8">
              <div class="flex items-center gap-2 mb-4">
                <div class="w-1 h-6 bg-gradient-to-b from-purple-500 to-green-500 rounded-full"></div>
                <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">🔧 Ações & Filtros</h2>
              </div>
              <div class="bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col md:flex-row gap-3 md:gap-4 md:items-center md:justify-between">
                <div class="text-sm text-gray-600 dark:text-gray-400">Período selecionado: <strong>${monthName}/${selYear}</strong></div>
                <div class="flex gap-2">
                  <button onclick="window.showAddRecorrenteModal && window.showAddRecorrenteModal()" class="u-btn u-btn--primary mobile-btn">➕ Nova</button>
                  <button ${pendentesMes === 0 ? 'disabled' : ''} onclick="window.efetivarRecorrentesMesAtual && window.efetivarRecorrentesMesAtual()" class="u-btn u-btn--outline mobile-btn" ${pendentesMes === 0 ? 'disabled' : ''}>
                    ⚡ Efetivar (${pendentesMes})
                  </button>
                </div>
              </div>
            </div>

            <div class="mb-8">
              <div class="flex items-center gap-2 mb-4">
                <div class="w-1 h-6 bg-gradient-to-b from-green-500 to-teal-500 rounded-full"></div>
                <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">📋 Lista de Recorrentes</h2>
              </div>
              <div id="rec-list" class="bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 p-4"></div>
            </div>

            <div class="mb-8">
              <div class="flex items-center gap-2 mb-4">
                <div class="w-1 h-6 bg-gradient-to-b from-green-500 to-teal-500 rounded-full"></div>
                <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">💳 Parcelas do cartão neste mês</h2>
              </div>
              <div id="rec-card-list" class="bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 p-4"></div>
            </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Atualizar modo compacto em resize para telas pequenas (evitar múltiplos listeners)
    try {
      const tabContainer = content.querySelector('.tab-container');
      const key = '__recResizeHandler';
      if (window[key]) {
        window.removeEventListener('resize', window[key]);
      }
      const updateCompact = () => {
        if (!tabContainer) return;
        if (window.innerWidth <= 480) {
          tabContainer.classList.add('recorrentes-compact');
        } else {
          tabContainer.classList.remove('recorrentes-compact');
        }
      };
      window[key] = updateCompact;
      updateCompact();
      window.addEventListener('resize', updateCompact, { passive: true });
    } catch {}

    // Montar indicador de período padrão no cabeçalho
    try { mountPeriodIndicator('#rec-period-indicator'); } catch {}
    try { setupCompromissosCartoes(content, lerCartoes(budgetIdCartoes()), transacoes); } catch {}

    // Renderizar lista
    const listEl = document.getElementById('rec-list');
    const cardListEl = document.getElementById('rec-card-list');
    if (cardListEl) {
      if (!cartaoMes.parcelas.length) {
        cardListEl.innerHTML = '<div class="empty-state"><div class="empty-icon">💳</div><div class="empty-text">Nenhuma parcela do cartão neste mês</div><div class="empty-description">Compras parceladas no cartão aparecem aqui no mês de cada parcela</div></div>';
      } else {
        cardListEl.innerHTML = cartaoMes.parcelas.map((t) => {
          const d = dataTx(t);
          const dataFmt = d
            ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
            : '';
          const badge = t.parcelaAtual && t.parcelasTotal
            ? `<span class="rec-badge">${escapeHtml(t.parcelaAtual)}/${escapeHtml(t.parcelasTotal)}</span>`
            : '';
          return `
            <div class="rec-item">
              <div class="rec-item-main">
                <div class="rec-item-name">${escapeHtml(t.descricao || 'Parcela do cartão')}${badge}</div>
                <div class="rec-item-meta"><span class="rec-item-value">R$ ${fmtValor(Math.abs(parseValor(t.valor)))}</span><span class="rec-status rec-status--pending">Parcela do cartão</span>${dataFmt ? `<span>${dataFmt}</span>` : ''}</div>
              </div>
            </div>
          `;
        }).join('') + `
          <div class="rec-item">
            <div class="rec-item-main">
              <div class="rec-item-name">Total do cartão neste mês</div>
              <div class="rec-item-meta"><span class="rec-item-value">R$ ${fmtValor(cartaoMes.total)}</span><span>${cartaoMes.quantidade} parcela(s)</span></div>
            </div>
          </div>
        `;
      }
    }
    // Toggle de detalhes do resumo
    try {
      const toggle = document.getElementById('rec-summary-toggle');
      const details = document.getElementById('rec-summary-details');
      if (toggle && details) {
        toggle.addEventListener('click', () => {
          const isHidden = details.classList.contains('hidden');
          if (isHidden) {
            details.classList.remove('hidden');
            toggle.textContent = 'Ocultar detalhes';
          } else {
            details.classList.add('hidden');
            toggle.textContent = 'Mostrar detalhes';
          }
        });
      }
    } catch {}

    if (!items.length) {
      listEl.innerHTML = '<div class="empty-state"><div class="empty-icon">♻️</div><div class="empty-text">Nenhuma recorrente cadastrada</div><div class="empty-description">Crie sua primeira recorrente para automatizar lançamentos</div><div class="mt-2"><button class="u-btn u-btn--primary mobile-btn w-full" onclick="window.showAddRecorrenteModal && window.showAddRecorrenteModal()">➕ Nova Recorrente</button></div></div>';
    } else {
      const ano = selYear; const mes = selMonth;
      const parts = items.map(it => {
        const st = calcularStatusRecorrente(it, transacoes, ano, mes);
        // Fora da janela do mês selecionado:
        // - Já passou da última parcela
        // - Ainda não chegou na primeira parcela (início futuro)
        if (st?.aposUltimaParcela || st?.antesDaPrimeiraParcela) {
          return null;
        }
        const nome = it.descricao || it.nome || it.name || it.id;
        const ativo = it.ativa !== false;
        const badge = st?.temParcelas ? `<span class="rec-badge">${st.parcelaAtual}/${st.totalParcelas}</span>` : '';
        const aplicado = st?.foiEfetivadaEsteMes ? '<span class="rec-status rec-status--applied">Aplicada neste mês</span>' : '<span class="rec-status rec-status--pending">Pendente neste mês</span>';
        const valorNum = Math.abs(parseValor(it.valor)).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
        return `
          <div class="rec-item">
            <div class="rec-item-main">
              <div class="rec-item-name ${ativo ? '' : 'rec-item-name--off'}">${escapeHtml(nome)}${badge}</div>
              <div class="rec-item-meta"><span class="rec-item-value">R$ ${valorNum}</span>${aplicado}<span class="rec-status ${ativo ? 'rec-status--active' : 'rec-status--off'}">${ativo ? 'Ativa' : 'Inativa'}</span></div>
            </div>
            <div class="rec-item-actions">
              <button class="rec-action rec-action--toggle" title="${ativo ? 'Desativar' : 'Ativar'}" onclick="window.toggleRecorrenteAtiva && window.toggleRecorrenteAtiva('${it.id}')" aria-label="${ativo ? 'Desativar' : 'Ativar'} recorrente" aria-pressed="${ativo}">${ativo ? '⏸️' : '▶️'}</button>
              <button class="rec-action" title="Editar" onclick="window.editRecorrente && window.editRecorrente('${it.id}')" aria-label="Editar recorrente">✏️</button>
              <button class="rec-action rec-action--danger" title="Apagar" onclick="window.deleteRecorrente && window.deleteRecorrente('${it.id}')" aria-label="Apagar recorrente">🗑️</button>
            </div>
          </div>
        `;
      });
      const finalHtml = parts.filter(Boolean).join('');
      listEl.innerHTML = finalHtml || '<div class="empty-state"><div class="empty-icon">🗓️</div><div class="empty-text">Nenhuma recorrente neste período</div><div class="empty-description">Altere o período ou crie uma recorrente válida para este mês</div></div>';
    }
  } catch (e) {
    console.error('Erro ao renderizar recorrentes:', e);
  }
}

// Helper: obter período selecionado (reuso do padrão das outras abas)
function getSelectedPeriod() {
  try {
    if (window?.appState?.selectedYear && window?.appState?.selectedMonth) {
      return { year: window.appState.selectedYear, month: window.appState.selectedMonth };
    }
  } catch {}
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

// Bind eventos para re-render (somente quando a aba recorrentes estiver ativa)
try {
  const rerender = async () => {
    const hh = (window.location.hash || '').split('?')[0];
    if (hh !== '#/recorrentes') return;
    try { await loadRecorrentes(); } catch {}
    return renderRecorrentes();
  };
  eventBus.on('period:changed', () => queueMicrotask(() => rerender()));
  eventBus.on('budget:changed', () => queueMicrotask(() => rerender()));
} catch {}

// Expor ação global para efetivar recorrentes pendentes do mês atual
if (typeof window !== 'undefined') {
  window.efetivarRecorrentesMesAtual = async function() {
    if (window.__efetivandoRecorrentes) return; window.__efetivandoRecorrentes = true;
    try {
    try {
      const userId = window.appState?.currentUser?.uid;
      const budgetId = window.appState?.currentBudget?.id;
      if (!userId || !budgetId) {
        window.Snackbar ? window.Snackbar({ message: 'Usuário ou orçamento não encontrado', type: 'error' }) : showMessageModal({ title: 'Recorrentes', variant: 'error', message: 'Usuário ou orçamento não encontrado' });
        return;
      }
      const agora = new Date();
      const y = window.appState?.selectedYear || agora.getFullYear();
      const m = window.appState?.selectedMonth || (agora.getMonth() + 1);
      // Aplicar com forçar aplicação
      const res = await aplicarRecorrentesDoMes(userId, budgetId, true, y, m);
      // Recarregar dados relevantes
      if (typeof window.loadTransactions === 'function') {
        await window.loadTransactions();
      }
      await loadRecorrentes();
      // Notificar e re-renderizar
      if (window.Snackbar) {
        if (res?.aplicadas > 0) {
          window.Snackbar({ message: `Efetivadas ${res.aplicadas} recorrentes. ${res.pendentes} pendentes.`, type: 'success' });
        } else {
          window.Snackbar({ message: 'Nenhuma recorrente para efetivar neste mês.', type: 'info' });
        }
      }
      try {
        const budgetId2 = window.appState?.currentBudget?.id;
        eventBus.emit('transactions:updated', { budgetId: budgetId2, transactions: window.appState?.transactions || [] });
      } catch {}
      try {
        const budgetId3 = window.appState?.currentBudget?.id;
        eventBus.emit('categories:updated', { budgetId: budgetId3, categories: window.appState?.categories || [] });
      } catch {}
      try { eventBus.emit('recorrentes:updated'); } catch {}
      // Atualizar UI principal
      try { if (window.renderDashboard) window.renderDashboard(); } catch {}
      await renderRecorrentes();
    } catch (err) {
      console.error('Erro ao efetivar recorrentes:', err);
      window.Snackbar ? window.Snackbar({ message: 'Erro ao efetivar recorrentes', type: 'error' }) : showMessageModal({ title: 'Recorrentes', variant: 'error', message: 'Erro ao efetivar recorrentes' });
    } } finally { window.__efetivandoRecorrentes = false; }
  };

  // Editar recorrente: abre o modal com os dados preenchidos
  window.editRecorrente = function(id) {
    try {
      const rec = (window.appState?.recorrentes || []).find(r => r.id === id);
      if (!rec) {
        window.Snackbar ? window.Snackbar({ message: 'Recorrente não encontrada', type: 'error' }) : showMessageModal({ title: 'Recorrentes', variant: 'error', message: 'Recorrente não encontrada' });
        return;
      }
      if (typeof window.showAddRecorrenteModal === 'function') {
        window.showAddRecorrenteModal(rec);
      }
    } catch (err) {
      console.error('Erro ao editar recorrente:', err);
    }
  };

  // Desativar/ativar: desativar para os próximos meses sem apagar o
  // histórico já lançado; ativar volta a repetir todo mês.
  window.toggleRecorrenteAtiva = async function(id) {
    const userId = window.appState?.currentUser?.uid;
    const rec = (window.appState?.recorrentes || []).find(r => r.id === id);
    if (!userId || !rec) return;
    const ativo = rec.ativa !== false;
    if (ativo) {
      const ok = await showConfirmationModal({
        title: `Desativar "${rec.descricao || rec.nome || 'recorrente'}"?`,
        message: 'Ela para de repetir nos próximos meses. Os lançamentos já feitos continuam no histórico.',
        confirmText: 'Desativar recorrente',
      });
      if (!ok) return;
    }
    try {
      await svcUpdateRecorrente(userId, id, { ativa: !ativo });
      await loadRecorrentes();
      window.Snackbar ? window.Snackbar({ message: ativo ? 'Recorrente desativada. Histórico mantido.' : 'Recorrente ativada: repete todo mês.', type: 'success' }) : null;
      await renderRecorrentes();
      try { eventBus.emit('recorrentes:updated'); } catch {}
    } catch (err) {
      console.error('Erro ao alternar recorrente:', err);
      window.Snackbar ? window.Snackbar({ message: 'Erro ao alterar recorrente', type: 'error' }) : null;
    }
  };

  // Apagar recorrente: confirma, remove no repositório e re-renderiza
  window.deleteRecorrente = async function(id) {
    const userId = window.appState?.currentUser?.uid;
    if (!userId) {
      window.Snackbar ? window.Snackbar({ message: 'Usuário não autenticado', type: 'error' }) : showMessageModal({ title: 'Recorrentes', variant: 'error', message: 'Usuário não autenticado' });
      return;
    }
    const recNome = (window.appState?.recorrentes || []).find(r => r.id === id)?.nome;
    const ok = await showConfirmationModal({
      title: recNome ? `Excluir "${recNome}"?` : 'Excluir esta recorrente?',
      message: 'A recorrente será apagada e não vai mais gerar lançamentos. Esta ação não pode ser desfeita.',
      confirmText: 'Excluir recorrente',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await svcDeleteRecorrente(userId, id);
      await loadRecorrentes();
      try { if (typeof window.loadTransactions === 'function') await window.loadTransactions(); } catch {}
      window.Snackbar ? window.Snackbar({ message: 'Recorrente apagada', type: 'success' }) : null;
      await renderRecorrentes();
      try { eventBus.emit('recorrentes:updated'); } catch {}
    } catch (err) {
      console.error('Erro ao excluir recorrente:', err);
      window.Snackbar ? window.Snackbar({ message: 'Erro ao excluir recorrente', type: 'error' }) : showMessageModal({ title: 'Recorrentes', variant: 'error', message: 'Erro ao excluir recorrente' });
    }
  };
}
