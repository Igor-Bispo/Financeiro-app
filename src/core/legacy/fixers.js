// Correções legadas de dados sem budgetId.
//
// Na Fase 0 estas rotinas foram desativadas: elas consultavam por userId
// em transações/categorias/recorrentes, consulta que a regra fechada nega
// (não prova acesso a cada orçamento), e rodavam automaticamente no login.
// Dados antigos sem budgetId precisam de inventário/backup e migração
// assistida antes de publicar a regra; não atribuir orçamento no escuro.

const MSG = 'Dados antigos sem orçamento precisam de migração assistida com backup antes da regra fechada. Nada foi alterado.';

function resultado(options = {}) {
  if (!options.silent && typeof window !== 'undefined' && window.Snackbar) {
    window.Snackbar({ message: MSG, type: 'info' });
  }
  return { corrigidas: 0, tx: 0, rec: 0, categorias: 0, transacoes: 0, recorrentes: 0, desativado: true };
}

export async function corrigirCategoriasSemBudget(options = {}) { return resultado(options); }
export async function corrigirTransacoesSemBudget(options = {}) { return resultado(options); }
export async function corrigirRecorrentesSemBudget(options = {}) { return resultado(options); }
export async function corrigirTudoSemBudget(options = {}) { return resultado(options); }
export async function migrarOrfaosPorCategoria(options = {}) { return resultado(options); }
export async function corrigirOrfaosDoOrcamento(options = {}) { return resultado(options); }

if (typeof window !== 'undefined') {
  window.corrigirCategoriasSemBudget = (opts) => corrigirCategoriasSemBudget(opts);
  window.corrigirTransacoesSemBudget = (opts) => corrigirTransacoesSemBudget(opts);
  window.corrigirRecorrentesSemBudget = (opts) => corrigirRecorrentesSemBudget(opts);
  window.corrigirTudoSemBudget = (opts) => corrigirTudoSemBudget(opts);
  window.migrarOrfaosPorCategoria = (opts) => migrarOrfaosPorCategoria(opts);
  window.corrigirOrfaosDoOrcamento = (opts) => corrigirOrfaosDoOrcamento(opts);
}
