// Bloco único de metas de economia, usado no Dashboard (só mostrar) e
// em Transações (criar/editar/guardar/excluir). A lógica e o
// armazenamento continuam os mesmos de buscaMetas.js: metas salvas no
// aparelho por orçamento (chave servo-metas-<budgetId>), sem tocar
// Firestore/regras/dados compartilhados. Pedido de Igor Bispo em
// 2026-12-26: metas fora de Configurações, aparecendo no Dashboard e
// gerenciadas em Transações.

import { lerMetas, salvarMetas, validarMeta, progressoMeta, fmtReais } from './buscaMetas.js';
import { showInputModal, showConfirmationModal } from '../ui/confirmModal.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export function budgetIdAtual() {
  return window?.appState?.currentBudget?.id || 'padrao';
}

function avisar(mensagem) {
  try { window.Snackbar?.show?.(mensagem, 'success'); } catch {}
  try { window.dispatchEvent(new CustomEvent('servo:metas-updated')); } catch {}
}

export function metasSectionHtml(variant = 'dashboard') {
  const gerenciar = variant === 'transacoes';
  return `
  <div class="mb-8 dash-summary-wrap servo-metas" data-metas-variant="${gerenciar ? 'transacoes' : 'dashboard'}">
    <div class="flex items-center gap-2 mb-4 dash-section-head">
      <div class="w-1 h-6 bg-gradient-to-b from-lime-500 to-emerald-600 rounded-full"></div>
      <h2 class="text-xl md:text-2xl font-bold text-gray-900 dark:text-gray-100">🎯 Metas</h2>
    </div>
    <div class="u-card p-4 servo-metas-card">
      <div class="servo-metas-lista" data-metas-lista></div>
      ${gerenciar ? `
      <form class="servo-metas-form" data-metas-form>
        <label>Nome da meta<input data-meta-nome type="text" placeholder="Ex: Reserva de emergência" autocomplete="off" /></label>
        <div class="servo-metas-form-row">
          <label>Quanto quer juntar (R$)<input data-meta-alvo type="number" min="0" step="0.01" inputmode="decimal" placeholder="5000" /></label>
          <label>Já guardado (R$)<input data-meta-guardado type="number" min="0" step="0.01" inputmode="decimal" placeholder="0" /></label>
        </div>
        <label>Prazo (opcional)<input data-meta-prazo type="date" /></label>
        <div class="servo-metas-form-actions">
          <button type="submit" class="u-btn u-btn--primary" data-meta-salvar>🎯 Criar meta</button>
          <button type="button" class="u-btn u-btn--outline" data-meta-cancelar hidden>Cancelar edição</button>
        </div>
      </form>` : `
      <button type="button" class="u-btn u-btn--outline servo-metas-cta" data-metas-ir-transacoes>Gerenciar metas em Transações</button>`}
      <p class="servo-metas-status" data-metas-status role="status"></p>
    </div>
  </div>`;
}

export function setupMetasSection(scope, variant = 'dashboard') {
  const root = (scope || document).querySelector?.(`[data-metas-variant="${variant}"]`);
  if (!root || root.dataset.metasBound === '1') return;
  root.dataset.metasBound = '1';
  const lista = root.querySelector('[data-metas-lista]');
  const status = root.querySelector('[data-metas-status]');
  const gerenciar = variant === 'transacoes';
  let editando = -1;

  const dizer = (m) => { if (status) status.textContent = m; };

  const render = () => {
    const metas = lerMetas(budgetIdAtual());
    if (!metas.length && window?.appState?.carregandoOrcamento) {
      lista.innerHTML = '<p class="servo-metas-vazia">Carregando metas deste orçamento…</p>';
      return;
    }
    if (!metas.length) {
      lista.innerHTML = gerenciar
        ? '<p class="servo-metas-vazia">Nenhuma meta ainda. Crie a primeira abaixo e acompanhe o progresso aqui e no Dashboard.</p>'
        : `<div class="empty-state"><div class="empty-icon">🎯</div>
             <div class="empty-text">Nenhuma meta ainda</div>
             <div class="empty-description">Crie uma meta em Transações e ela aparece aqui no Dashboard.</div></div>`;
      return;
    }
    lista.innerHTML = metas.map((m, i) => {
      const p = progressoMeta(m);
      return `<div class="servo-meta-item">
        <div class="servo-meta-top">
          <strong>${esc(m.nome)}</strong>
          <span>${fmtReais(p.guardado)} de ${fmtReais(p.alvo)} (${p.percentual.toFixed(0)}%)</span>
        </div>
        <div class="servo-meta-bar" role="progressbar" aria-valuenow="${p.percentual.toFixed(0)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso da meta ${esc(m.nome)}">
          <div class="servo-meta-fill" style="width:${p.percentual}%"></div>
        </div>
        <small>${p.concluida ? '🎉 Meta alcançada!' : `Faltam ${fmtReais(p.falta)}${p.porMes ? ` • guarde ${fmtReais(p.porMes)}/mês até o prazo` : ''}`}</small>
        ${gerenciar ? `<div class="servo-meta-actions">
          <button type="button" class="u-btn u-btn--primary" data-meta-guardar="${i}">➕ Guardar valor</button>
          <button type="button" class="u-btn u-btn--outline" data-meta-editar="${i}">✏️ Editar</button>
          <button type="button" class="u-btn u-btn--outline" data-meta-excluir="${i}">🗑️ Excluir</button>
        </div>` : ''}
      </div>`;
    }).join('');

    lista.querySelectorAll('[data-meta-guardar]').forEach((b) => b.addEventListener('click', async () => {
      const metas2 = lerMetas(budgetIdAtual());
      const meta = metas2[Number(b.getAttribute('data-meta-guardar'))];
      if (!meta) return;
      const valorTxt = await showInputModal({
        title: `Guardar em "${meta.nome}"`, label: 'Valor guardado agora (R$)',
        placeholder: '100', confirmText: 'Guardar',
      });
      const valor = parseFloat(String(valorTxt || '').replace(/\./g, '').replace(',', '.'));
      if (!(valor > 0)) return;
      meta.guardado = (parseFloat(meta.guardado) || 0) + valor;
      salvarMetas(budgetIdAtual(), metas2);
      dizer(`Guardado! "${meta.nome}" agora tem ${fmtReais(meta.guardado)}.`);
      avisar(`Valor guardado na meta "${meta.nome}"`);
      render();
    }));

    lista.querySelectorAll('[data-meta-editar]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.getAttribute('data-meta-editar'));
      const meta = lerMetas(budgetIdAtual())[i];
      if (!meta) return;
      editando = i;
      root.querySelector('[data-meta-nome]').value = meta.nome || '';
      root.querySelector('[data-meta-alvo]').value = meta.alvo ?? '';
      root.querySelector('[data-meta-guardado]').value = meta.guardado ?? 0;
      root.querySelector('[data-meta-prazo]').value = meta.prazo || '';
      root.querySelector('[data-meta-salvar]').textContent = '💾 Salvar meta';
      root.querySelector('[data-meta-cancelar]').hidden = false;
      dizer(`Editando a meta "${meta.nome}".`);
      root.querySelector('[data-meta-nome]')?.focus();
    }));

    lista.querySelectorAll('[data-meta-excluir]').forEach((b) => b.addEventListener('click', async () => {
      const i = Number(b.getAttribute('data-meta-excluir'));
      const meta = lerMetas(budgetIdAtual())[i];
      if (!meta) return;
      const ok = await showConfirmationModal({
        title: `Excluir a meta "${meta.nome}"?`,
        message: 'A meta sai para todos do orçamento. As transações não são afetadas.',
        confirmText: 'Excluir meta', variant: 'danger', icon: '🎯',
      });
      if (!ok) return;
      const metas2 = lerMetas(budgetIdAtual());
      const [removida] = metas2.splice(i, 1);
      salvarMetas(budgetIdAtual(), metas2);
      if (editando === i) cancelarEdicao();
      dizer(`Meta "${removida?.nome || meta.nome}" excluída.`);
      avisar(`Meta "${removida?.nome || meta.nome}" excluída`);
      render();
    }));
  };

  const form = root.querySelector('[data-metas-form]');
  const cancelarEdicao = () => {
    editando = -1;
    form?.reset();
    const salvar = root.querySelector('[data-meta-salvar]');
    if (salvar) salvar.textContent = '🎯 Criar meta';
    const cancelar = root.querySelector('[data-meta-cancelar]');
    if (cancelar) cancelar.hidden = true;
  };
  root.querySelector('[data-meta-cancelar]')?.addEventListener('click', () => {
    cancelarEdicao();
    dizer('Edição cancelada.');
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const meta = {
      nome: root.querySelector('[data-meta-nome]')?.value?.trim() || '',
      alvo: parseFloat(root.querySelector('[data-meta-alvo]')?.value) || 0,
      guardado: parseFloat(root.querySelector('[data-meta-guardado]')?.value) || 0,
      prazo: root.querySelector('[data-meta-prazo]')?.value || null,
    };
    const erro = validarMeta(meta);
    if (erro) { dizer(erro); return; }
    const metas = lerMetas(budgetIdAtual());
    if (editando >= 0 && metas[editando]) {
      metas[editando] = { ...metas[editando], ...meta };
      salvarMetas(budgetIdAtual(), metas);
      dizer(`Meta "${meta.nome}" atualizada. 🎯`);
      avisar(`Meta "${meta.nome}" atualizada com sucesso`);
    } else {
      salvarMetas(budgetIdAtual(), [...metas, { id: `meta-${Date.now()}`, ...meta }]);
      dizer(`Meta "${meta.nome}" criada. 🎯`);
      avisar(`Meta "${meta.nome}" criada com sucesso`);
    }
    cancelarEdicao();
    render();
  });

  try { window.addEventListener('servo:metas-updated', () => { if (root.isConnected) render(); }); } catch {}
  root.querySelector('[data-metas-ir-transacoes]')?.addEventListener('click', () => {
    try { location.hash = '#/transactions'; } catch {}
  });

  render();
}
