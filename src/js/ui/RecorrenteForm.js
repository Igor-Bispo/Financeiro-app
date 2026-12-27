export function RecorrenteForm({ onSubmit, initialData = {} }) {
  const form = document.createElement('form');
  form.className = 'space-y-4';
  form.innerHTML = `
    <div class="form-group">
      <label class="form-label modal-label">Nome da Despesa Recorrente</label>
      <input type="text" id="rec-desc" required
        class="u-input w-full"
             placeholder="Ex: Aluguel, Netflix, Academia"
             value="${initialData.descricao || ''}"
             autocomplete="off"
             autocorrect="off"
             autocapitalize="words"
        style="font-weight: 500; font-size: 16px;">
    </div>
    <div class="form-group">
      <label class="form-label modal-label">Valor da Despesa (R$)</label>
      <input type="number" id="rec-valor" required step="0.01" min="0"
        class="u-input w-full"
             placeholder="0,00"
             value="${initialData.valor ?? initialData.valorTotal ?? ''}"
             inputmode="decimal"
             autocomplete="off"
        style="font-weight: 500; font-size: 16px;">
    </div>
    <div>
      <label class="modal-label">Tipo do Valor Informado</label>
      <div class="flex gap-4">
        <label class="flex items-center gap-2 cursor-pointer radio-label">
          <input type="radio" name="tipo-valor" value="total" 
                 class="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500" 
                 ${!initialData.valor && !initialData.valorTotal ? 'checked' : ''}>
          <span class="radio-text">Valor total (soma de todas as parcelas)</span>
        </label>
        <label class="flex items-center gap-2 cursor-pointer radio-label">
          <input type="radio" name="tipo-valor" value="parcela" 
                 class="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500" 
                 ${initialData.valor ? 'checked' : ''}>
          <span class="radio-text">Valor de cada parcela</span>
        </label>
      </div>
    </div>
    <div>
      <label class="modal-label">Categoria da Despesa</label>
      <select id="rec-categoria" required
    class="u-input w-full"
    style="font-weight: 500; font-size: 16px;">
   <option value="" style="font-weight: 500; padding: 12px; font-size: 14px;">Selecione uma categoria...</option>
        ${(window.appState.categories || [])
    .sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
    )
    .map(cat => {
      // Calcular gasto atual da categoria no mês atual
      const now = new Date();
      const anoAtual = now.getFullYear();
      const mesAtual = now.getMonth() + 1;

      const transacoesCategoria = (
        window.appState.transactions || []
      ).filter(t => {
        if (t.categoriaId !== cat.id || t.tipo !== cat.tipo) {return false;}

        let transacaoData;
        if (
          t.createdAt &&
                typeof t.createdAt === 'object' &&
                t.createdAt.seconds
        ) {
          transacaoData = new Date(t.createdAt.seconds * 1000);
        } else {
          transacaoData = new Date(t.createdAt);
        }

        const transacaoAno = transacaoData.getFullYear();
        const transacaoMes = transacaoData.getMonth() + 1;

        return transacaoAno === anoAtual && transacaoMes === mesAtual;
      });

      const gastoAtual = transacoesCategoria.reduce(
        (sum, t) => sum + parseFloat(t.valor),
        0
      );
      const limite = parseFloat(cat.limite || 0);
      const saldo =
              cat.tipo === 'receita' ? gastoAtual : limite - gastoAtual;

      // Formatar texto da opção
      let textoOpcao = cat.nome;
      if (limite > 0) {
        textoOpcao += ` - Limite: R$ ${limite.toFixed(2)}`;
        if (cat.tipo === 'despesa') {
          textoOpcao += ` (Disponível: R$ ${Math.max(0, saldo).toFixed(2)})`;
        } else {
          textoOpcao += ` (Recebido: R$ ${gastoAtual.toFixed(2)})`;
        }
      }

      return `<option value="${cat.id}" ${initialData.categoriaId === cat.id ? 'selected' : ''} style="font-weight: 500; padding: 8px;">${textoOpcao}</option>`;
    })
    .join('')}
      </select>
    </div>
    <div>
      <label class="modal-label">Data de Início da Recorrência</label>
      <input type="date" id="rec-data" required
        class="u-input w-full"
             value="${initialData.dataInicio || new Date().toISOString().split('T')[0]}"
        style="font-weight: 500;">
    </div>
    <div>
      <label class="modal-label">Por quantos meses? (vazio = todo mês, sem fim)</label>
      <input type="number" id="rec-parcelas" min="0"
        class="u-input w-full"
             placeholder="Vazio = sem fim"
             value="${initialData.parcelasTotal || initialData.parcelasRestantes || ''}"
        style="font-weight: 500;">
    </div>
    <div id="recorrente-valores-info" class="text-xs text-gray-600 modal-info"></div>
    <label class="recorrente-toggle">
      <span>♻️ Recorrente ativa<small>Repete todo mês. Desligue para parar os próximos meses, sem apagar o histórico.</small></span>
      <input type="checkbox" id="rec-ativa" checked role="switch" aria-label="Recorrente ativa" />
      <span class="recorrente-switch" aria-hidden="true"></span>
    </label>
    <div class="flex items-center gap-2">
      <input type="checkbox" id="rec-efetivar" 
             class="h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 focus:ring-2" 
             ${initialData.efetivarMesAtual ? 'checked' : ''} />
      <label for="rec-efetivar" class="checkbox-label">Criar transação para este mês automaticamente</label>
    </div>
    <div class="flex justify-end space-x-3 pt-4">
  <button type="button" onclick="(window.closeModal ? window.closeModal() : (document.getElementById('app-modal')?.remove()))" class="u-btn u-btn--ghost">Cancelar</button>
  <button type="submit" class="u-btn u-btn--primary">Salvar</button>
    </div>
  `;

  // Função para atualizar a exibição dos valores
  function atualizarValoresInfo() {
    const valorInput = document.getElementById('rec-valor');
    const parcelasInput = document.getElementById('rec-parcelas');
    const tipoValorRadio = form.querySelector('input[name="tipo-valor"]:checked');

    const valor = valorInput ? parseFloat(valorInput.value) || 0 : 0;
    const parcelas = parcelasInput ? parseInt(parcelasInput.value) || 0 : 0;
    const tipoValor = tipoValorRadio ? tipoValorRadio.value : 'total';
    const info = document.getElementById('recorrente-valores-info');
    if (parcelas > 1 && valor > 0) {
      if (tipoValor === 'total') {
        const valorParcela = valor / parcelas;
        info.innerHTML = `<b>Valor total:</b> R$ ${valor.toFixed(2)} &nbsp; | &nbsp; <b>Valor por parcela:</b> R$ ${valorParcela.toFixed(2)}`;
      } else {
        const valorTotal = valor * parcelas;
        info.innerHTML = `<b>Valor total:</b> R$ ${valorTotal.toFixed(2)} &nbsp; | &nbsp; <b>Valor por parcela:</b> R$ ${valor.toFixed(2)}`;
      }
    } else if (valor > 0) {
      info.innerHTML = `<b>Valor:</b> R$ ${valor.toFixed(2)}`;
    } else {
      info.innerHTML = '';
    }
  }

  form
    .querySelector('#rec-valor')
    .addEventListener('input', atualizarValoresInfo);
  form
    .querySelector('#rec-parcelas')
    .addEventListener('input', atualizarValoresInfo);
  form.querySelectorAll('input[name="tipo-valor"]').forEach(radio => {
    radio.addEventListener('change', atualizarValoresInfo);
  });

  // Garantir que os botões sejam inicializados corretamente
  setTimeout(() => {
    atualizarValoresInfo();

    // Forçar a seleção correta dos botões de rádio
    const tipoValor = form.querySelector('input[name="tipo-valor"]:checked');
    if (!tipoValor) {
      // Se nenhum estiver selecionado, selecionar "total" por padrão
      const totalRadio = form.querySelector('input[name="tipo-valor"][value="total"]');
      if (totalRadio) {
        totalRadio.checked = true;
        try {
          const ev = (typeof document !== 'undefined' && typeof document.createEvent === 'function')
            ? (() => { const e = document.createEvent('HTMLEvents'); e.initEvent('change', true, false); return e; })()
            : null;
          if (ev) totalRadio.dispatchEvent(ev);
        } catch {}
      }
    }

    // Configurar estado inicial do checkbox
    const toggleAtiva = form.querySelector('#rec-ativa');
    if (toggleAtiva) toggleAtiva.checked = initialData.ativa !== false;
    const checkbox = form.querySelector('#rec-efetivar');
    if (checkbox) {
      const deveEstarMarcado = initialData.efetivarMesAtual === true || initialData.efetivarMesAtual === 'true';
      checkbox.checked = deveEstarMarcado;
    }
  }, 100);

  let salvando = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (salvando) return;
    salvando = true;
    const btnSalvar = form.querySelector('button[type="submit"]');
    if (btnSalvar) { btnSalvar.disabled = true; btnSalvar.textContent = 'Salvando…'; }
    form.querySelectorAll('input, select, button').forEach(el => { el.disabled = true; });
    const valorInput = parseFloat(document.getElementById('rec-valor').value);
    let parcelasRestantes = document.getElementById('rec-parcelas').value
      ? parseInt(document.getElementById('rec-parcelas').value)
      : null;
    if (parcelasRestantes !== null && parcelasRestantes < 1) {
      parcelasRestantes = null; // Não permitir zero ou negativo
    }
    const tipoValor = form.querySelector(
      'input[name="tipo-valor"]:checked'
    ).value;
    let valor = valorInput;
    let valorTotal = valorInput;
    if (parcelasRestantes && parcelasRestantes > 1) {
      if (tipoValor === 'total') {
        valor = +(valorInput / parcelasRestantes).toFixed(2); // Arredonda para 2 casas
        valorTotal = +(valor.toFixed(2) * parcelasRestantes).toFixed(2); // Garante soma exata
      } else {
        valor = +valorInput.toFixed(2);
        valorTotal = +(valor * parcelasRestantes).toFixed(2);
      }
    } else {
      valor = +valorInput.toFixed(2);
      valorTotal = +valorInput.toFixed(2);
    }
    // Edição: campo meses é o TOTAL; restantes preserva já aplicadas
    // (antes dividia valorTotal pelas restantes e inflava a cada edição).
    const totalAntigo = Number(initialData.parcelasTotal) || null;
    const restantesAntigo = Number(initialData.parcelasRestantes);
    const aplicadas = totalAntigo && Number.isFinite(restantesAntigo)
      ? Math.max(0, totalAntigo - restantesAntigo) : 0;
    const restantesFinal = parcelasRestantes === null ? null
      : Math.max(0, parcelasRestantes - aplicadas);
    const catSel = (window.appState.categories || []).find(c => c.id === document.getElementById('rec-categoria').value);
    const dados = {
      descricao: document.getElementById('rec-desc').value,
      valor, // valor da parcela
      valorTotal, // salva também o valor total
      tipo: initialData.tipo || catSel?.tipo || 'despesa',
      categoriaId: document.getElementById('rec-categoria').value,
      dataInicio: document.getElementById('rec-data').value,
      parcelasRestantes: restantesFinal,
      parcelasTotal: parcelasRestantes,
      ativa: document.getElementById('rec-ativa')?.checked !== false,
      efetivarMesAtual: document.getElementById('rec-efetivar').checked
    };
    try { await onSubmit(dados); }
    catch { salvando = false; form.querySelectorAll('input, select, button').forEach(el => { el.disabled = false; }); if (btnSalvar) btnSalvar.textContent = 'Salvar'; }
  });

  return form;
}
