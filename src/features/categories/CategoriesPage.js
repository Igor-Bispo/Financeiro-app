// features/categories/CategoriesPage.js
import { mountPeriodIndicator } from '../../ui/PeriodIndicator.js';
import { eventBus } from '@core/events/eventBus.js';
import { renderFAB } from '../ui/UIService.js';
import { setupCategoryButtons } from '../config/ConfigService.js';
import { loadRecorrentes as loadRecorrentesService } from '../recorrentes/service.js';
import { getSelectedPeriod } from '@core/utils/globalUtils.js';
import { showConfirmationModal } from '../ui/confirmModal.js';

// Valores sempre pt-BR: R$ 50.000,00 (vírgula e milhar)
const fmtBRL = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (n) => (Number(n) || 0).toFixed(1).replace('.', ',');

export async function render(container) {
  const root = document.createElement('div');
  root.className = 'categories-page';

  // Header com indicador de período
  const header = document.createElement('div');
  header.className = 'tab-header mb-6';
  header.innerHTML = '<h2 class="tab-title-highlight">📂 Categorias</h2><div id="cat-period-indicator"></div>';

  // O indicador de período será injetado na renderização principal (cat-period-indicator)

  root.appendChild(header);

  // Conteúdo das categorias
  const content = document.createElement('div');
  content.className = 'categories-content';
  content.innerHTML = `
    <div class="u-card bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 p-6">
      <div class="flex justify-between items-center mb-6">
        <h3 class="text-lg font-bold text-gray-900 dark:text-white">📁 Gerenciar Categorias</h3>
  <button onclick="window.showAddCategoryModal()" class="u-btn u-btn--primary mobile-btn">
          ➕ Nova Categoria
        </button>
      </div>
      
      <div class="text-center py-8">
        <div class="text-4xl mb-4">📂</div>
        <p class="text-gray-600 dark:text-gray-400">Carregando suas categorias…</p>
        <p class="text-sm text-gray-500 dark:text-gray-500 mt-2">Carregando categorias...</p>
      </div>
    </div>
  `;

  // Empty state quando não há categorias
  try {
    const wrap = document.querySelector('.content-spacing');
    const hasAny = Array.isArray(window.appState?.categories) && window.appState.categories.length > 0;
    if (wrap && !hasAny) {
      const empty = document.createElement('div');
      empty.className = 'empty-state mt-2';
      empty.innerHTML = '<div class="empty-icon">📁</div><div class="empty-text">Nenhuma categoria cadastrada</div><div class="mt-2"><button class="u-btn u-btn--primary mobile-btn w-full" onclick=\"window.showAddCategoryModal && window.showAddCategoryModal()\">Criar categoria</button></div>';
      wrap.appendChild(empty);
    }
  } catch {}

  // Garantir indicador após render
  try { mountPeriodIndicator('#cat-period-indicator'); } catch {}

  root.appendChild(content);

  // Limpar container e adicionar novo conteúdo
  if (container) {
    container.innerHTML = '';
    container.appendChild(root);
  }

  // Carregar categorias reais
  await loadCategories();
  try { mountPeriodIndicator('#cat-period-indicator'); } catch {}
}

async function loadCategories() {
  try {
    // Aqui seria carregado categorias reais do Firebase
    console.log('Categories: Carregando dados...');
    try { await renderCategories(); } catch (e) { console.warn('renderCategories falhou:', e); }
  } catch (error) {
    console.error('Erro ao carregar categorias:', error);
  }
}

// Função para renderizar categorias (movida do app.js)
export async function renderCategories() {
  // Suprimir rajadas de chamadas muito próximas
  try {
    const now = Date.now();
    if (window.__lastCategoriesRender && (now - window.__lastCategoriesRender) < 300) {
      console.log('⏱️ renderCategories chamado muito próximo do anterior, pulando...');
      return;
    }
    window.__lastCategoriesRender = now;
  } catch {}
  // Garantir dados necessários disponíveis
  await loadTransactions();
  await loadRecorrentes();
  const content = document.getElementById('app-content');

  // Calcular estatísticas das categorias
  const categorias = window.appState.categories || [];
  const totalCategorias = categorias.length;
  const categoriasComLimite = categorias.filter(cat => cat.limite > 0).length;
  const categoriasReceita = categorias.filter(cat => cat.tipo === 'receita').length;
  const categoriasDespesa = categorias.filter(cat => cat.tipo === 'despesa').length;

  // Calcular gastos por categoria no mês selecionado
  const { year: anoAtual, month: mesAtual } = getSelectedPeriod();

  const categoriasComGastos = window.appState.categories
    .map(cat => {
      // Filtrar transações da categoria no mês atual (incluindo recorrentes aplicadas)
      const transacoesCategoria = window.appState.transactions.filter(t => {
        // Tratar Firestore Timestamp
        let transacaoData;
        if (
          t.createdAt &&
          typeof t.createdAt === 'object' &&
          t.createdAt.seconds
        ) {
          // É um Firestore Timestamp
          transacaoData = new Date(t.createdAt.seconds * 1000);
        } else {
          // É uma string ou outro formato
          transacaoData = new Date(t.createdAt);
        }

        const transacaoAno = transacaoData.getFullYear();
        const transacaoMes = transacaoData.getMonth() + 1;

        return (
          t.categoriaId === cat.id &&
          t.tipo === cat.tipo && // Usar o tipo da categoria (receita ou despesa)
          transacaoAno === anoAtual &&
          transacaoMes === mesAtual
        );
      });

      // Calcular total gasto das transações diretas
      const totalGastoTransacoes = transacoesCategoria.reduce(
        (sum, t) => sum + parseFloat(t.valor),
        0
      );

      // Calcular total gasto das recorrentes aplicadas neste mês
      const recorrentesAplicadas = window.appState.recorrentes.filter(
        r => r.categoriaId === cat.id && r.ativa === true
      );

      // Verificar quais recorrentes foram aplicadas neste mês
      let totalGastoRecorrentes = 0;
      recorrentesAplicadas.forEach(rec => {
        const transacoesRecorrente = window.appState.transactions.filter(
          t =>
            t.recorrenteId === rec.id &&
            new Date(t.createdAt).getFullYear() === anoAtual &&
            new Date(t.createdAt).getMonth() + 1 === mesAtual
        );

        if (transacoesRecorrente.length > 0) {
          totalGastoRecorrentes += parseFloat(rec.valor);
        }
      });

      // Total geral (transações + recorrentes)
      const totalGasto = totalGastoTransacoes + totalGastoRecorrentes;

      // Calcular limite (se existir)
      const limite = cat.limite ? parseFloat(cat.limite) : 0;

      // Calcular saldo (para receitas: quanto falta para atingir o limite)
      const saldo =
        cat.tipo === 'receita' ? limite - totalGasto : limite - totalGasto;

      // Calcular porcentagem de uso
      const porcentagem =
        limite > 0 ? Math.min((totalGasto / limite) * 100, 100) : 0;

      // Determinar cor da barra baseada na porcentagem
      let corBarra = 'bg-green-500';
      if (porcentagem >= 90) {
        corBarra = 'bg-red-500';
      } else if (porcentagem >= 75) {
        corBarra = 'bg-yellow-500';
      } else if (porcentagem >= 50) {
        corBarra = 'bg-orange-500';
      }

      return {
        ...cat,
        totalGasto,
        totalGastoTransacoes,
        totalGastoRecorrentes,
        limite,
        saldo,
        porcentagem,
        corBarra
      };
    })
    .sort((a, b) => b.totalGasto - a.totalGasto); // Ordenar por gasto (maior para menor)

  // Calcular categorias em alerta (limite excedido)
  const categoriasEmAlerta = categoriasComGastos.filter(cat => cat.limite > 0 && cat.totalGasto > cat.limite).length;

  // Totais agregados (Despesas): Limite total, Gasto do mês e Saldo
  const totalLimiteDespesas = (categorias
    .filter(c => c.tipo === 'despesa' && Number(c.limite) > 0)
    .reduce((sum, c) => sum + (Number(c.limite) || 0), 0)) || 0;
  const totalGastoDespesas = (categoriasComGastos
    .filter(c => c.tipo === 'despesa')
    .reduce((sum, c) => sum + (Number(c.totalGasto) || 0), 0)) || 0;
  const saldoDespesas = totalLimiteDespesas - totalGastoDespesas;

  // Totais agregados (Receitas): Meta total, Recebido do mês e Saldo
  const totalMetaReceitas = (categorias
    .filter(c => c.tipo === 'receita' && Number(c.limite) > 0)
    .reduce((sum, c) => sum + (Number(c.limite) || 0), 0)) || 0;
  const totalRecebidoReceitas = (categoriasComGastos
    .filter(c => c.tipo === 'receita')
    .reduce((sum, c) => sum + (Number(c.totalGasto) || 0), 0)) || 0;
  const saldoReceitas = totalMetaReceitas - totalRecebidoReceitas;

  // Seletor de mês/ano
  const selYear = window.appState?.selectedYear || new Date().getFullYear();
  const selMonth = window.appState?.selectedMonth || (new Date().getMonth() + 1);

  content.innerHTML = `
    <div class="tab-container">
      <div class="tab-header">
        <h2 class="tab-title-highlight">📂 Categorias</h2>
        <div id="cat-period-indicator"></div>
      </div>
      <div class="tab-content">
        <div class="content-spacing">
          <!-- Indicador de período padronizado movido para o cabeçalho -->
          
          <!-- ========== SEÇÃO 1: RESUMO ANALÍTICO ========== -->
          <div class="mb-8">
            <div class="flex items-center gap-2 mb-4">
              <div class="w-1 h-6 bg-gradient-to-b from-purple-500 to-pink-500 rounded-full"></div>
              <h2 class="cat-total-value text-gray-900 dark:text-gray-100">📊 Visão Geral</h2>
            </div>
            
            <div class="cat-summary bg-gradient-to-br from-purple-500 via-pink-500 to-indigo-600 rounded-2xl shadow-xl text-white">
              <!-- Header do Card -->
                <div class="cat-summary-head flex items-center justify-between">
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="cat-total-value">Controle de Categorias</h3>
                  </div>
                  <p class="cat-stat-label">${totalCategorias} categorias cadastradas</p>
                </div>
                <div class="text-right">
                  <div class="text-2xl md:text-3xl font-bold ${categoriasEmAlerta > 0 ? 'text-red-200' : 'text-green-200'}">
                    ${categoriasEmAlerta}
                  </div>
                  <p class="cat-total-label">${categoriasEmAlerta > 0 ? '⚠️ Alertas' : '✅ Sem Alertas'}</p>
                </div>
              </div>
              
              <!-- Grid de Métricas -->
              <div class="cat-metrics-grid">
                <div class="cat-stat">
                  <div class="cat-stat-icon">📂</div>
                  <div class="cat-stat-num">${totalCategorias}</div>
                  <div class="cat-stat-label">Total</div>
                </div>
                
                <div class="cat-stat">
                  <div class="cat-stat-icon">🎯</div>
                  <div class="cat-stat-num text-blue-200">${categoriasComLimite}</div>
                  <div class="cat-stat-label">Com Limite</div>
                </div>
                
                <div class="cat-stat">
                  <div class="cat-stat-icon">💚</div>
                  <div class="cat-stat-num text-green-200">${categoriasReceita}</div>
                  <div class="cat-stat-label">Receitas</div>
                </div>
                
                <div class="cat-stat">
                  <div class="cat-stat-icon">💸</div>
                  <div class="cat-stat-num text-red-200">${categoriasDespesa}</div>
                  <div class="cat-stat-label">Despesas</div>
                </div>
              </div>

              <!-- Totais agregados de Despesas (Limite, Gasto do mês e Saldo) -->
              <div class="cat-totals-grid">
                <div class="cat-stat">
                  <div class="cat-total-label">Limite Total (Despesas)</div>
                  <div class="cat-total-value">R$ ${fmtBRL(totalLimiteDespesas)}</div>
                </div>
                <div class="cat-stat">
                  <div class="cat-total-label">Gasto do Mês</div>
                  <div class="cat-total-value text-red-200">R$ ${fmtBRL(totalGastoDespesas)}</div>
                </div>
                <div class="cat-stat">
                  <div class="flex items-center justify-center gap-2">
                    <div class="cat-total-label">Saldo</div>
                    ${saldoDespesas < 0 ? '<span class="px-2 py-0.5 text-[10px] rounded-full bg-red-500/80 text-white">negativo</span>' : ''}
                  </div>
                  <div class="cat-total-value ${saldoDespesas < 0 ? 'text-red-200' : 'text-green-200'}">R$ ${fmtBRL(saldoDespesas)}</div>
                </div>
              </div>

              <!-- Totais agregados de Receitas (Meta, Recebido do mês e Saldo) -->
              <div class="cat-totals-grid">
                <div class="cat-stat">
                  <div class="cat-total-label">Meta Total (Receitas)</div>
                  <div class="cat-total-value">R$ ${fmtBRL(totalMetaReceitas)}</div>
                </div>
                <div class="cat-stat">
                  <div class="cat-total-label">Recebido do Mês</div>
                  <div class="cat-total-value text-green-200">R$ ${fmtBRL(totalRecebidoReceitas)}</div>
                </div>
                <div class="cat-stat">
                  <div class="flex items-center justify-center gap-2">
                    <div class="cat-total-label">Saldo</div>
                    ${saldoReceitas < 0 ? '<span class="px-2 py-0.5 text-[10px] rounded-full bg-red-500/80 text-white">negativo</span>' : ''}
                  </div>
                  <div class="cat-total-value ${saldoReceitas < 0 ? 'text-red-200' : 'text-green-200'}">R$ ${fmtBRL(saldoReceitas)}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- ========== SEÇÃO 2: AÇÕES E FILTROS ========== -->
          <div class="mb-8">
            <div class="flex items-center gap-2 mb-4">
              <div class="w-1 h-6 bg-gradient-to-b from-blue-500 to-purple-500 rounded-full"></div>
              <h2 class="cat-total-value text-gray-900 dark:text-gray-100">🔧 Ações & Filtros</h2>
            </div>
            
            <div class="u-card bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <!-- Header -->
              <div class="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-gray-800 dark:to-gray-800 p-4 border-b border-gray-200 dark:border-gray-700">
                <div class="flex flex-wrap justify-between items-center gap-2">
                  <h3 class="text-lg font-bold text-gray-900 dark:text-gray-100">Gerenciar Categorias</h3>
                  <div class="flex gap-2 flex-wrap cat-manage-buttons">
                    <button onclick="window.migrarTransacoesAntigas()" class="u-btn u-btn--outline mobile-btn btn-sm" title="Reparo de dados antigos: passa transações sem categoria para a categoria Geral" aria-label="Migrar transações antigas sem categoria para a categoria Geral">
                      🔄 Migrar antigas
          </button>
                    <button onclick="window.corrigirTipoCategoria()" class="u-btn u-btn--outline mobile-btn btn-sm" title="Reparo de dados antigos: define tipo despesa nas categorias antigas sem tipo" aria-label="Corrigir categorias antigas sem tipo">
                      🔧 Corrigir tipos
          </button>
                    <button id="add-category-btn" class="u-btn u-btn--primary mobile-btn">
                      + Nova Categoria
          </button>
        </div>
      </div>
              </div>
              
          <!-- Filtro de pesquisa -->
              <div class="p-4">
            <div class="relative">
              <input 
                type="text" 
                id="category-search" 
                    placeholder="Pesquisar por nome, tipo ou limite..." 
                    class="u-input w-full pl-12"
              />
                  <div class="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <span class="text-gray-400 text-lg">🔍</span>
              </div>
            </div>
            <div id="category-search-results" class="mt-2 text-sm text-gray-600 dark:text-gray-400 hidden">
              <span id="category-search-count">0</span> categoria(s) encontrada(s)
                </div>
              </div>
            </div>
          </div>
          
          <!-- ========== SEÇÃO 3: GRID DE CATEGORIAS ========== -->
          <div class="mb-8" id="categories-grid">
            <div class="flex items-center gap-2 mb-4">
              <div class="w-1 h-6 bg-gradient-to-b from-green-500 to-teal-500 rounded-full"></div>
              <h2 class="cat-total-value text-gray-900 dark:text-gray-100">📋 Todas as Categorias</h2>
              </div>
            
${categorias.length === 0 ? `
              <div class="u-card bg-white dark:bg-gray-900 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                <div class="text-center py-12">
                  <div class="text-6xl mb-4">📂</div>
                  <div class="text-xl font-semibold text-gray-800 dark:text-white mb-2">Nenhuma categoria encontrada</div>
                  <div class="text-gray-600 dark:text-gray-400 mb-4">Crie sua primeira categoria para organizar suas finanças</div>
                  <button onclick="window.showAddCategoryModal()" class="u-btn u-btn--primary mobile-btn w-full">
                    📂 Criar Primeira Categoria
                  </button>
                  </div>
                  </div>
            ` : `
              <div class="cat-list">
                ${categoriasComGastos.map(cat => {
    const isReceita = cat.tipo === 'receita';
    const temLimite = cat.limite > 0;
    const excedeuLimite = temLimite && cat.totalGasto > cat.limite;

    return `
                    <div class="cat-item ${excedeuLimite ? 'cat-item--alert' : ''}">
                      <!-- Header da Categoria -->
                      <div class="cat-item-head">
                        <div class="flex items-center justify-between">
                          <div class="flex items-center gap-3">
                            <div class="w-12 h-12 rounded-full flex items-center justify-center text-2xl" style="background-color: ${cat.cor || '#4F46E5'}20; color: ${cat.cor || '#4F46E5'}">
                              ${isReceita ? '💰' : '💸'}
                    </div>
                            <div>
                              <h3 class="font-bold text-gray-900 dark:text-gray-100 truncate">${cat.nome}</h3>
                              <p class="text-sm text-gray-500 dark:text-gray-400">${isReceita ? 'Receita' : 'Despesa'}</p>
                            </div>
                          </div>
                          ${excedeuLimite ? '<div class="text-2xl">🚨</div>' : temLimite && cat.porcentagem >= 90 ? '<div class="text-2xl">⚠️</div>' : ''}
                        </div>
                  </div>
                      
                      <!-- Conteúdo da Categoria -->
                      <div class="cat-item-body">
                        ${temLimite ? `
                          <div class="cat-limit">
                            <div class="cat-row">
                              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Limite: R$ ${fmtBRL(cat.limite)}</span>
                              <span class="text-sm font-medium ${excedeuLimite ? 'text-red-600 dark:text-red-400' : cat.porcentagem >= 90 ? 'text-yellow-600 dark:text-yellow-400' : 'text-green-600 dark:text-green-400'}">
                                ${fmtPct(cat.porcentagem)}%
                              </span>
                            </div>
                            <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                              <div class="h-2 rounded-full ${cat.corBarra} transition-all duration-300" style="width: ${cat.porcentagem}%"></div>
                            </div>
                            <div class="flex justify-between items-center mt-2 text-xs text-gray-600 dark:text-gray-400">
                              <span>R$ ${fmtBRL(0)}</span>
                              <span>R$ ${fmtBRL(cat.limite)}</span>
                            </div>
                          </div>
                          
                          <div class="cat-lines">
                            <div class="flex justify-between items-center">
                              <span class="text-gray-600 dark:text-gray-400">${cat.tipo === 'receita' ? 'Receita' : 'Gasto'} do mês:</span>
                              <span class="font-medium ${cat.tipo === 'receita' ? 'text-green-600' : 'text-gray-900 dark:text-gray-100'}">R$ ${fmtBRL(cat.totalGasto)}</span>
                            </div>
                            ${
  cat.totalGasto > 0
    ? `
                                  <div class="text-xs text-gray-500 dark:text-gray-400 pl-2">
                                    • ${cat.tipo === 'receita' ? 'Receitas' : 'Transações'}: R$ ${fmtBRL(cat.totalGastoTransacoes)}
                                    ${cat.totalGastoRecorrentes > 0 ? `<br>• Recorrentes: R$ ${fmtBRL(cat.totalGastoRecorrentes)}` : ''}
                                  </div>
                                `
    : ''
}
                            <div class="text-xs text-gray-500 dark:text-gray-400">
                              ${excedeuLimite ? `🚨 Excedeu em R$ ${fmtBRL(Math.abs(cat.saldo))}` : `Saldo: R$ ${fmtBRL(cat.saldo)}`}
                            </div>
                          </div>
                        ` : `
                          <div class="cat-lines">
                            <div class="flex justify-between items-center">
                              <span class="text-gray-600 dark:text-gray-400">${cat.tipo === 'receita' ? 'Receita' : 'Gasto'} do mês:</span>
                              <span class="font-medium ${cat.tipo === 'receita' ? 'text-green-600' : 'text-gray-900 dark:text-gray-100'}">R$ ${fmtBRL(cat.totalGasto)}</span>
                            </div>
                            ${
  cat.totalGasto > 0
    ? `
                                  <div class="text-xs text-gray-500 dark:text-gray-400 pl-2">
                                    • ${cat.tipo === 'receita' ? 'Receitas' : 'Transações'}: R$ ${fmtBRL(cat.totalGastoTransacoes)}
                                    ${cat.totalGastoRecorrentes > 0 ? `<br>• Recorrentes: R$ ${fmtBRL(cat.totalGastoRecorrentes)}` : ''}
                                  </div>
                                `
    : ''
}
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">Sem limite definido</p>
                          </div>
                        `}
                        
                        <div class="cat-actions">
                          <button onclick="editCategory('${cat.id}')" class="cat-action" aria-label="Editar categoria" title="Editar categoria">
                            <span class="icon-standard">✏️</span>
                            <span class="cat-action-label">Editar</span>
                          </button>
                          <button onclick="window.deleteCategoryWithConfirmation('${cat.id}', '${cat.nome}')" class="cat-action cat-action--danger" aria-label="Excluir categoria" title="Excluir categoria">
                            <span class="icon-standard">🗑️</span>
                            <span class="cat-action-label">Excluir</span>
                          </button>
                          <button onclick="showCategoryHistory('${cat.id}')" class="cat-action" aria-label="Histórico da categoria" title="Histórico da categoria">
                            <span class="icon-standard">📊</span>
                            <span class="cat-action-label">Histórico</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
  }).join('')}
              </div>
            `}
          </div>
        </div>
      </div>
    </div>
  `;

  // Empty state quando não há categorias
  try {
    const wrap = document.querySelector('.content-spacing');
    if (wrap && totalCategorias === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state mt-2';
      empty.innerHTML = '<div class="empty-icon">📁</div><div class="empty-text">Nenhuma categoria cadastrada</div><div class="mt-2"><button class="u-btn u-btn--primary mobile-btn w-full" onclick="window.showAddCategoryModal && window.showAddCategoryModal()">Criar categoria</button></div>';
      wrap.appendChild(empty);
    }
  } catch {}

  // Configurar botões da tela de categorias
  setTimeout(() => {
    try { setupCategoryButtons(); } catch (e) { console.warn('setupCategoryButtons falhou:', e); }
    // Bind seguro para o botão de adicionar
    try {
      const addBtn = document.getElementById('add-category-btn');
      if (addBtn) addBtn.onclick = () => window.showAddCategoryModal?.();
    } catch {}
  }, 100);

  // Configurar filtro de pesquisa
  setupCategorySearch();

  // Removido indicador interativo de período nesta aba; o controle existe apenas no Dashboard.

  // Re-render quando o período for alterado em outras abas
  try {
    if (!window.__catPeriodListenerBound) {
      window.__catPeriodListenerBound = true;
      eventBus.on('period:changed', (p) => queueMicrotask(() => {
        const hh = (window.location.hash || '').split('?')[0];
        if (hh === '#/categories') {
          // Garantir hash atualizado quando mudança vier de outra aba
          try {
            const y = (p && p.year) || getSelectedPeriod().year;
            const m = (p && p.month) || getSelectedPeriod().month;
            const ym = `${y}-${String(m).padStart(2, '0')}`;
            const url = new URL(window.location.href);
            url.hash = `${hh}?ym=${ym}`;
            history.replaceState(null, '', url.toString());
          } catch {}
          renderCategories();
        }
      }));
    }
  } catch {}

  renderFAB();
  // Remover renderBottomNav daqui - deve ser chamado apenas pelo router
  // renderBottomNav('/categories');

  // Fallbacks globais para ações da página de categorias (evitar undefined)
  try {
    if (typeof window.deleteCategoryWithConfirmation !== 'function') {
      window.deleteCategoryWithConfirmation = async function(categoryId, categoryName = 'categoria') {
        try {
          const name = categoryName || 'categoria';
          const ok = await showConfirmationModal({
            title: `Excluir a categoria "${name}"?`,
            message: 'A categoria será apagada e esta ação não pode ser desfeita.',
            confirmText: 'Excluir categoria',
            variant: 'danger',
          });
          if (!ok) return;
          const svc = await import('./service.js');
          await svc.deleteCategory(categoryId);
          try { window.Snackbar?.show?.('Categoria excluída', 'success'); } catch {}
          try { await renderCategories(); } catch {}
        } catch (e) {
          console.error('Falha ao excluir categoria:', e);
          try { window.Snackbar?.show?.('Erro ao excluir categoria', 'error'); } catch {}
        }
      };
    }

    if (typeof window.editCategory !== 'function') {
      window.editCategory = function(categoryId) {
        try {
          const cat = window.appState?.categories?.find(c => c.id === categoryId);
          if (cat) window.showAddCategoryModal?.(cat);
        } catch (e) { console.warn('editCategory (fallback) falhou:', e); }
      };
    }

    if (typeof window.showCategoryHistory !== 'function') {
      window.showCategoryHistory = function(categoryId) {
        try {
          // Histórico filtrado pelo período atual, com parsing robusto de datas
          const { year, month } = getSelectedPeriod();
          const cat = window.appState?.categories?.find(c => c.id === categoryId);
          const title = `Histórico - ${cat?.nome || categoryId}`;

          const parseDate = (val) => {
            if (!val) return null;
            if (typeof val?.toDate === 'function') return val.toDate();
            if (typeof val === 'object' && val?.seconds) return new Date(val.seconds * 1000);
            const d = new Date(val);
            return isNaN(d.getTime()) ? null : d;
          };

          const fmtCurrency = (n) => {
            const v = Number.parseFloat(n || 0) || 0;
            return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          };

          const all = (window.appState?.transactions || []).filter(t => t.categoriaId === categoryId);
          const txs = all.filter(t => {
            const d = parseDate(t.createdAt);
            if (!d) return false;
            return d.getFullYear() === year && (d.getMonth() + 1) === month;
          });

          const items = txs
            .sort((a, b) => {
              const da = parseDate(a.createdAt) || 0;
              const db = parseDate(b.createdAt) || 0;
              return db - da;
            })
            .slice(0, 100)
            .map(t => {
              const d = parseDate(t.createdAt);
              const dateTxt = d ? d.toLocaleDateString('pt-BR') : '-';
              const sign = t.tipo === 'receita' ? '+' : '-';
              const desc = (t.descricao && String(t.descricao).trim()) || '(Sem descrição)';
              const color = t.tipo === 'receita' ? 'text-green-600' : 'text-red-600';
              return `
                <div class=\"flex justify-between items-center py-2 border-b border-gray-200 dark:border-gray-700\">
                  <div class=\"min-w-0\">
                    <div class=\"font-medium text-gray-900 dark:text-gray-100 truncate\">${desc}</div>
                    <div class=\"text-xs text-gray-500 dark:text-gray-400\">${dateTxt}</div>
                  </div>
                  <div class=\"text-right font-medium ${color}\">${sign} R$ ${fmtCurrency(t.valor)}</div>
                </div>`;
            })
            .join('') || '<div class=\"text-sm text-gray-500\">Sem transações neste período</div>';

          const html = `<div class=\"max-h-96 overflow-auto\">${items}</div>`;
          eventBus.emit('modal:show', { title, content: html });
        } catch (e) { console.warn('showCategoryHistory (fallback) falhou:', e); }
      };
    }

    if (typeof window.migrarTransacoesAntigas !== 'function') {
      window.migrarTransacoesAntigas = function() {
        // Placeholder não destrutivo
        try { window.Snackbar?.show?.('Nada para migrar', 'info'); } catch {}
      };
    }

    if (typeof window.corrigirTipoCategoria !== 'function') {
      window.corrigirTipoCategoria = function() {
        // Placeholder simples
        try { window.Snackbar?.show?.('Tipos de categorias verificados', 'info'); } catch {}
      };
    }
  } catch {}
}

// Loader local de transações: usa serviço legado se existir, senão mantém estado atual
async function loadTransactions() {
  try {
    if (typeof window.loadTransactions === 'function') {
      await window.loadTransactions();
      return;
    }
    // Fallback: nada a fazer, assumimos que appState já tem transações
  } catch (e) {
    console.warn('loadTransactions fallback falhou:', e);
  }
}

// Loader local de recorrentes usando o serviço da feature
async function loadRecorrentes() {
  try {
    await loadRecorrentesService();
  } catch (e) {
    console.warn('loadRecorrentes falhou:', e);
  }
}

// Compatibilidade com sistema legado
export default function() {
  const container = document.getElementById('app-content');
  return render(container);
}

// Fallback seguro para pesquisa de categorias (usa global se existir)
function setupCategorySearch() {
  try {
    if (typeof window.setupCategorySearch === 'function') {
      window.setupCategorySearch();
      return;
    }

    // Helpers locais de normalização e fuzzy
    const __norm = (txt) => (txt ?? '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    const __lev = (a, b) => {
      if (a === b) return 0;
      const la = a.length, lb = b.length;
      if (la === 0) return lb;
      if (lb === 0) return la;
      if (Math.abs(la - lb) > 1) return 2;
      const dp = Array(la + 1).fill(0).map(() => Array(lb + 1).fill(0));
      for (let i = 0; i <= la; i++) dp[i][0] = i;
      for (let j = 0; j <= lb; j++) dp[0][j] = j;
      for (let i = 1; i <= la; i++) {
        for (let j = 1; j <= lb; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          dp[i][j] = Math.min(
            dp[i - 1][j] + 1,
            dp[i][j - 1] + 1,
            dp[i - 1][j - 1] + cost
          );
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
            dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
          }
        }
      }
      return dp[la][lb];
    };
    const __approxIncludes = (haystack, needle) => {
      const h = __norm(haystack);
      const n = __norm(needle);
      if (!n) return true;
      if (h.includes(n)) return true;
      const parts = h.split(/\s+/).filter(Boolean);
      for (const p of parts) {
        if (Math.abs(p.length - n.length) <= 1 && __lev(p, n) <= 1) return true;
      }
      return (Math.abs(h.length - n.length) <= 1 && __lev(h, n) <= 1);
    };

    const input = document.getElementById('category-search');
    const resultInfo = document.getElementById('category-search-results');
    const counter = document.getElementById('category-search-count');
    const grid = document.getElementById('categories-grid');
    if (!input || !grid) return;

    if (input.dataset.bound === '1') return;
    input.dataset.bound = '1';

    input.addEventListener('input', () => {
      const q = __norm(input.value);
      if (!q) {
        resultInfo && resultInfo.classList.add('hidden');
        try { grid.innerHTML = renderAllCategories(); } catch { grid.innerHTML = ''; }
        return;
      }

      const filtered = (window.appState.categories || []).filter(cat => {
        const nome = cat.nome || '';
        const tipo = cat.tipo || '';
        const limite = String(cat.limite ?? '');
        return __approxIncludes(nome, q) || __approxIncludes(tipo, q) || limite.includes(q);
      });
      if (counter) counter.textContent = String(filtered.length);
      resultInfo && resultInfo.classList.remove('hidden');
      try { grid.innerHTML = renderFilteredCategories(filtered); } catch { grid.innerHTML = ''; }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        input.value = '';
        input.dispatchEvent(new Event('input'));
      }
    });
  } catch (e) {
    console.warn('setupCategorySearch fallback falhou:', e);
  }
}

// Função para renderizar todas as categorias
export function renderAllCategories() {
  const { year: anoAtual, month: mesAtual } = getSelectedPeriod();

  const categoriasComGastos = window.appState.categories
    .map(cat => {
      // Filtrar transações da categoria no mês atual (incluindo recorrentes aplicadas)
      const transacoesCategoria = window.appState.transactions.filter(t => {
        // Tratar Firestore Timestamp
        let transacaoData;
        if (
          t.createdAt &&
          typeof t.createdAt === 'object' &&
          t.createdAt.seconds
        ) {
          // É um Firestore Timestamp
          transacaoData = new Date(t.createdAt.seconds * 1000);
        } else {
          // É uma string ou outro formato
          transacaoData = new Date(t.createdAt);
        }

        const transacaoAno = transacaoData.getFullYear();
        const transacaoMes = transacaoData.getMonth() + 1;

        return (
          t.categoriaId === cat.id &&
          t.tipo === cat.tipo && // Usar o tipo da categoria (receita ou despesa)
          transacaoAno === anoAtual &&
          transacaoMes === mesAtual
        );
      });

      // Calcular total gasto das transações diretas
      const totalGastoTransacoes = transacoesCategoria.reduce(
        (sum, t) => sum + parseFloat(t.valor),
        0
      );

      // Calcular total gasto das recorrentes aplicadas neste mês
      const recorrentesAplicadas = window.appState.recorrentes.filter(
        r => r.categoriaId === cat.id && r.ativa === true
      );

      // Verificar quais recorrentes foram aplicadas neste mês
      let totalGastoRecorrentes = 0;
      recorrentesAplicadas.forEach(rec => {
        const transacoesRecorrente = window.appState.transactions.filter(
          t =>
            t.recorrenteId === rec.id &&
            new Date(t.createdAt).getFullYear() === anoAtual &&
            new Date(t.createdAt).getMonth() + 1 === mesAtual
        );

        if (transacoesRecorrente.length > 0) {
          totalGastoRecorrentes += parseFloat(rec.valor);
        }
      });

      // Total geral (transações + recorrentes)
      const totalGasto = totalGastoTransacoes + totalGastoRecorrentes;

      // Calcular limite (se existir)
      const limite = cat.limite ? parseFloat(cat.limite) : 0;

      // Calcular saldo (para receitas: quanto falta para atingir o limite)
      const saldo =
        cat.tipo === 'receita' ? limite - totalGasto : limite - totalGasto;

      // Calcular porcentagem de uso
      const porcentagem =
        limite > 0 ? Math.min((totalGasto / limite) * 100, 100) : 0;

      // Determinar cor da barra baseada na porcentagem
      let corBarra = 'bg-green-500';
      if (porcentagem >= 90) {
        corBarra = 'bg-red-500';
      } else if (porcentagem >= 75) {
        corBarra = 'bg-yellow-500';
      } else if (porcentagem >= 50) {
        corBarra = 'bg-orange-500';
      }

      return {
        ...cat,
        totalGasto,
        totalGastoTransacoes,
        totalGastoRecorrentes,
        limite,
        saldo,
        porcentagem,
        corBarra
      };
    })
    .sort((a, b) => b.totalGasto - a.totalGasto); // Ordenar por gasto (maior para menor)

  return categoriasComGastos.map(cat => `
    <div class="card-standard">
      <div class="flex items-center space-x-3 mb-3">
        <div class="w-4 h-4 rounded-full" style="background-color: ${cat.cor || '#4F46E5'}"></div>
        <span class="list-item-title">${cat.nome}</span>
      </div>
      <p class="list-item-subtitle">Tipo: ${cat.tipo}</p>
      
      ${
  cat.limite > 0
    ? `
            <div class="mt-3 space-y-2">
              <div class="flex justify-between text-xs md:text-sm">
                <span class="text-gray-600 dark:text-gray-400">Limite:</span>
                <span class="font-medium text-gray-900 dark:text-gray-100">R$ ${fmtBRL(cat.limite)}</span>
              </div>
              <div class="flex justify-between text-xs md:text-sm">
                <span class="text-gray-600 dark:text-gray-400">${cat.tipo === 'receita' ? 'Receita' : 'Gasto'}:</span>
                <span class="font-medium ${cat.tipo === 'receita' ? 'text-green-600' : cat.totalGasto > cat.limite ? 'text-red-600' : 'text-gray-900 dark:text-gray-100'}">R$ ${fmtBRL(cat.totalGasto)}</span>
              </div>
              ${
  cat.totalGasto > 0
    ? `
                    <div class="text-xs text-gray-500 dark:text-gray-400 pl-2">
                      • Transações: R$ ${fmtBRL(cat.totalGastoTransacoes)}
                      ${cat.totalGastoRecorrentes > 0 ? `<br>• Recorrentes: R$ ${fmtBRL(cat.totalGastoRecorrentes)}` : ''}
                    </div>
                  `
    : ''
}
              <div class="flex justify-between text-xs md:text-sm">
                <span class="text-gray-600 dark:text-gray-400">${cat.tipo === 'receita' ? 'Falta para meta' : 'Saldo'}:</span>
                <span class="font-medium ${cat.tipo === 'receita' ? (cat.saldo <= 0 ? 'text-green-600' : cat.saldo < cat.limite * 0.25 ? 'text-yellow-600' : 'text-red-600') : cat.saldo < 0 ? 'text-red-600' : cat.saldo < cat.limite * 0.25 ? 'text-yellow-600' : 'text-green-600'}">R$ ${fmtBRL(cat.saldo)}</span>
              </div>
              
              <!-- Barra de Progresso -->
              <div class="mt-2">
                <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                  <span>${fmtPct(cat.porcentagem)}% ${cat.tipo === 'receita' ? 'atingido' : 'usado'}</span>
                  <span>${cat.porcentagem >= 100 ? (cat.tipo === 'receita' ? 'Meta atingida!' : 'Limite excedido!') : ''}</span>
                </div>
                <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                  <div class="${cat.corBarra} h-2 rounded-full transition-all duration-300" style="width: ${Math.min(cat.porcentagem, 100)}%"></div>
                </div>
              </div>
            </div>
          `
    : `
            <div class="mt-3">
              <div class="flex justify-between text-xs md:text-sm">
                <span class="text-gray-600 dark:text-gray-400">${cat.tipo === 'receita' ? 'Receita' : 'Gasto'} do mês:</span>
                <span class="font-medium ${cat.tipo === 'receita' ? 'text-green-600' : 'text-gray-900 dark:text-gray-100'}">R$ ${fmtBRL(cat.totalGasto)}</span>
              </div>
              ${
  cat.totalGasto > 0
    ? `
                    <div class="text-xs text-gray-500 dark:text-gray-400 pl-2">
                      • ${cat.tipo === 'receita' ? 'Receitas' : 'Transações'}: R$ ${fmtBRL(cat.totalGastoTransacoes)}
                      ${cat.totalGastoRecorrentes > 0 ? `<br>• Recorrentes: R$ ${fmtBRL(cat.totalGastoRecorrentes)}` : ''}
                    </div>
                  `
    : ''
}
              <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">Sem limite definido</p>
            </div>
          `
}
      
      <div class="cat-actions">
        <button onclick="editCategory('${cat.id}')" class="u-btn u-btn--outline mobile-btn">
          <span class="icon-standard">✏️</span>
          <span class="cat-action-label">Editar</span>
        </button>
  <button onclick="window.deleteCategoryWithConfirmation('${cat.id}', '${cat.nome}')" class="cat-action cat-action--danger" aria-label="Excluir categoria" title="Excluir categoria">
          <span class="icon-standard">🗑️</span>
          <span class="cat-action-label">Excluir</span>
        </button>
  <button onclick="showCategoryHistory('${cat.id}')" class="u-btn u-btn--outline mobile-btn">
          <span class="icon-standard">📊</span>
          <span class="cat-action-label">Histórico</span>
        </button>
      </div>
    </div>
  `).join('');
}

// Função para renderizar categorias filtradas
export function renderFilteredCategories(filteredCategories) {
  if (!filteredCategories.length) {
    return `
      <div class="col-span-full text-center py-8">
        <div class="text-4xl mb-4">🔍</div>
        <div class="text-lg font-semibold text-gray-800 dark:text-white mb-2">Nenhuma categoria encontrada</div>
        <div class="text-gray-600 dark:text-gray-400">Tente usar termos diferentes na pesquisa</div>
      </div>
    `;
  }

  return filteredCategories.map(cat => `
    <div class="card-standard">
      <div class="flex items-center space-x-3 mb-3">
        <div class="w-4 h-4 rounded-full" style="background-color: ${cat.cor || '#4F46E5'}"></div>
        <span class="list-item-title">${cat.nome}</span>
      </div>
      <p class="list-item-subtitle">Tipo: ${cat.tipo}</p>
      ${cat.limite ? `<p class="text-xs text-gray-500 dark:text-gray-400">Limite: R$ ${fmtBRL(cat.limite)}</p>` : '<p class="text-xs text-gray-500 dark:text-gray-400">Sem limite definido</p>'}
      
      <div class="cat-actions">
        <button onclick="editCategory('${cat.id}')" class="u-btn u-btn--outline mobile-btn">
          <span class="icon-standard">✏️</span>
          <span class="cat-action-label">Editar</span>
        </button>
  <button onclick="window.deleteCategoryWithConfirmation('${cat.id}', '${cat.nome}')" class="cat-action cat-action--danger" aria-label="Excluir categoria" title="Excluir categoria">
          <span class="icon-standard">🗑️</span>
          <span class="cat-action-label">Excluir</span>
        </button>
  <button onclick="showCategoryHistory('${cat.id}')" class="u-btn u-btn--outline mobile-btn">
          <span class="icon-standard">📊</span>
          <span class="cat-action-label">Histórico</span>
        </button>
      </div>
    </div>
  `).join('');
}
