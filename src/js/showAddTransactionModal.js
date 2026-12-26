import { Modal } from './ui/Modal.js';
import { Snackbar } from './ui/Snackbar.js';
import { showConfirmationModal, showMessageModal } from '../features/ui/confirmModal.js';
import { sugerirCategoria, acharDuplicada } from '../features/melhorias/melhorias.js';
import { gerarParcelasCartao } from '../features/busca-metas/buscaMetas.js';

window.showAddTransactionModal = function (initialData = {}) {
  console.log('🔧 showAddTransactionModal chamada com:', initialData);
  console.log('🔧 window.Modal disponível:', !!window.Modal);
  console.log('🔧 window.appState.categories:', window.appState?.categories);

  // Edita apenas quando houver um id (ou sinalizador explícito). Prefills sem id = adicionar.
  const isEdicao = !!(initialData && (initialData.id || initialData._mode === 'edit'));
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NOVA_CATEGORIA_VALUE = '__nova_categoria_voz__';
  let categoriaCriadaId = null;

  try {
    // Formata uma data para o formato aceito por <input type="date"> usando horário local
    const fmtLocalDateInput = (d) => {
      if (!(d instanceof Date) || isNaN(d.getTime())) return '';
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    // Descobrir data inicial a exibir, sem usar toISOString (UTC)
    let initialDateObj = null;
    const src = initialData.data || initialData.createdAt;
    if (src) {
      try {
        if (src && typeof src.toDate === 'function') {
          initialDateObj = src.toDate();
        } else if (typeof src === 'string') {
          const s = src.trim();
          const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (m) {
            initialDateObj = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
          } else {
            const d = new Date(s);
            if (!isNaN(d.getTime())) initialDateObj = d;
          }
        } else if (typeof src === 'number') {
          const ms = src < 1e12 ? src * 1000 : src;
          const d = new Date(ms);
          if (!isNaN(d.getTime())) initialDateObj = d;
        } else if (src instanceof Date) {
          initialDateObj = src;
        }
      } catch {}
    }
    if (!initialDateObj) initialDateObj = new Date();
    const initialDateStr = fmtLocalDateInput(initialDateObj);

    // Helpers for month-scoped calculations
    const txToDate = (t) => {
      try {
        let v = t?.dataEfetivacao || t?.dataLancamento || t?.data || t?.date || t?.createdAt;
        if (!v) return null;
        if (v && typeof v.toDate === 'function') return v.toDate();
        if (typeof v === 'string') {
          const s = v.trim();
          const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
          const d = new Date(s);
          return isNaN(d.getTime()) ? null : d;
        }
        if (typeof v === 'number') {
          const ms = v < 1e12 ? v * 1000 : v;
          const d = new Date(ms);
          return isNaN(d.getTime()) ? null : d;
        }
        if (v instanceof Date) return v;
        const d = new Date(v);
        return isNaN(d.getTime()) ? null : d;
      } catch {
        return null;
      }
    };
    const getYMKey = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : '';
    const parseLocalDateInput = (s) => {
      if (!s) return null;
      const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : d;
    };
    const getSelectedMonthDate = () => {
      // Prefer the date chosen in the form; fallback to globally selected period
      try {
        const val = document.getElementById('data')?.value;
        const d = parseLocalDateInput(val);
        if (d) return d;
      } catch {}
      const now = new Date();
      const y = window.getSelectedPeriod ? window.getSelectedPeriod().year : (window.appState?.selectedYear || now.getFullYear());
      const m = window.getSelectedPeriod ? window.getSelectedPeriod().month : (window.appState?.selectedMonth || (now.getMonth() + 1));
      return new Date(y, m - 1, 1);
    };
    const computeMonthlySpent = (categoriaId, targetDate) => {
      try {
        if (!categoriaId) return 0;
        const ym = getYMKey(targetDate);
        const txs = Array.isArray(window.appState?.transactions) ? window.appState.transactions : [];
        return txs
          .filter(t => (t?.categoriaId === categoriaId) && (t?.tipo === 'despesa'))
          .filter(t => getYMKey(txToDate(t)) === ym)
          .reduce((sum, t) => sum + (parseFloat(t?.valor) || 0), 0);
      } catch { return 0; }
    };

    const renderCategoryOptionsForMonth = (targetDate) => {
      const cats = (window.appState?.categories || []);
      const sel = categoriaCriadaId || initialData.categoriaId || (initialData.categoriaNovaNome ? NOVA_CATEGORIA_VALUE : '');
      const novaOption = initialData.categoriaNovaNome && !categoriaCriadaId
        ? [`<option value="${NOVA_CATEGORIA_VALUE}" ${sel === NOVA_CATEGORIA_VALUE ? 'selected' : ''}>Criar categoria ${escapeHtml(initialData.categoriaNovaNome)}</option>`]
        : [];
      return [
        '<option value="">Sem categoria</option>',
        ...novaOption,
        ...cats.map(cat => {
          const limite = cat.limite ? parseFloat(cat.limite) : 0;
          const gastoMes = computeMonthlySpent(cat.id, targetDate);
          const disponivel = limite - gastoMes;
          const disponivelText = limite > 0 ? ` (R$ ${disponivel.toFixed(2)} disponível)` : '';
          return `<option value="${escapeHtml(cat.id)}" ${sel === cat.id ? 'selected' : ''}>${escapeHtml(cat.nome)}${disponivelText}</option>`;
        })
      ].join('');
    };

    const modal = Modal({
      title: isEdicao ? 'Editar Transação' : 'Nova Transação',
      content: `
      <form id="transaction-form" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Descrição
          </label>
          <input 
            type="text" 
            id="descricao" 
            name="descricao" 
            value="${escapeHtml(initialData.descricao || '')}"
            class="u-input w-full"
            placeholder="Ex: Salário, Aluguel, Compras..."
            required
          />
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Valor
          </label>
          <input 
            type="number" 
            id="valor" 
            name="valor" 
            value="${initialData.valor !== null && initialData.valor !== undefined ? initialData.valor : ''}"
            step="0.01" 
            min="0"
            class="u-input w-full"
            placeholder="0.00"
            required
          />
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Tipo
          </label>
          <select 
            id="tipo" 
            name="tipo"
            class="u-input w-full"
            required
          >
            <option value="receita" ${initialData.tipo === 'receita' ? 'selected' : ''}>Receita</option>
            <option value="despesa" ${initialData.tipo === 'despesa' ? 'selected' : ''}>Despesa</option>
          </select>
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Categoria
          </label>
          <select 
            id="categoriaId" 
            name="categoriaId"
            class="u-input w-full"
          >
            ${renderCategoryOptionsForMonth(initialDateObj)}
          </select>
          <div id="categoria-info" class="mt-2 text-sm text-gray-600 dark:text-gray-400 hidden">
            <!-- Informações da categoria selecionada serão exibidas aqui -->
          </div>
        </div>
        
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Data
          </label>
          <input 
            type="date" 
            id="data" 
            name="data" 
            value="${initialDateStr}"
            class="u-input w-full"
            required
          />
        </div>
        
        ${isEdicao ? '' : `
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">💳 Parcelas no cartão (valor acima = total da compra)</label>
          <select id="parcelasCartao" name="parcelasCartao" class="u-input w-full">
            <option value="1">À vista (1x)</option>
            ${[2,3,4,5,6,7,8,9,10,11,12,18,24].map((n) => `<option value="${n}">${n}x no cartão</option>`).join('')}
          </select>
          <div id="parcelas-info" class="mt-1 text-xs text-gray-500"></div>
        </div>`}
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">📎 Anexar comprovante (foto, JPEG ou PDF)</label>
          <input type="file" id="anexo" accept="image/*,application/pdf" class="u-input w-full" />
          <div id="anexo-info" class="mt-1 text-xs text-gray-500">${initialData.anexoNome ? `Anexado: ${escapeHtml(initialData.anexoNome)}` : 'Opcional. A foto é reduzida no aparelho antes de salvar.'}</div>
        </div>

        <div class="flex gap-2 pt-4">
          <button 
            type="submit" 
            class="flex-1 u-btn u-btn--primary"
          >
            ${isEdicao ? 'Atualizar' : 'Adicionar'}
          </button>
          <button 
            type="button" 
            onclick="this.closest('.modal').remove()"
            class="flex-1 u-btn u-btn--ghost"
          >
            Cancelar
          </button>
        </div>
      </form>
    `,
      onClose: () => modal.remove()
    });

    // Adicionar o modal ao DOM
    document.body.appendChild(modal);
    console.log('✅ Modal de transação adicionado ao DOM');

    // Anexo do comprovante: imagem é reduzida (máx. 1000px, JPEG) para
    // caber no documento; PDF entra se tiver até ~700 KB.
    let anexo = initialData.anexoDados
      ? { anexoNome: initialData.anexoNome || 'comprovante', anexoTipo: initialData.anexoTipo || '', anexoDados: initialData.anexoDados }
      : null;
    const anexoInput = modal.querySelector('#anexo');
    const anexoInfo = modal.querySelector('#anexo-info');
    anexoInput?.addEventListener('change', async () => {
      const file = anexoInput.files?.[0];
      if (!file) return;
      try {
        if (file.type === 'application/pdf') {
          if (file.size > 700 * 1024) throw new Error('PDF maior que 700 KB. Use uma foto do comprovante.');
          const dados = await new Promise((res, rej) => {
            const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file);
          });
          anexo = { anexoNome: file.name, anexoTipo: file.type, anexoDados: dados };
        } else {
          const bmp = await createImageBitmap(file);
          const escala = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(bmp.width * escala);
          canvas.height = Math.round(bmp.height * escala);
          canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
          anexo = { anexoNome: file.name, anexoTipo: 'image/jpeg', anexoDados: canvas.toDataURL('image/jpeg', 0.72) };
        }
        if (anexoInfo) anexoInfo.textContent = `📎 Anexado: ${anexo.anexoNome} — vai junto com o lançamento.`;
      } catch (e) {
        anexo = null; anexoInput.value = '';
        if (anexoInfo) anexoInfo.textContent = e?.message || 'Não consegui anexar esse arquivo.';
      }
    });

    // Prévia do valor da parcela
    const parcelasSelect = modal.querySelector('#parcelasCartao');
    const parcelasInfo = modal.querySelector('#parcelas-info');
    const atualizarParcelasInfo = () => {
      const n = parseInt(parcelasSelect?.value || '1', 10);
      const total = parseFloat(modal.querySelector('#valor')?.value) || 0;
      if (parcelasInfo) parcelasInfo.textContent = n > 1 && total > 0
        ? `${n}x de R$ ${(total / n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} — um lançamento por mês, a partir da data escolhida.`
        : '';
    };
    parcelasSelect?.addEventListener('change', atualizarParcelasInfo);
    modal.querySelector('#valor')?.addEventListener('input', atualizarParcelasInfo);

    // Adicionar evento de submit
    const form = modal.querySelector('#transaction-form');
    let salvando = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (salvando) return;
      salvando = true;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      const formData = new FormData(form);
      const transactionData = {
        descricao: formData.get('descricao'),
        valor: parseFloat(formData.get('valor')),
        tipo: formData.get('tipo'),
        categoriaId: formData.get('categoriaId') || null,
        data: formData.get('data'),
        ...(anexo || {})
      };
      const totalParcelas = isEdicao ? 1 : (parseInt(formData.get('parcelasCartao') || '1', 10) || 1);

      try {
        if (isEdicao) {
          // Usar serviço moderno diretamente para atualizar
          const { updateTransactionWithNotifications } = await import('@features/transactions/service.js');
          await updateTransactionWithNotifications(initialData.id, transactionData);
          // Fechar modal e atualizar UI (quando disponível)
          modal.remove();
          if (typeof window.refreshCurrentView === 'function') {
            window.refreshCurrentView();
          }
        } else {
          // Confirmação + inclusão desacopladas de app.js
          // Aviso de duplicada: mesmo valor/descrição perto da data.
          const duplicada = acharDuplicada(transactionData, window.appState?.transactions || []);
          if (duplicada) {
            const seguir = await showConfirmationModal({
              title: 'Parece duplicada ⚠️',
              message: `Já existe "${duplicada.descricao}" de R$ ${Number(duplicada.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} perto desta data. Adicionar mesmo assim?`,
              confirmText: 'Adicionar mesmo assim',
              icon: '⚠️',
            });
            if (!seguir) return;
          }
          const valorFmt = Number(transactionData.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const criarCategoria = transactionData.categoriaId === NOVA_CATEGORIA_VALUE && initialData.categoriaNovaNome && !categoriaCriadaId;
          const proceed = await showConfirmationModal({
            title: 'Adicionar esta transação?',
            message: `"${transactionData.descricao}" no valor de R$ ${valorFmt} será lançada no orçamento${totalParcelas > 1 ? ` em ${totalParcelas}x no cartão (um lançamento por mês)` : ''}.${criarCategoria ? ` A categoria "${initialData.categoriaNovaNome}" será criada antes do lançamento.` : ''}`,
            confirmText: 'Adicionar transação',
            icon: '💰',
          });

          if (!proceed) return; // usuário cancelou; modal continua aberto

          if (criarCategoria) {
            const { createCategory } = await import('@features/categories/service.js');
            const criada = await createCategory({
              nome: initialData.categoriaNovaNome,
              tipo: transactionData.tipo,
              limite: null
            });
            categoriaCriadaId = criada.id;
            transactionData.categoriaId = criada.id;
            const select = modal.querySelector('#categoriaId');
            if (select) {
              select.innerHTML = renderCategoryOptionsForMonth(getSelectedMonthDate());
              select.value = criada.id;
            }
          } else if (transactionData.categoriaId === NOVA_CATEGORIA_VALUE) {
            transactionData.categoriaId = categoriaCriadaId;
          }

          // Só fecha depois de salvar: se falhar, o lançamento não se perde.
          const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
          for (const lancamento of gerarParcelasCartao(transactionData, totalParcelas)) {
            await addTransactionWithNotifications(lancamento);
          }
          modal.remove();

          if (window.Snackbar) {
            Snackbar.show ? Snackbar.show('Transação adicionada com sucesso', 'success') : Snackbar({ message: 'Transação adicionada com sucesso', type: 'success' });
          }
          if (typeof window.refreshCurrentView === 'function') {
            window.refreshCurrentView();
          }
        }
      } catch (error) {
        console.error('Erro ao salvar transação:', error);
        if (error.message !== 'Operação cancelada pelo usuário') {
          Snackbar.show('Erro ao salvar transação. Seus dados continuam no formulário.', 'error');
        }
      } finally {
        salvando = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    // Adicionar evento para mostrar informações da categoria selecionada (por mês selecionado)
    const categoriaSelect = modal.querySelector('#categoriaId');
    const categoriaInfo = modal.querySelector('#categoria-info');
    const dataInput = modal.querySelector('#data');

    const updateCategoriaInfo = () => {
      const categoriaId = categoriaSelect.value;
      if (categoriaId) {
        const categoria = window.appState?.categories?.find(c => c.id === categoriaId);
        if (categoria) {
          const limite = categoria.limite ? parseFloat(categoria.limite) : 0;
          const targetDate = getSelectedMonthDate();
          const gasto = computeMonthlySpent(categoriaId, targetDate);
          const disponivel = limite - gasto;
          const porcentagem = limite > 0 ? (gasto / limite) * 100 : 0;

          let statusText = '';
          let statusClass = '';

          if (limite === 0) {
            statusText = 'Sem limite definido';
            statusClass = 'text-gray-500';
          } else if (disponivel < 0) {
            statusText = `⚠️ Limite excedido em R$ ${Math.abs(disponivel).toFixed(2)}`;
            statusClass = 'text-red-600';
          } else if (disponivel < limite * 0.2) {
            statusText = `⚠️ Quase no limite (${porcentagem.toFixed(1)}% usado)`;
            statusClass = 'text-yellow-600';
          } else {
            statusText = `✓ Dentro do limite (${porcentagem.toFixed(1)}% usado)`;
            statusClass = 'text-green-600';
          }

          categoriaInfo.innerHTML = `
            <div class="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <div class="font-medium">${categoria.nome}</div>
              <div class="text-xs mt-1">
                <div>Limite: R$ ${limite.toFixed(2)}</div>
                <div>Gasto: R$ ${gasto.toFixed(2)}</div>
                <div>Disponível: R$ ${disponivel.toFixed(2)}</div>
                <div class="${statusClass} mt-1">${statusText}</div>
              </div>
            </div>
          `;
          categoriaInfo.classList.remove('hidden');
        }
      } else {
        categoriaInfo.classList.add('hidden');
      }
    };

    categoriaSelect.addEventListener('change', updateCategoriaInfo);

    // Categoria automática: sugere pela descrição/histórico enquanto a
    // pessoa não escolhe a categoria na mão.
    let categoriaManual = !!initialData.categoriaId;
    categoriaSelect.addEventListener('change', () => { categoriaManual = true; });
    const descricaoInput = modal.querySelector('#descricao');
    const tipoSelect = modal.querySelector('#tipo');
    const aplicarSugestao = () => {
      if (categoriaManual || isEdicao) return;
      const sugestao = sugerirCategoria(
        descricaoInput?.value, window.appState?.categories || [],
        window.appState?.transactions || [], tipoSelect?.value || 'despesa');
      if (sugestao && [...categoriaSelect.options].some((o) => o.value === sugestao.categoriaId)) {
        categoriaSelect.value = sugestao.categoriaId;
        updateCategoriaInfo();
        categoriaInfo.innerHTML += `<div class="text-xs mt-1">✨ Categoria sugerida ${sugestao.motivo}: ${escapeHtml(sugestao.nome)} — pode trocar.</div>`;
        categoriaInfo.classList.remove('hidden');
      }
    };
    descricaoInput?.addEventListener('input', aplicarSugestao);
    tipoSelect?.addEventListener('change', aplicarSugestao);
    if (initialData.descricao) aplicarSugestao();
    // Recalcular quando a data mudar (para refletir o mês escolhido)
    dataInput.addEventListener('change', () => {
      // Re-render options to reflect novo disponível por categoria no mês escolhido
      const current = categoriaSelect.value;
      categoriaSelect.innerHTML = renderCategoryOptionsForMonth(getSelectedMonthDate());
      categoriaSelect.value = current;
      updateCategoriaInfo();
    });

    // Mostrar informações da categoria inicial se houver
    if (initialData.categoriaId) {
      categoriaSelect.dispatchEvent(new Event('change'));
    }
  } catch (error) {
    console.error('❌ Erro ao criar modal de transação:', error);
    if (window.Snackbar) {
      window.Snackbar.show('Erro ao abrir modal de transação', 'error');
    } else {
      showMessageModal({ title: 'Não foi possível abrir', variant: 'error', message: 'Erro ao abrir modal de transação: ' + error.message });
    }
  }
};

// Função para editar transação
window.editTransaction = function (transactionId) {
  const transaction = window.appState.transactions?.find(t => t.id === transactionId);
  if (transaction) {
    window.showAddTransactionModal(transaction);
  }
};
