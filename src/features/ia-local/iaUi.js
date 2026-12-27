// Interface da IA local: card na Análise (resumo, suspeitos,
// sugestões e ajuda) e lançamento por texto com confirmação.
// Tudo roda no aparelho; nada aqui salva lançamento sozinho.
import { iaAtiva, resumoIaTexto, sugestoesIa, lancamentosSuspeitos, responderAjuda } from './iaLocal.js';
import { fmtReais } from '../melhorias/melhorias.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function iaCardHtml({ resumo, analise, transacoes, categorias, ano, mes, nomeMes }) {
  if (!iaAtiva()) {
    return `<div class="analytics-section"><div class="settings-section-head"><div class="settings-section-bar"></div><h2>🤖 IA local</h2></div>
      <div class="u-card analytics-card"><p style="margin:0;font-size:14px">A IA local está desligada neste aparelho. Ligue em Configurações → IA local para resumo do mês, alerta de lançamento suspeito e lançamento por texto — tudo sem sair do celular.</p></div></div>`;
  }
  const suspeitos = lancamentosSuspeitos(transacoes, categorias, ano, mes);
  const sugestoes = sugestoesIa(analise);
  return `<div class="analytics-section" id="analise-ia-local">
    <div class="settings-section-head"><div class="settings-section-bar"></div><h2>🤖 IA local</h2></div>
    <div class="u-card analytics-card">
      <p style="margin:0 0 8px;font-size:15px;line-height:1.45">${esc(resumoIaTexto({ resumo, analise, nomeMes }))}</p>
      ${suspeitos.length ? `<p style="margin:10px 0 4px;font-size:14px"><strong>⚠️ Confira estes lançamentos:</strong></p>
        ${suspeitos.map((s) => `<p style="margin:6px 0;font-size:14px;border-left:4px solid #d97706;padding-left:10px"><strong>${esc(s.descricao)}</strong> · ${fmtReais(s.valor)}<br><span style="opacity:.8">${esc(s.motivos.join('; '))}</span></p>`).join('')}`
        : '<p style="margin:8px 0;font-size:14px">✅ Nenhum lançamento suspeito neste mês.</p>'}
      ${sugestoes.length ? `<p style="margin:10px 0 4px;font-size:14px"><strong>Sugestões:</strong></p>
        <ul style="margin:0;padding-left:20px;font-size:14px">${sugestoes.map((s) => `<li style="margin:5px 0">${esc(s)}</li>`).join('')}</ul>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button type="button" class="u-btn u-btn--primary" id="ia-lancar-texto">✍️ Lançar por texto</button>
      </div>
      <label style="display:block;margin-top:14px;font-size:14px"><strong>Pergunte sobre o app</strong>
        <span style="display:flex;gap:8px;margin-top:6px">
          <input id="ia-ajuda-pergunta" type="text" placeholder="Ex.: como funciona o Saldo Livre?" style="flex:1;min-width:0;padding:10px;border-radius:10px;border:1px solid rgba(127,127,127,.45);font-size:15px;background:transparent;color:inherit">
          <button type="button" class="u-btn u-btn--outline" id="ia-ajuda-btn">Perguntar</button>
        </span>
      </label>
      <p id="ia-ajuda-resposta" style="margin:8px 0 0;font-size:14px;line-height:1.45" aria-live="polite"></p>
      <p style="margin:10px 0 0;font-size:12px;opacity:.65">🔒 IA 100% neste aparelho, grátis e sem baixar modelo pesado. Nenhum dado financeiro sai do celular; nada salva sem sua confirmação.</p>
    </div></div>`;
}

export function setupIaCard(root) {
  root?.querySelector('#ia-lancar-texto')?.addEventListener('click', () => abrirLancamentoPorTexto());
  const perguntar = () => {
    const input = root.querySelector('#ia-ajuda-pergunta');
    const saida = root.querySelector('#ia-ajuda-resposta');
    const r = responderAjuda(input?.value || '');
    if (saida && r) saida.textContent = r.resposta;
  };
  root?.querySelector('#ia-ajuda-btn')?.addEventListener('click', perguntar);
  root?.querySelector('#ia-ajuda-pergunta')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); perguntar(); }
  });
}

// Lançamento por texto: interpreta a frase no aparelho, mostra a
// prévia e só abre o modal normal (onde a pessoa confirma e salva).
export async function abrirLancamentoPorTexto() {
  document.getElementById('ia-texto-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'ia-texto-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(2,8,23,.62);display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box';
  overlay.innerHTML = `
    <div style="width:100%;max-width:520px;max-height:88vh;overflow:auto;border-radius:18px;padding:18px;background:var(--card-bg,#fff);color:inherit;box-shadow:0 18px 50px rgba(0,0,0,.4)">
      <h2 style="margin:0 0 6px;font-size:19px">✍️ Lançar por texto</h2>
      <p style="margin:0 0 12px;font-size:14px;opacity:.85">Escreva como você fala. Ex.: “gastei 50 no mercado ontem”, “recebi 2.500 do cliente João”, “paguei 120 de gasolina no cartão”.</p>
      <label style="display:block;font-size:14px"><strong>Sua frase</strong>
        <input id="ia-texto-frase" type="text" autocomplete="off" placeholder="gastei 50 no mercado ontem"
          style="display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:12px;border-radius:12px;border:1px solid rgba(127,127,127,.5);font-size:16px;background:transparent;color:inherit">
      </label>
      <p id="ia-texto-previa" style="margin:12px 0 0;font-size:15px;line-height:1.5" aria-live="polite"></p>
      <div style="display:flex;gap:8px;margin-top:16px">
        <button type="button" class="u-btn u-btn--outline" id="ia-texto-cancelar" style="flex:1">Cancelar</button>
        <button type="button" class="u-btn u-btn--primary" id="ia-texto-confirmar" style="flex:2" disabled>Conferir e lançar</button>
      </div>
      <p style="margin:10px 0 0;font-size:12px;opacity:.65">🔒 A frase é entendida neste aparelho. Nada salva antes de você confirmar no próximo passo.</p>
    </div>`;
  document.body.appendChild(overlay);
  const frase = overlay.querySelector('#ia-texto-frase');
  const previa = overlay.querySelector('#ia-texto-previa');
  const confirmar = overlay.querySelector('#ia-texto-confirmar');
  let interpretacao = null;
  const { interpretVoiceCommand } = await import('../voice/voiceInterpreter.js');
  const { categoriaAprendida } = await import('./iaLocal.js');
  const atualizar = () => {
    const texto = frase.value.trim();
    interpretacao = null;
    confirmar.disabled = true;
    if (texto.length < 4) { previa.textContent = ''; return; }
    const categorias = window?.appState?.categories || [];
    const r = interpretVoiceCommand(texto, { categories: categorias });
    if (!r || r.intent !== 'transaction' || !r.valor) {
      previa.textContent = 'Não entendi o valor ainda. Tente incluir quanto foi, ex.: “gastei 50 no mercado”.';
      return;
    }
    // Categoria: a do interpretador; se faltar, a aprendida do histórico.
    let categoriaId = r.categoriaId || null;
    let categoriaNome = r.categoriaNome || '';
    if (!categoriaId && !r.categoriaNovaNome) {
      const aprendida = categoriaAprendida(r.descricao || texto, categorias,
        window?.appState?.transactions || [], r.tipo || 'despesa');
      if (aprendida) { categoriaId = aprendida.categoriaId; categoriaNome = aprendida.nome; }
    }
    interpretacao = { ...r, categoriaId, categoriaNome };
    const dataTxt = r.data ? new Date(`${r.data}T12:00:00`).toLocaleDateString('pt-BR') : 'hoje';
    previa.innerHTML = `Entendi: <strong>${r.tipo === 'receita' ? 'receita' : 'despesa'} de ${fmtReais(r.valor)}</strong>` +
      `${r.descricao ? ` — ${esc(r.descricao)}` : ''} · ${dataTxt}` +
      `${categoriaNome ? ` · categoria ${esc(categoriaNome)}` : r.categoriaNovaNome ? ` · nova categoria ${esc(r.categoriaNovaNome)}` : ' · sem categoria (você escolhe no próximo passo)'}.`;
    confirmar.disabled = false;
  };
  frase.addEventListener('input', atualizar);
  frase.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !confirmar.disabled) confirmar.click(); });
  overlay.querySelector('#ia-texto-cancelar').addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  confirmar.addEventListener('click', () => {
    if (!interpretacao) return;
    overlay.remove();
    window.showAddTransactionModal?.({
      tipo: interpretacao.tipo || 'despesa',
      valor: interpretacao.valor,
      descricao: interpretacao.descricao || '',
      data: interpretacao.data || undefined,
      categoriaId: interpretacao.categoriaId || undefined,
      categoriaNovaNome: interpretacao.categoriaNovaNome || undefined,
    });
  });
  setTimeout(() => frase.focus(), 60);
}
