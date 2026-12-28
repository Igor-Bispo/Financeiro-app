import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  montarBackup,
  prepararRestauracao,
  executarRestauracao,
  textoPreviaRestauracao,
} from '../src/features/backup/restaurarBackup.js';
import { montarSnapshotBackup } from '../src/features/busca-metas/buscaMetas.js';
import { downloadBackup, restaurarBackupDeTexto } from '../src/features/backup/BackupService.js';

const CTX = { budgetId: 'orc-destino', uid: 'uid-restaurador', existentes: {} };

function backupCompleto() {
  return montarBackup({
    currentBudget: {
      id: 'orc-origem', nome: 'Casa', userId: 'dono-origem',
      usuariosPermitidos: ['dono-origem', 'outra-pessoa'],
      metasSync: [{ id: 'meta-1', nome: 'Viagem', alvo: 5000, guardado: 500, prazo: '2027-06-01' }],
      cartoesSync: [{ id: 'cartao-1', nome: 'Principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 }],
    },
    transactions: [{
      id: 'tx-1', descricao: 'Mercado', valor: 250.5, tipo: 'despesa',
      categoriaId: 'cat-1', data: '2026-12-20', formaPagamento: 'cartao-credito',
      cartaoId: 'cartao-1', recorrenteId: 'rec-1', recorrenteNome: 'Assinatura',
      userId: 'outra-pessoa', budgetId: 'orc-origem',
      createdAt: { seconds: 1766275200, nanoseconds: 0 },
    }],
    categories: [{ id: 'cat-1', nome: 'Alimentação', tipo: 'despesa', limite: 1000, userId: 'dono-origem', budgetId: 'orc-origem' }],
    recorrentes: [{
      id: 'rec-1', descricao: 'Assinatura', valor: 49.9, tipo: 'despesa',
      categoriaId: 'cat-1', diaLancamento: 10, ativa: true, userId: 'dono-origem',
    }],
  }, { agora: new Date('2026-12-27T12:00:00Z') });
}

describe('montarBackup (exportar)', () => {
  it('formato v2 com metas/cartões e sem membros, dono ou acesso', () => {
    const b = backupCompleto();
    expect(b.formato).toBe('servo-financas-backup');
    expect(b.versao).toBe(2);
    expect(b.orcamento).toEqual({ id: 'orc-origem', nome: 'Casa' });
    expect(b.metas).toHaveLength(1);
    expect(b.cartoes).toHaveLength(1);
    const bruto = JSON.stringify(b);
    expect(bruto).not.toContain('usuariosPermitidos');
    expect(bruto).not.toContain('dono-origem');
    expect(bruto).not.toContain('outra-pessoa');
    expect(b.transactions[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('snapshot automático é o mesmo formato, sem anexo embutido e sem budgets', () => {
    const snap = montarSnapshotBackup({
      currentBudget: { id: 'orc-1', nome: 'Casa', usuariosPermitidos: ['u1'] },
      transactions: [{ id: '1', descricao: 'Bits', anexoNome: 'nota.jpg', anexoDados: 'data:image/jpeg;base64,xxx' }],
      categories: [], recorrentes: [],
    }, new Date('2026-12-27T12:00:00Z'), {
      metas: [{ id: 'm1', nome: 'Reserva', alvo: 1000, guardado: 0, prazo: null }],
      cartoes: [],
    });
    expect(snap.automatico).toBe(true);
    expect(snap.budgets).toBeUndefined();
    expect(snap.metas).toHaveLength(1);
    expect(snap.transactions[0].anexoDados).toBeUndefined();
    expect(snap.transactions[0].anexoOmitidoNoBackupAutomatico).toBe(true);
  });
});

describe('prepararRestauracao (validar + prévia)', () => {
  it('restaura tudo no orçamento atual, remapeando referências', () => {
    const r = prepararRestauracao(backupCompleto(), CTX);
    expect(r.ok).toBe(true);
    expect(r.previa.totalNovos).toBe(5);
    const tx = r.plano.transactions[0];
    expect(tx.dados.budgetId).toBe('orc-destino');
    expect(tx.dados.userId).toBe('uid-restaurador');
    expect(tx.dados.categoriaId).toBe(r.plano.categories[0].id);
    expect(tx.dados.cartaoId).toBe(r.plano.cartoes[0].id);
    expect(tx.dados.recorrenteId).toBe(r.plano.recorrentes[0].id);
    expect(tx.dados.backupOrigemId).toBe('tx-1');
    expect(r.plano.metas[0].nome).toBe('Viagem');
  });

  it('formato antigo: budgets/membros ignorados, nada de dono importado', () => {
    const antigo = {
      transactions: [{ id: 't1', descricao: 'Salário', valor: 3000, tipo: 'receita', data: '2026-12-05', userId: 'dono-antigo', budgetId: 'orc-antigo' }],
      categories: [],
      budgets: [{ id: 'orc-antigo', nome: 'Antigo', userId: 'dono-antigo', criadoPor: 'dono-antigo', usuariosPermitidos: ['dono-antigo', 'invasor'] }],
      recorrentes: [],
    };
    const r = prepararRestauracao(antigo, CTX);
    expect(r.ok).toBe(true);
    expect(r.previa.orcamentosIgnorados).toBe(1);
    expect(r.plano.transactions[0].dados.budgetId).toBe('orc-destino');
    expect(r.plano.transactions[0].dados.userId).toBe('uid-restaurador');
    expect(JSON.stringify(r.plano)).not.toContain('invasor');
    expect(JSON.stringify(r.plano)).not.toContain('dono-antigo');
    expect(textoPreviaRestauracao(r, 'Atual')).toContain('nenhum orçamento novo é criado');
  });

  it('IDs determinísticos: mesmo plano duas vezes; outro orçamento, outros IDs', () => {
    const b = backupCompleto();
    const a1 = prepararRestauracao(b, CTX);
    const a2 = prepararRestauracao(b, CTX);
    expect(a1.plano.transactions[0].id).toBe(a2.plano.transactions[0].id);
    const outro = prepararRestauracao(b, { ...CTX, budgetId: 'orc-outro' });
    expect(outro.plano.transactions[0].id).not.toBe(a1.plano.transactions[0].id);
  });

  it('restaurar de novo não duplica (round-trip com o que já entrou)', async () => {
    const b = backupCompleto();
    const primeiro = prepararRestauracao(b, CTX);
    const gravados = { colecoes: {}, metas: null, cartoes: null };
    const resultado = await executarRestauracao(primeiro.plano, {
      gravarColecao: async (nome, itens) => { gravados.colecoes[nome] = itens; },
      salvarMetas: async (metas) => { gravados.metas = metas; },
      salvarCartoes: async (cartoes) => { gravados.cartoes = cartoes; },
    });
    expect(resultado.ok).toBe(true);
    expect(resultado.gravados).toEqual({
      categories: 1, recorrentes: 1, transactions: 1, metas: 1, cartoes: 1,
    });
    const existentes = {
      transactions: gravados.colecoes.transactions.map((i) => ({ id: i.id, ...i.dados })),
      categories: gravados.colecoes.categories.map((i) => ({ id: i.id, ...i.dados })),
      recorrentes: gravados.colecoes.recorrentes.map((i) => ({ id: i.id, ...i.dados })),
      metas: gravados.metas,
      cartoes: gravados.cartoes,
    };
    const segundo = prepararRestauracao(b, { ...CTX, existentes });
    expect(segundo.previa.totalNovos).toBe(0);
    expect(segundo.previa.transactions.duplicados).toBe(1);
    expect(segundo.previa.metas.duplicados).toBe(1);
    expect(segundo.previa.cartoes.duplicados).toBe(1);
  });

  it('mesmo orçamento: ID já existente é duplicado; categoria/cartão/meta iguais reaproveitam', () => {
    const b = backupCompleto();
    const r = prepararRestauracao(b, {
      budgetId: 'orc-origem', uid: 'uid-restaurador',
      existentes: {
        transactions: [{ id: 'tx-1', descricao: 'Mercado', valor: 250.5, tipo: 'despesa', data: '2026-12-20' }],
        categories: [{ id: 'cat-existente', nome: 'alimentacao', tipo: 'despesa' }],
        recorrentes: [],
        metas: [{ id: 'meta-x', nome: 'Viagem', alvo: 5000, guardado: 500, prazo: '2027-06-01' }],
        cartoes: [{ id: 'cartao-x', nome: 'Principal', limite: 3000, diaFechamento: 25, diaVencimento: 5 }],
      },
    });
    expect(r.previa.transactions.duplicados).toBe(1);
    expect(r.previa.categories.duplicados).toBe(1);
    expect(r.previa.metas.duplicados).toBe(1);
    expect(r.previa.cartoes.duplicados).toBe(1);
    // Recorrente nova aponta para a categoria que já existia.
    expect(r.plano.recorrentes[0].dados.categoriaId).toBe('cat-existente');
  });

  it('compra igual com outro ID não é duplicada; mesmo arquivo repetido é', () => {
    const tx = { descricao: 'Café', valor: 10, tipo: 'despesa', data: '2026-12-20' };
    const r = prepararRestauracao({
      transactions: [{ ...tx, id: 'a' }, { ...tx, id: 'b' }, { ...tx, id: 'a' }],
      categories: [], recorrentes: [],
    }, CTX);
    expect(r.previa.transactions.novos).toBe(2);
    expect(r.previa.transactions.duplicados).toBe(1);
  });

  it('inválidos ficam de fora e são contados; referências desconhecidas viram null', () => {
    const r = prepararRestauracao({
      transactions: [
        { id: 'ok', descricao: 'Válida', valor: '1.234,56', tipo: 'despesa', data: '20/12/2026', categoriaId: 'sumiu', cartaoId: 'sumiu', recorrenteId: 'sumiu', formaPagamento: 'cartao-credito' },
        { id: 'sem-descricao', descricao: '  ', valor: 10, tipo: 'despesa', data: '2026-12-20' },
        { id: 'valor-zero', descricao: 'Zero', valor: 0, tipo: 'despesa', data: '2026-12-20' },
        { id: 'data-ruim', descricao: 'Data', valor: 10, tipo: 'despesa', data: '2026-02-31' },
        { id: 'tipo-ruim', descricao: 'Tipo', valor: 10, tipo: 'outro', data: '2026-12-20' },
      ],
      categories: [{ id: 'c1', nome: 'Sem tipo' }],
      recorrentes: [{ id: 'r1', descricao: 'Rec', valor: -10, dataInicio: '2026-01-05' }],
      metas: [{ id: 'm1', nome: 'Meta', alvo: 0 }],
      cartoes: [{ id: 'k1', nome: 'Cartão', limite: 100, diaFechamento: 32, diaVencimento: 5 }],
    }, CTX);
    expect(r.ok).toBe(true);
    expect(r.previa.transactions).toMatchObject({ novos: 1, invalidos: 4 });
    expect(r.previa.categories.invalidos).toBe(1);
    expect(r.previa.metas.invalidos).toBe(1);
    expect(r.previa.cartoes.invalidos).toBe(1);
    const tx = r.plano.transactions[0].dados;
    expect(tx.valor).toBe(1234.56);
    expect(tx.data).toBe('2026-12-20');
    expect(tx.categoriaId).toBeNull();
    expect(tx.cartaoId).toBeNull();
    expect(tx.recorrenteId).toBeNull();
    // Recorrente com valor negativo e sem tipo entra como despesa positiva.
    expect(r.plano.recorrentes[0].dados).toMatchObject({ tipo: 'despesa', valor: 10, diaLancamento: 5 });
  });

  it('anexo válido entra; anexo gigante ou estranho é descartado sem derrubar o lançamento', () => {
    const r = prepararRestauracao({
      transactions: [
        { id: 'a', descricao: 'Com nota', valor: 10, tipo: 'despesa', data: '2026-12-20', anexoNome: 'nota.jpg', anexoDados: 'data:image/jpeg;base64,abc' },
        { id: 'b', descricao: 'Anexo gigante', valor: 10, tipo: 'despesa', data: '2026-12-20', anexoDados: `data:image/jpeg;base64,${'x'.repeat(800000)}` },
        { id: 'c', descricao: 'Anexo estranho', valor: 10, tipo: 'despesa', data: '2026-12-20', anexoDados: 'javascript:alert(1)' },
      ],
      categories: [], recorrentes: [],
    }, CTX);
    expect(r.previa.transactions.novos).toBe(3);
    expect(r.previa.anexosDescartados).toBe(2);
    expect(r.plano.transactions[0].dados.anexoDados).toContain('data:image/jpeg');
    expect(r.plano.transactions[1].dados.anexoDados).toBeUndefined();
    expect(r.plano.transactions[2].dados.anexoDados).toBeUndefined();
  });

  it('parcelas do mesmo grupo continuam juntas, com grupo remapeado', () => {
    const parcela = (id, atual) => ({
      id, descricao: `TV (${atual}/3)`, valor: 100, tipo: 'despesa', data: '2026-12-20',
      parcelaAtual: atual, parcelasTotal: 3, parcelaGrupoId: 'grupo-origem',
      formaPagamento: 'cartao-credito',
    });
    const r = prepararRestauracao({
      transactions: [parcela('p1', 1), parcela('p2', 2)], categories: [], recorrentes: [],
    }, CTX);
    const grupos = r.plano.transactions.map((t) => t.dados.parcelaGrupoId);
    expect(grupos[0]).toBeTruthy();
    expect(grupos[0]).toBe(grupos[1]);
    expect(grupos[0]).not.toBe('grupo-origem');
  });

  it('arquivo errado, versão nova ou sem orçamento: recusa sem plano', () => {
    expect(prepararRestauracao(null, CTX).ok).toBe(false);
    expect(prepararRestauracao({ formato: 'outro-app', transactions: [] }, CTX).ok).toBe(false);
    expect(prepararRestauracao({ formato: 'servo-financas-backup', versao: 99, transactions: [] }, CTX).ok).toBe(false);
    expect(prepararRestauracao({ foo: 1 }, CTX).ok).toBe(false);
    expect(prepararRestauracao(backupCompleto(), { budgetId: '', uid: '' }).ok).toBe(false);
    expect(prepararRestauracao({ transactions: 'não-é-lista' }, CTX).ok).toBe(false);
  });

  it('prévia mostra contagens e as garantias de segurança', () => {
    const texto = textoPreviaRestauracao(prepararRestauracao(backupCompleto(), CTX), 'Casa');
    expect(texto).toContain('Lançamentos: 1 novo(s)');
    expect(texto).toContain('Metas: 1 novo(s)');
    expect(texto).toContain('Cartões: 1 novo(s)');
    expect(texto).toContain('Nada é apagado nem sobrescrito');
    expect(texto).toContain('Membros e dono de outro orçamento não são importados');
    expect(texto).toContain('veio de outro orçamento');
  });
});

describe('executarRestauracao', () => {
  it('para no primeiro erro e reporta o que já gravou (continuar não duplica)', async () => {
    const { plano } = prepararRestauracao(backupCompleto(), CTX);
    const chamadas = [];
    const r = await executarRestauracao(plano, {
      gravarColecao: async (nome) => {
        chamadas.push(nome);
        if (nome === 'transactions') throw new Error('sem rede');
      },
      salvarMetas: async () => { chamadas.push('metas'); },
      salvarCartoes: async () => { chamadas.push('cartoes'); },
    });
    expect(r.ok).toBe(false);
    expect(r.etapaQueFalhou).toBe('transactions');
    expect(r.gravados.categories).toBe(1);
    expect(r.gravados.transactions).toBe(0);
    expect(chamadas).toEqual(['categories', 'recorrentes', 'transactions']);
  });
});

describe('fluxo real (BackupService)', () => {
  it('downloadBackup baixa o formato v2 com metas/cartões, sem membros', async () => {
    window.appState = {
      currentUser: { uid: 'uid-1' },
      currentBudget: {
        id: 'orc-1', nome: 'Casa', userId: 'uid-1', usuariosPermitidos: ['uid-1', 'uid-2'],
        metasSync: [{ id: 'm1', nome: 'Reserva', alvo: 1000, guardado: 0, prazo: null }],
        cartoesSync: [{ id: 'k1', nome: 'Principal', limite: 2000, diaFechamento: 10, diaVencimento: 20 }],
      },
      transactions: [{ id: 't1', descricao: 'Mercado', valor: 100, tipo: 'despesa', data: '2026-12-20', userId: 'uid-2', budgetId: 'orc-1' }],
      categories: [], recorrentes: [],
    };
    let blobBaixado = null;
    URL.createObjectURL = (blob) => { blobBaixado = blob; return 'blob:teste'; };
    URL.revokeObjectURL = () => {};
    await downloadBackup();
    const textoBlob = await new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(leitor.result);
      leitor.onerror = reject;
      leitor.readAsText(blobBaixado);
    });
    const data = JSON.parse(textoBlob);
    expect(data.formato).toBe('servo-financas-backup');
    expect(data.metas).toHaveLength(1);
    expect(data.cartoes).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('usuariosPermitidos');
    expect(JSON.stringify(data)).not.toContain('uid-2');
  });

  it('restaurar recusa JSON inválido e falta de orçamento sem gravar nada', async () => {
    window.appState = { currentUser: { uid: 'uid-1' }, currentBudget: { id: 'orc-1', nome: 'Casa' } };
    expect((await restaurarBackupDeTexto('{não é json')).motivo).toBe('json-invalido');
    window.appState = { currentUser: null, currentBudget: null };
    expect((await restaurarBackupDeTexto('{"transactions":[]}')).motivo).toBe('sem-orcamento');
  });
});

describe('UI e fluxo real', () => {
  const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
  const servico = fs.readFileSync('src/features/backup/BackupService.js', 'utf8');

  it('Configurações tem baixar, restaurar arquivo e restaurar automático', () => {
    expect(settings).toContain('btn-backup-baixar');
    expect(settings).toContain('btn-backup-restaurar');
    expect(settings).toContain('btn-backup-auto-restaurar');
    expect(settings).toContain('sem importar membros ou dono de outro orçamento');
  });

  it('fluxo pede confirmação com prévia antes de gravar e confere membro na nuvem', () => {
    expect(servico).toContain('showConfirmationModal');
    expect(servico).toContain('Restaurar agora');
    expect(servico).toContain('textoPreviaRestauracao');
    expect(servico).toContain('usuariosPermitidos.includes(uid)');
    expect(servico).toContain('metasSync');
    expect(servico).toContain('cartoesSync');
  });

  it('modal Exportar liga todos os globais e oferece restaurar', () => {
    expect(servico).toContain('window.downloadBackup = downloadBackup');
    expect(servico).toContain('window.restoreBackup = restoreBackup');
    expect(servico).toContain('Restaurar backup JSON');
  });
});
