// Sincronização de metas e cartões por orçamento (2026-12-27).
// Antes ficavam só no aparelho: cada membro via Saldo Livre/Fatura
// diferentes. Agora a lista mora no documento do orçamento no
// Firestore (campos metasSync/cartoesSync), que a regra fechada já
// protege: só membro lê, só membro edita (mexer em membros/dono
// continua só do dono). Não precisa publicar regra nova.
// localStorage vira cache/migração: na primeira abertura neste
// aparelho, o que era local sobe uma única vez, unido ao que já
// estiver na nuvem sem duplicar (mesmo id ou mesmo conteúdo).
// Depois disso a nuvem manda — apagar num aparelho apaga para todos,
// sem o cache velho de outro aparelho ressuscitar o item.

const emAndamento = new Map();

const texto = (v) => String(v ?? '').trim().toLowerCase();

export function chaveConteudoMeta(m) {
  return ['meta', texto(m?.nome), Number(m?.alvo) || 0,
    Number(m?.guardado) || 0, m?.prazo || ''].join('|');
}
export function chaveConteudoCartao(c) {
  return ['cartao', texto(c?.nome), Number(c?.limite) || 0,
    Number(c?.diaFechamento) || 0, Number(c?.diaVencimento) || 0].join('|');
}

// União sem duplicar: nuvem primeiro (manda), local só entra se não
// houver item com mesmo id nem mesmo conteúdo.
export function mesclarSemDuplicar(nuvem = [], local = [], chaveConteudo) {
  const saida = [];
  const ids = new Set();
  const conteudos = new Set();
  for (const item of [...(nuvem || []), ...(local || [])]) {
    if (!item || typeof item !== 'object') continue;
    const id = item.id ? String(item.id) : '';
    const conteudo = chaveConteudo ? chaveConteudo(item) : '';
    if (id && ids.has(id)) continue;
    if (conteudo && conteudos.has(conteudo)) continue;
    if (id) ids.add(id);
    if (conteudo) conteudos.add(conteudo);
    saida.push(item);
  }
  return saida;
}

function orcamentoAtual(budgetId) {
  const b = (typeof window !== 'undefined') ? window.appState?.currentBudget : null;
  return (b && String(b.id) === String(budgetId)) ? b : null;
}
function usuarioAtual() {
  return (typeof window !== 'undefined') ? window.appState?.currentUser : null;
}

// Leitura síncrona para as telas: nuvem (documento do orçamento já
// carregado/listening) quando presente; senão o cache local.
export function lerSincronizado(budgetId, campo, lerLocal) {
  const b = orcamentoAtual(budgetId);
  const local = lerLocal(budgetId) || [];
  if (b && Array.isArray(b[campo])) {
    // Nuvem vazia não apaga meta/cartão que ainda só existe neste
    // aparelho (migração pendente) — era a meta sumindo na troca.
    if (b[campo].length === 0 && local.length) return local.map((x) => ({ ...x }));
    return b[campo].map((x) => ({ ...x }));
  }
  return local;
}

async function gravarNaNuvem(budgetId, campo, lista) {
  const user = usuarioAtual();
  if (!budgetId || budgetId === 'padrao' || !user?.uid) return false;
  const [{ db }, fs] = await Promise.all([
    import('../../data/firebase/client.js'),
    import('firebase/firestore'),
  ]);
  const ref = fs.doc(db, 'budgets', String(budgetId));
  await fs.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Orçamento não encontrado.');
    tx.update(ref, {
      [campo]: lista,
      [`${campo}AtualizadoEm`]: new Date(),
      [`${campo}AtualizadoPor`]: user.uid,
      updatedAt: new Date(),
    });
  });
  return true;
}

// Escrita: cache local + estado otimista na hora; nuvem em seguida.
// Se a nuvem falhar (sem rede/regra), avisa e mantém o cache — a
// próxima gravação/migração tenta de novo, nada se perde calado.
export function salvarSincronizado(budgetId, campo, lista, salvarLocal) {
  const limpa = (Array.isArray(lista) ? lista : []).map((x) => ({ ...x }));
  salvarLocal(budgetId, limpa);
  const b = orcamentoAtual(budgetId);
  if (b) b[campo] = limpa;
  const chave = `${budgetId}:${campo}`;
  const anterior = emAndamento.get(chave) || Promise.resolve();
  const atual = anterior.catch(() => {}).then(async () => {
    try {
      const ok = await gravarNaNuvem(budgetId, campo, limpa);
      if (ok) marcarMigrado(budgetId, campo);
    } catch (e) {
      try {
        window.Snackbar?.show?.('Salvo neste aparelho; a sincronização com o orçamento falhou. Confira a conexão.', 'error');
        window.dispatchEvent(new CustomEvent('servo:sync-error', { detail: { budgetId, campo } }));
      } catch {}
    }
  });
  emAndamento.set(chave, atual);
  return limpa;
}

const chaveMigracao = (budgetId, campo) => `servo-sync-migrado-${campo}-${budgetId}`;
function jaMigrou(budgetId, campo) {
  try { return localStorage.getItem(chaveMigracao(budgetId, campo)) === '1'; } catch { return false; }
}
function marcarMigrado(budgetId, campo) {
  try { localStorage.setItem(chaveMigracao(budgetId, campo), '1'); } catch {}
}
export function limparMigracaoLocal(budgetId) {
  try {
    localStorage.removeItem(chaveMigracao(budgetId, 'metasSync'));
    localStorage.removeItem(chaveMigracao(budgetId, 'cartoesSync'));
  } catch {}
}

// Migração única do local para a nuvem, por aparelho e orçamento.
// Transação lê o estado atual da nuvem: se outro membro já migrou,
// une sem duplicar em vez de sobrescrever.
export async function migrarLocalParaNuvem(budgetId, campo, lerLocal, salvarLocal, chaveConteudo, normalizar) {
  const user = usuarioAtual();
  if (!budgetId || budgetId === 'padrao' || !user?.uid) return false;
  if (jaMigrou(budgetId, campo)) return false;
  const chave = `migracao:${budgetId}:${campo}`;
  if (emAndamento.has(chave)) return emAndamento.get(chave);
  const tarefa = (async () => {
    try {
      const local = (lerLocal(budgetId) || []).map((x) => normalizar ? normalizar(x) : x);
      const [{ db }, fs] = await Promise.all([
        import('../../data/firebase/client.js'),
        import('firebase/firestore'),
      ]);
      const ref = fs.doc(db, 'budgets', String(budgetId));
      let final = local;
      await fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Orçamento não encontrado.');
        const nuvem = snap.data()?.[campo];
        final = Array.isArray(nuvem)
          ? mesclarSemDuplicar(nuvem, local, chaveConteudo)
          : mesclarSemDuplicar([], local, chaveConteudo);
        tx.update(ref, {
          [campo]: final,
          [`${campo}AtualizadoEm`]: new Date(),
          [`${campo}AtualizadoPor`]: user.uid,
          updatedAt: new Date(),
        });
      });
      salvarLocal(budgetId, final);
      const b = orcamentoAtual(budgetId);
      if (b) b[campo] = final;
      marcarMigrado(budgetId, campo);
      try {
        window.dispatchEvent(new CustomEvent(
          campo === 'metasSync' ? 'servo:metas-updated' : 'servo:cartoes-updated'));
      } catch {}
      return true;
    } catch {
      return false; // tenta de novo na próxima abertura; local intacto
    } finally {
      emAndamento.delete(chave);
    }
  })();
  emAndamento.set(chave, tarefa);
  return tarefa;
}
