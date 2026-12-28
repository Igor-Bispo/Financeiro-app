import '../css/ia-local.css';
import { Modal } from './ui/Modal.js';
import { Snackbar } from './ui/Snackbar.js';
import { showConfirmationModal, showMessageModal } from '../features/ui/confirmModal.js';
import { sugerirCategoria, acharDuplicada } from '../features/melhorias/melhorias.js';
import { categoriaAprendida, categoriasSugeridasIa, aprenderCategoriaIa, iaAtiva } from '../features/ia-local/iaLocal.js';
import { gerarParcelasCartao, resumoValorParcelas } from '../features/busca-metas/buscaMetas.js';
import { formaPagamentoHtml, formaPagamentoInicial, atualizarFormaPagamento, ligarFormaPagamento, dadosFormaPagamento } from '../features/cartoes/formaPagamento.js';

window.showAddTransactionModal = function (initialData = {}) {
  if (document.getElementById('transaction-form')) return; // não empilha modal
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

    // Última categoria usada por tipo (2 toques: + → Despesa já vem com
    // a categoria do último lançamento daquele tipo). Guardada no aparelho
    // ao salvar; sem registro, cai para o lançamento mais recente do tipo.
    // Nunca sobrescreve categoria explícita (edição, foto, voz) nem a
    // categoria nova sugerida; a sugestão pela descrição continua valendo.
    const ULTIMA_CATEGORIA_KEY = 'servo-ultima-categoria-v1';
    const categoriaExiste = (id) => !!id && (window.appState?.categories || []).some((c) => c.id === id);
    const lerUltimaCategoria = (tipo) => {
      try {
        const salvo = JSON.parse(localStorage.getItem(ULTIMA_CATEGORIA_KEY) || '{}');
        if (categoriaExiste(salvo?.[tipo])) return salvo[tipo];
      } catch {}
      let melhor = null;
      let melhorData = -Infinity;
      (window.appState?.transactions || []).forEach((t) => {
        if (t?.tipo !== tipo || !categoriaExiste(t?.categoriaId)) return;
        const d = txToDate(t);
        const ts = d ? d.getTime() : 0;
        if (ts >= melhorData) { melhorData = ts; melhor = t.categoriaId; }
      });
      return melhor;
    };
    const guardarUltimaCategoria = (tipo, categoriaId) => {
      try {
        const salvo = JSON.parse(localStorage.getItem(ULTIMA_CATEGORIA_KEY) || '{}') || {};
        if (categoriaId) salvo[tipo] = categoriaId; else delete salvo[tipo];
        localStorage.setItem(ULTIMA_CATEGORIA_KEY, JSON.stringify(salvo));
      } catch {}
    };
    let categoriaPreSelecionadaId = (!isEdicao && !initialData.categoriaId && !initialData.categoriaNovaNome)
      ? lerUltimaCategoria(initialData.tipo === 'receita' ? 'receita' : 'despesa')
      : null;

    const renderCategoryOptionsForMonth = (targetDate) => {
      const cats = (window.appState?.categories || []);
      const sel = categoriaCriadaId || initialData.categoriaId || (initialData.categoriaNovaNome ? NOVA_CATEGORIA_VALUE : '') || categoriaPreSelecionadaId || '';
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
          const disponivelText = limite > 0 ? ` (R$ ${disponivel.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} disponível)` : '';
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
            inputmode="decimal"
            enterkeyhint="done"
            autocomplete="off"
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
            <option value="despesa" ${initialData.tipo !== 'receita' ? 'selected' : ''}>Despesa</option>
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
          <div id="categoria-sugestoes-ia" class="ia-sugestoes" aria-label="Sugestões de categoria"></div>
        </div>
        
        ${formaPagamentoHtml({ prefixo: 'tx', forma: formaPagamentoInicial(initialData), cartaoId: initialData.cartaoId || '', classeLabel: 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1' })}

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
        <fieldset class="modo-lancamento">
          <legend>Como lançar?</legend>
          <div class="modo-segmento" role="radiogroup" aria-label="Como lançar">
            <label><input type="radio" name="modoLancamento" value="avista" ${initialData.modoLancamento !== 'parcelada' && initialData.modoLancamento !== 'recorrente' ? 'checked' : ''} /><span>À vista</span></label>
            <label><input type="radio" name="modoLancamento" value="parcelada" ${initialData.modoLancamento === 'parcelada' ? 'checked' : ''} /><span>Parcelada</span></label>
            <label><input type="radio" name="modoLancamento" value="recorrente" ${initialData.modoLancamento === 'recorrente' ? 'checked' : ''} /><span>Recorrente</span></label>
          </div>
          <div id="modo-parcelada" hidden>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1" for="parcelasCartao">💳 Parcelada — quantas vezes?</label>
            <input type="number" id="parcelasCartao" name="parcelasCartao" class="u-input w-full"
              min="2" max="24" step="1" value="${Math.min(24, Math.max(2, parseInt(initialData.parcelas, 10) || 2))}" inputmode="numeric"
              aria-describedby="parcelas-info" />
            <div class="mt-2">
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">O valor acima é:</span>
              <div class="flex flex-col gap-2">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="tipoValorParcelas" value="total" checked class="h-4 w-4" />
                  <span>Valor total da compra</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="tipoValorParcelas" value="parcela" class="h-4 w-4" />
                  <span>Valor de cada parcela</span>
                </label>
              </div>
            </div>
          </div>
          <div id="modo-recorrente" hidden>
            <label class="recorrente-toggle">
              <span>♻️ Recorrente ativa<small>Repete todo mês, sem quantidade e sem data para acabar. Desative quando quiser na aba Compromissos.</small></span>
              <input type="checkbox" id="recorrente-ativa" checked role="switch" aria-label="Recorrente ativa todo mês" />
              <span class="recorrente-switch" aria-hidden="true"></span>
            </label>
          </div>
          <div id="parcelas-info" class="mt-1 text-xs text-gray-500"></div>
        </fieldset>`}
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

    // Lançamento novo: valor já focado para o teclado numérico abrir no
    // mesmo toque que abriu o modal (iOS só abre teclado em foco síncrono
    // dentro do gesto; setTimeout perderia o teclado). Edição não foca,
    // para não jogar o teclado na cara de quem só quer conferir.
    if (!isEdicao) {
      const valorInput = modal.querySelector('#valor');
      try {
        valorInput?.focus({ preventScroll: true });
        if (valorInput?.value) valorInput.select();
      } catch {}
    }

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

    // Prévia por modo: à vista, parcelada (quantidade) ou recorrente
    // (liga/desliga, todo mês sem fim). Recorrente não é parcela.
    const parcelasInput = modal.querySelector('#parcelasCartao');
    const parcelasInfo = modal.querySelector('#parcelas-info');
    const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const modoLancamento = () => modal.querySelector('input[name="modoLancamento"]:checked')?.value || 'avista';
    const atualizarParcelasInfo = () => {
      const modo = isEdicao ? 'avista' : modoLancamento();
      const painelParcelada = modal.querySelector('#modo-parcelada');
      const painelRecorrente = modal.querySelector('#modo-recorrente');
      if (painelParcelada) painelParcelada.hidden = modo !== 'parcelada';
      if (painelRecorrente) painelRecorrente.hidden = modo !== 'recorrente';
      atualizarFormaPagamento(modal, { prefixo: 'tx', tipo: modal.querySelector('#tipo')?.value || 'despesa', modo });
      if (!parcelasInfo) return;
      const valor = parseFloat(modal.querySelector('#valor')?.value) || 0;
      if (modo === 'recorrente') {
        const dia = Number(String(modal.querySelector('#data')?.value || '').split('-')[2]) || 1;
        parcelasInfo.textContent = valor > 0
          ? `R$ ${fmtBRL(valor)} todo mês, no dia ${dia}, sem data para acabar. Aparece na aba Compromissos, onde dá para desativar.`
          : 'Repete todo mês, sem quantidade. Desative quando quiser na aba Compromissos.';
        return;
      }
      if (modo === 'parcelada') {
        const tipoValor = modal.querySelector('input[name="tipoValorParcelas"]:checked')?.value || 'total';
        const resumo = resumoValorParcelas(valor, parcelasInput?.value || '2', tipoValor);
        parcelasInfo.textContent = resumo.valorTotal > 0
          ? `${resumo.quantidade}x de R$ ${fmtBRL(resumo.valorParcela)} — total R$ ${fmtBRL(resumo.valorTotal)}. Um lançamento por mês, a partir da data escolhida.`
          : '';
        return;
      }
      parcelasInfo.textContent = valor > 0 ? 'À vista: um lançamento só.' : '';
    };
    parcelasInput?.addEventListener('input', atualizarParcelasInfo);
    parcelasInput?.addEventListener('change', atualizarParcelasInfo);
    modal.querySelectorAll('input[name="tipoValorParcelas"]').forEach((radio) => {
      radio.addEventListener('change', atualizarParcelasInfo);
    });
    modal.querySelectorAll('input[name="modoLancamento"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        if (radio.value === 'recorrente' && radio.checked) {
          const toggle = modal.querySelector('#recorrente-ativa');
          if (toggle) toggle.checked = true;
        }
        atualizarParcelasInfo();
      });
    });
    // Desligar o interruptor volta para À vista: recorrente desligada
    // não repete, então não faz sentido salvar como recorrente.
    modal.querySelector('#recorrente-ativa')?.addEventListener('change', (e) => {
      if (!e.target.checked) {
        const avista = modal.querySelector('input[name="modoLancamento"][value="avista"]');
        if (avista) avista.checked = true;
      }
      atualizarParcelasInfo();
    });
    ligarFormaPagamento(modal, { prefixo: 'tx', tipoAtual: () => modal.querySelector('#tipo')?.value || 'despesa', modoAtual: () => (isEdicao ? 'avista' : modoLancamento()) });
    modal.querySelector('#tipo')?.addEventListener('change', atualizarParcelasInfo);
    modal.querySelector('#valor')?.addEventListener('input', atualizarParcelasInfo);
    modal.querySelector('#data')?.addEventListener('change', atualizarParcelasInfo);
    atualizarParcelasInfo();

    // Adicionar evento de submit
    const form = modal.querySelector('#transaction-form');
    let salvando = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (salvando) return;
      salvando = true;
      const submitBtn = form.querySelector('button[type="submit"]');
      const textoBotao = submitBtn?.textContent;
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Salvando…'; }
      form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      let concluiu = false;

      const formData = new FormData(form);
      const transactionData = {
        descricao: formData.get('descricao'),
        valor: parseFloat(formData.get('valor')),
        tipo: formData.get('tipo'),
        categoriaId: formData.get('categoriaId') || null,
        data: formData.get('data'),
        ...dadosFormaPagamento(formData.get('formaPagamento'), formData.get('cartaoId'),
          formData.get('tipo'), isEdicao ? 'avista' : (formData.get('modoLancamento') || 'avista')),
        ...(anexo || {})
      };
      const modo = isEdicao ? 'avista' : (formData.get('modoLancamento') || 'avista');
      const tipoValorParcelas = isEdicao ? 'total' : (formData.get('tipoValorParcelas') || 'total');
      const resumoParcelas = resumoValorParcelas(
        transactionData.valor,
        modo === 'parcelada' ? (formData.get('parcelasCartao') || '2') : 1,
        tipoValorParcelas,
      );
      const totalParcelas = resumoParcelas.quantidade;
      const valorTotalCompra = resumoParcelas.valorTotal;

      try {
        if (isEdicao) {
          // Usar serviço moderno diretamente para atualizar
          const { updateTransactionWithNotifications } = await import('@features/transactions/service.js');
          await updateTransactionWithNotifications(initialData.id, transactionData);
          concluiu = true;
          modal.remove();
          if (typeof window.refreshCurrentView === 'function') {
            window.refreshCurrentView();
          }
        } else {
          // Confirmação + inclusão desacopladas de app.js
          // Aviso de duplicada: compara com a primeira parcela que
          // seria lançada (valor de cada parcela, não o total).
          const duplicada = acharDuplicada(
            { ...transactionData, valor: modo === 'parcelada' ? Math.round(resumoParcelas.valorParcela * 100) / 100 : transactionData.valor },
            window.appState?.transactions || [],
          );
          if (duplicada) {
            const seguir = await showConfirmationModal({
              title: 'Parece duplicada ⚠️',
              message: `Já existe "${duplicada.descricao}" de R$ ${Number(duplicada.valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} perto desta data. Adicionar mesmo assim?`,
              confirmText: 'Adicionar mesmo assim',
              icon: '⚠️',
            });
            if (!seguir) return;
          }
          const valorFmt = Number(valorTotalCompra || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const valorParcelaFmt = Number(resumoParcelas.valorParcela || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const criarCategoria = transactionData.categoriaId === NOVA_CATEGORIA_VALUE && initialData.categoriaNovaNome && !categoriaCriadaId;
          const proceed = await showConfirmationModal({
            title: 'Adicionar esta transação?',
            message: modo === 'recorrente'
              ? `"${transactionData.descricao}" de R$ ${valorFmt} vai repetir todo mês, sem data para acabar. Dá para desativar na aba Compromissos.${criarCategoria ? ` A categoria "${initialData.categoriaNovaNome}" será criada antes do lançamento.` : ''}`
              : `"${transactionData.descricao}" no valor total de R$ ${valorFmt} será lançada no orçamento${modo === 'parcelada' && totalParcelas > 1 ? ` em ${totalParcelas}x de R$ ${valorParcelaFmt} (um lançamento por mês)` : ''}.${criarCategoria ? ` A categoria "${initialData.categoriaNovaNome}" será criada antes do lançamento.` : ''}`,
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
          // Parcelada grava tudo num batch só e avisa uma vez: nada de
          // modal aberto esperando parcela por parcela com aviso repetido.
          const nomeTipo = transactionData.tipo === 'receita' ? 'Receita' : 'Despesa';
          if (modo === 'recorrente') {
            const user = window.appState?.currentUser;
            const budget = window.appState?.currentBudget;
            if (!user || !budget) throw new Error('Entre e selecione um orçamento.');
            const { addRecorrente } = await import('@features/recorrentes/service.js');
            const recorrenteId = await addRecorrente(user.uid, budget.id, {
              descricao: transactionData.descricao,
              valor: transactionData.valor,
              valorTotal: transactionData.valor,
              categoriaId: transactionData.categoriaId || null,
              tipo: transactionData.tipo,
              dataInicio: transactionData.data,
              diaLancamento: Number(String(transactionData.data).split('-')[2]) || 1,
              parcelasRestantes: null,
              parcelasTotal: null,
              ativa: true,
              formaPagamento: transactionData.formaPagamento,
              cartaoId: transactionData.cartaoId,
              efetivarMesAtual: true,
            });
            const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
            await addTransactionWithNotifications(
              { ...transactionData, recorrenteId, recorrenteNome: transactionData.descricao },
              { silencioso: true },
            );
            concluiu = true;
            modal.remove();
            Snackbar.show(`${nomeTipo} recorrente salva. Veja na aba Compromissos.`, 'success');
          } else if (modo === 'parcelada' && totalParcelas > 1) {
            const { addTransactionsWithNotifications } = await import('@features/transactions/service.js');
            await addTransactionsWithNotifications(
              gerarParcelasCartao({ ...transactionData, valor: valorTotalCompra }, totalParcelas),
            );
            concluiu = true;
            modal.remove();
          } else {
            const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
            await addTransactionWithNotifications(transactionData);
            concluiu = true;
            modal.remove();
          }
          // Só depois de salvar de verdade a categoria vira "última"
          guardarUltimaCategoria(transactionData.tipo, transactionData.categoriaId);
          // Correção de categoria aprende neste aparelho (reversível
          // em Configurações → IA local).
          if (categoriaCorrigidaIa && transactionData.categoriaId && iaAtiva()) {
            const cat = (window.appState?.categories || []).find((c) => c.id === transactionData.categoriaId);
            if (cat) aprenderCategoriaIa(transactionData.descricao, cat, transactionData.tipo);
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
        if (!concluiu && modal.isConnected) {
          form.querySelectorAll('button').forEach((b) => { b.disabled = false; });
          if (submitBtn && textoBotao) submitBtn.textContent = textoBotao;
        }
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
            statusText = `⚠️ Limite excedido em R$ ${fmtBRL(Math.abs(disponivel))}`;
            statusClass = 'text-red-600';
          } else if (disponivel < limite * 0.2) {
            statusText = `⚠️ Quase no limite (${porcentagem.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% usado)`;
            statusClass = 'text-yellow-600';
          } else {
            statusText = `✓ Dentro do limite (${porcentagem.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% usado)`;
            statusClass = 'text-green-600';
          }

          categoriaInfo.innerHTML = `
            <div class="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <div class="font-medium">${escapeHtml(categoria.nome)}</div>
              <div class="text-xs mt-1">
                <div>Limite: R$ ${fmtBRL(limite)}</div>
                <div>Gasto: R$ ${fmtBRL(gasto)}</div>
                <div>Disponível: R$ ${fmtBRL(disponivel)}</div>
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

    // Categoria automática: até 3 sugestões em chips com motivo.
    // A mais forte pode vir pré-selecionada, sempre visível; depois
    // que a pessoa escolhe na mão, nada troca silenciosamente.
    let categoriaManual = !!initialData.categoriaId;
    let categoriaCorrigidaIa = false;
    let ultimaSugestaoId = null;
    categoriaSelect.addEventListener('change', () => {
      categoriaManual = true;
      categoriaCorrigidaIa = !!categoriaSelect.value
        && categoriaSelect.value !== ultimaSugestaoId
        && categoriaSelect.value !== NOVA_CATEGORIA_VALUE;
    });
    const descricaoInput = modal.querySelector('#descricao');
    const tipoSelect = modal.querySelector('#tipo');
    const sugestoesBox = modal.querySelector('#categoria-sugestoes-ia');
    const aplicarSugestao = () => {
      if (isEdicao) return;
      const tipo = tipoSelect?.value || 'despesa';
      const sugestoes = iaAtiva()
        ? categoriasSugeridasIa(descricaoInput?.value, window.appState?.categories || [],
            window.appState?.transactions || [], tipo)
        : [];
      if (sugestoesBox) {
        sugestoesBox.innerHTML = sugestoes.map((sg) => `
          <button type="button" class="ia-sugestao" data-sugestao-ia="${escapeHtml(sg.categoriaId)}"
            aria-pressed="${categoriaSelect.value === sg.categoriaId}">${escapeHtml(sg.nome)}
            <small>${escapeHtml(sg.motivo)}</small></button>`).join('');
        sugestoesBox.querySelectorAll('[data-sugestao-ia]').forEach((chip) => {
          chip.addEventListener('click', () => {
            categoriaManual = true;
            categoriaCorrigidaIa = chip.dataset.sugestaoIa !== ultimaSugestaoId;
            categoriaSelect.value = chip.dataset.sugestaoIa;
            updateCategoriaInfo();
            aplicarSugestao();
          });
        });
      }
      if (categoriaManual) return;
      const sugestao = sugestoes[0] || sugerirCategoria(
        descricaoInput?.value, window.appState?.categories || [],
        window.appState?.transactions || [], tipo)
        || (iaAtiva() ? categoriaAprendida(
          descricaoInput?.value, window.appState?.categories || [],
          window.appState?.transactions || [], tipo) : null);
      if (sugestao && [...categoriaSelect.options].some((o) => o.value === sugestao.categoriaId)) {
        ultimaSugestaoId = sugestao.categoriaId;
        categoriaSelect.value = sugestao.categoriaId;
        updateCategoriaInfo();
        categoriaInfo.innerHTML += `<div class="text-xs mt-1">✨ Categoria sugerida: ${escapeHtml(sugestao.nome)} — ${escapeHtml(sugestao.motivo || 'pelo seu histórico')}. Pode trocar.</div>`;
        categoriaInfo.classList.remove('hidden');
        if (sugestoesBox) {
          sugestoesBox.querySelectorAll('[data-sugestao-ia]').forEach((chip) => {
            chip.setAttribute('aria-pressed', String(chip.dataset.sugestaoIa === sugestao.categoriaId));
          });
        }
      }
    };
    descricaoInput?.addEventListener('input', aplicarSugestao);
    // Trocar Despesa↔Receita sem ter escolhido categoria na mão reaplica
    // a última categoria daquele tipo (registrado antes da sugestão por
    // descrição, que pode sobrescrever em seguida se houver palpite).
    tipoSelect?.addEventListener('change', () => {
      if (categoriaManual || isEdicao || initialData.categoriaNovaNome) return;
      categoriaPreSelecionadaId = lerUltimaCategoria(tipoSelect.value);
      categoriaSelect.innerHTML = renderCategoryOptionsForMonth(getSelectedMonthDate());
      categoriaSelect.value = categoriaPreSelecionadaId || '';
      updateCategoriaInfo();
    });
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

    // Mostrar informações da categoria inicial/pré-selecionada se houver.
    // Direto, sem disparar 'change': o disparo marcaria a categoria como
    // manual e bloquearia a sugestão pela descrição.
    if (categoriaSelect.value) {
      updateCategoriaInfo();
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
