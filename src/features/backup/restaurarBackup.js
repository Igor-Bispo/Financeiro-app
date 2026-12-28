// Backup com restauração segura (2026-12-27).
//
// Formato novo (versão 2): lançamentos, categorias, recorrentes, metas
// e cartões do orçamento ATUAL — sem membros, sem dono, sem convites.
// O formato antigo ({transactions, categories, budgets, recorrentes},
// inclusive o snapshot automático diário) continua sendo aceito na
// restauração, mas a lista `budgets` dele é IGNORADA: restaurar nunca
// cria orçamento, nunca importa membro/dono de outro orçamento e
// nunca mexe em quem já participa do orçamento atual. Tudo entra no
// orçamento aberto, como lançamento de quem restaurou.
//
// Não duplicar: cada item restaurado ganha ID determinístico
// (orçamento + coleção + ID de origem, ou conteúdo quando não há ID).
// Restaurar o mesmo arquivo duas vezes — ou continuar uma restauração
// que falhou no meio — reconhece o que já entrou e pula. Categoria,
// recorrente, meta e cartão iguais aos que já existem também são
// reconhecidos pelo conteúdo e reaproveitados (os lançamentos apontam
// para o que já existe). Lançamento igual pelo conteúdo NÃO é pulado:
// duas compras iguais no mesmo dia são legítimas; só o mesmo ID (ou o
// mesmo importFitId com mesma data/valor) conta como duplicado.
//
// Este módulo é puro (sem DOM, sem Firebase): quem grava é injetado em
// executarRestauracao, o que permite testar validação, prévia e
// dedupe sem tocar na nuvem. A gravação real (BackupService) confere
// de novo, na nuvem, que quem restaura é membro do orçamento atual e
// relê o que já existe antes de gravar.

export const FORMATO_BACKUP = 'servo-financas-backup';
export const VERSAO_BACKUP = 2;
// Arquivo maior que isso não é backup nosso (anexo embutido incluso).
export const LIMITE_BYTES_BACKUP = 25 * 1024 * 1024;
const LIMITE_ITENS_POR_COLECAO = 20000;
// Firestore limita o documento a ~1 MiB: anexo maior que isso é
// descartado na restauração (o lançamento entra sem o anexo).
const LIMITE_ANEXO_CHARS = 700000;

const FORMAS_PAGAMENTO = new Set([
  'pix', 'dinheiro', 'cartao-debito', 'cartao-credito', 'boleto', 'transferencia',
]);

// ---------- utilidades ----------

const texto = (v, max = 300) => String(v ?? '').trim().slice(0, max);

function normalizarNome(v) {
  return String(v ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase().replace(/\s+/g, ' ');
}

// Valor em número, aceitando "1.234,56" e "1234.56".
export function parseValorBackup(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(/[R$\s]/g, '');
  if (!s) return NaN;
  const n = s.includes(',')
    ? Number(s.replace(/\./g, '').replace(',', '.'))
    : Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const arredondar = (n) => Math.round(n * 100) / 100;

function dataValida(ano, mes, dia) {
  if (!(ano >= 1900 && ano <= 2200 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31)) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Qualquer data que o app/backup já produziu -> 'AAAA-MM-DD' ou null.
// String ISO é dia de calendário (sem fuso); Timestamp do Firestore
// serializado ({seconds}) e epoch viram o dia em horário local.
export function normalizarDataBackup(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string') {
    const s = v.trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return dataValida(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return dataValida(+m[3], +m[2], +m[1]);
    const d = new Date(s);
    return isNaN(d) ? null : dataValida(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  const d = v?.toDate ? v.toDate()
    : (typeof v === 'object' && Number.isFinite(v.seconds) ? new Date(v.seconds * 1000)
      : v instanceof Date ? v
        : typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : null);
  if (!d || isNaN(d)) return null;
  return dataValida(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// Instante (createdAt/updatedAt) -> ISO, ou null.
function normalizarInstante(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string') {
    const d = new Date(v);
    if (!isNaN(d)) return d.toISOString();
    const dia = normalizarDataBackup(v);
    return dia ? `${dia}T12:00:00.000Z` : null;
  }
  const d = v?.toDate ? v.toDate()
    : (typeof v === 'object' && Number.isFinite(v.seconds)
      ? new Date(v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6))
      : v instanceof Date ? v
        : typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : null);
  return d && !isNaN(d) ? d.toISOString() : null;
}

// Hash estável (cyrb53 em duas sementes) para ID determinístico.
// Não é criptografia: é só endereço repetível do mesmo item.
function hashEstavel(str, semente = 0) {
  let h1 = 0xdeadbeef ^ semente;
  let h2 = 0x41c6ce57 ^ semente;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}

export function idDeterministicoBackup(colecao, budgetId, chave) {
  const base = `${colecao}|${budgetId}|${chave}`;
  return `bkp-${colecao}-${hashEstavel(base, 1)}${hashEstavel(base, 2)}`;
}

const idOrigemDe = (item) => {
  const id = item?.id;
  return (typeof id === 'string' && id.trim()) || typeof id === 'number'
    ? String(id).trim().slice(0, 200) : '';
};

// ---------- montar o backup (exportar) ----------

// Tira do item o que é de acesso/identidade: o arquivo não carrega
// membro, dono nem orçamento de origem item a item.
function limparParaExportar(item, { semAnexos = false } = {}) {
  if (!item || typeof item !== 'object') return item;
  const {
    userId, budgetId, usuariosPermitidos, criadoPor,
    convidadosPendentes, convitesEmailsLower, isOwner,
    anexoDados, ...resto
  } = item;
  const saida = { ...resto };
  if (anexoDados && !semAnexos) saida.anexoDados = anexoDados;
  if (anexoDados && semAnexos) saida.anexoOmitidoNoBackupAutomatico = true;
  // Timestamp do Firestore vira ISO para o arquivo ser legível e
  // restaurável em qualquer aparelho.
  for (const campo of ['createdAt', 'updatedAt']) {
    if (saida[campo] != null) {
      const iso = normalizarInstante(saida[campo]);
      if (iso) saida[campo] = iso; else delete saida[campo];
    }
  }
  return saida;
}

/**
 * Monta o objeto do backup a partir do estado do app.
 * estado: { transactions, categories, recorrentes, currentBudget }
 * opcoes: { agora, metas, cartoes, semAnexos, automatico }
 * Metas/cartões: opcoes tem prioridade; senão lê metasSync/cartoesSync
 * do orçamento atual (onde eles já moram sincronizados).
 */
export function montarBackup(estado = {}, opcoes = {}) {
  const agora = opcoes.agora instanceof Date ? opcoes.agora : new Date();
  const orcamento = estado.currentBudget || {};
  const metas = opcoes.metas ?? orcamento.metasSync ?? [];
  const cartoes = opcoes.cartoes ?? orcamento.cartoesSync ?? [];
  const limpar = (lista) => (Array.isArray(lista) ? lista : [])
    .map((item) => limparParaExportar(item, opcoes));
  return {
    formato: FORMATO_BACKUP,
    versao: VERSAO_BACKUP,
    ...(opcoes.automatico ? { automatico: true } : {}),
    geradoEm: agora.toISOString(),
    // Só id+nome, para a prévia dizer de onde veio. Membro/dono nunca.
    orcamento: orcamento.id
      ? { id: String(orcamento.id), nome: texto(orcamento.nome, 120) }
      : null,
    transactions: limpar(estado.transactions),
    categories: limpar(estado.categories),
    recorrentes: limpar(estado.recorrentes),
    metas: limpar(metas),
    cartoes: limpar(cartoes),
  };
}

// ---------- preparar a restauração (validar + prévia + plano) ----------

function tipoValido(v, valor) {
  const t = normalizarNome(v);
  if (t === 'receita' || t === 'income') return 'receita';
  if (t === 'despesa' || t === 'expense') return 'despesa';
  if (Number.isFinite(valor) && valor < 0) return 'despesa';
  return null;
}

const inteiroEntre = (v, min, max) => {
  const n = Math.round(Number(v));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

function chaveConteudoMeta(m) {
  return ['meta', normalizarNome(m?.nome), arredondar(parseValorBackup(m?.alvo) || 0),
    arredondar(parseValorBackup(m?.guardado) || 0), normalizarDataBackup(m?.prazo) || ''].join('|');
}
function chaveConteudoCartao(c) {
  return ['cartao', normalizarNome(c?.nome), arredondar(parseValorBackup(c?.limite) || 0),
    inteiroEntre(c?.diaFechamento, 1, 31) || 0, inteiroEntre(c?.diaVencimento, 1, 31) || 0].join('|');
}

/**
 * Valida o backup e monta o plano de restauração para o orçamento
 * atual, sem gravar nada. Retorna:
 * { ok, erros, previa, plano, origem }
 * previa: contagens por tipo { noArquivo, novos, duplicados, invalidos }
 * plano: itens prontos para gravar (IDs determinísticos, referências
 * remapeadas, budgetId/userId do destino) + metas/cartoes novos.
 */
export function prepararRestauracao(bruto, contexto = {}) {
  const erros = [];
  const budgetId = texto(contexto.budgetId, 200);
  const uid = texto(contexto.uid, 200);
  const agoraISO = normalizarInstante(contexto.agora) || new Date().toISOString();
  const existentes = contexto.existentes || {};

  const previa = {
    transactions: { noArquivo: 0, novos: 0, duplicados: 0, invalidos: 0 },
    categories: { noArquivo: 0, novos: 0, duplicados: 0, invalidos: 0 },
    recorrentes: { noArquivo: 0, novos: 0, duplicados: 0, invalidos: 0 },
    metas: { noArquivo: 0, novos: 0, duplicados: 0, invalidos: 0 },
    cartoes: { noArquivo: 0, novos: 0, duplicados: 0, invalidos: 0 },
    orcamentosIgnorados: 0,
    anexosDescartados: 0,
    totalNovos: 0,
  };
  const plano = {
    budgetId, uid,
    categories: [], recorrentes: [], transactions: [],
    metas: [], cartoes: [],
  };
  const origem = { orcamentoId: null, orcamentoNome: '', geradoEm: null, automatico: false };

  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    return { ok: false, erros: ['O arquivo não é um backup do Servo Finanças (conteúdo inesperado).'], previa, plano, origem };
  }
  if (bruto.formato && bruto.formato !== FORMATO_BACKUP) {
    erros.push('O arquivo é de outro formato e não pode ser restaurado aqui.');
  }
  if (Number(bruto.versao) > VERSAO_BACKUP) {
    erros.push('Este backup foi feito por uma versão mais nova do app. Atualize o Servo Finanças e tente de novo.');
  }
  if (!budgetId || !uid) {
    erros.push('Entre na sua conta e abra um orçamento antes de restaurar.');
  }

  const colecoes = ['transactions', 'categories', 'recorrentes', 'metas', 'cartoes'];
  const listas = {};
  let algumaLista = false;
  for (const nome of colecoes) {
    if (bruto[nome] == null) { listas[nome] = []; continue; }
    if (!Array.isArray(bruto[nome])) {
      erros.push(`A lista "${nome}" do backup está corrompida.`);
      listas[nome] = [];
      continue;
    }
    algumaLista = true;
    if (bruto[nome].length > LIMITE_ITENS_POR_COLECAO) {
      erros.push(`O backup tem itens demais em "${nome}" para restaurar com segurança.`);
    }
    listas[nome] = bruto[nome];
    previa[nome].noArquivo = bruto[nome].length;
  }
  if (!algumaLista) {
    erros.push('O arquivo não tem lançamentos, categorias, recorrentes, metas nem cartões para restaurar.');
  }
  // Orçamentos do formato antigo: contados para a prévia avisar, nunca importados.
  if (Array.isArray(bruto.budgets)) previa.orcamentosIgnorados = bruto.budgets.length;
  origem.orcamentoId = bruto.orcamento?.id ? String(bruto.orcamento.id)
    : (Array.isArray(bruto.budgets) && bruto.budgets[0]?.id ? String(bruto.budgets[0].id) : null);
  origem.orcamentoNome = texto(bruto.orcamento?.nome, 120);
  origem.geradoEm = normalizarInstante(bruto.geradoEm);
  origem.automatico = bruto.automatico === true;

  if (erros.length) return { ok: false, erros, previa, plano, origem };

  const listaExistente = (nome) => (Array.isArray(existentes[nome]) ? existentes[nome] : []);
  // IDs já no orçamento destino + IDs de origem já restaurados antes.
  const idsExistentes = {};
  const origensExistentes = {};
  for (const nome of colecoes) {
    idsExistentes[nome] = new Set();
    origensExistentes[nome] = new Set();
    for (const item of listaExistente(nome)) {
      if (item?.id != null) idsExistentes[nome].add(String(item.id));
      if (item?.backupOrigemId) origensExistentes[nome].add(String(item.backupOrigemId));
    }
  }
  const jaExiste = (colecao, idOrigem, idNovo) =>
    idsExistentes[colecao].has(idNovo) ||
    (idOrigem && (idsExistentes[colecao].has(idOrigem) || origensExistentes[colecao].has(idOrigem)));

  // --- categorias (primeiro: lançamentos/recorrentes apontam para elas)
  const mapaCategorias = new Map(); // idOrigem -> id no destino
  const categoriaPorConteudo = new Map();
  for (const c of listaExistente('categories')) {
    if (c?.id != null) {
      categoriaPorConteudo.set(`${normalizarNome(c.nome)}|${tipoValido(c.tipo) || ''}`, String(c.id));
    }
  }
  const vistosCategoria = new Set();
  for (const item of listas.categories) {
    const nome = texto(item?.nome, 120);
    const tipo = tipoValido(item?.tipo);
    if (!nome || !tipo) { previa.categories.invalidos++; continue; }
    const idOrigem = idOrigemDe(item);
    const conteudo = `${normalizarNome(nome)}|${tipo}`;
    const idNovo = idDeterministicoBackup('categories', budgetId, idOrigem || conteudo);
    if (vistosCategoria.has(idNovo) || (idOrigem && vistosCategoria.has(`origem:${idOrigem}`))) {
      previa.categories.duplicados++; continue;
    }
    vistosCategoria.add(idNovo);
    if (idOrigem) vistosCategoria.add(`origem:${idOrigem}`);
    const existentePorConteudo = categoriaPorConteudo.get(conteudo);
    if (jaExiste('categories', idOrigem, idNovo) || existentePorConteudo) {
      previa.categories.duplicados++;
      const destino = existentePorConteudo
        || (idsExistentes.categories.has(idOrigem) ? idOrigem : idNovo);
      if (idOrigem) mapaCategorias.set(idOrigem, destino);
      continue;
    }
    const limite = parseValorBackup(item.limite);
    const dados = {
      nome, tipo,
      limite: Number.isFinite(limite) && limite > 0 ? arredondar(limite) : null,
      budgetId, userId: uid,
      backupOrigemId: idOrigem || null,
      createdAt: normalizarInstante(item.createdAt) || agoraISO,
      updatedAt: agoraISO,
    };
    if (texto(item.cor, 30)) dados.cor = texto(item.cor, 30);
    if (texto(item.icone, 30)) dados.icone = texto(item.icone, 30);
    plano.categories.push({ id: idNovo, dados });
    categoriaPorConteudo.set(conteudo, idNovo);
    if (idOrigem) mapaCategorias.set(idOrigem, idNovo);
    previa.categories.novos++;
  }
  const mapearCategoria = (categoriaId) => {
    if (!categoriaId) return null;
    const chave = String(categoriaId);
    if (mapaCategorias.has(chave)) return mapaCategorias.get(chave);
    // Categoria que já estava no destino (backup do mesmo orçamento).
    if (idsExistentes.categories.has(chave)) return chave;
    return null; // desconhecida: lançamento entra sem categoria
  };

  // --- cartões (antes dos lançamentos, para remapear cartaoId)
  const mapaCartoes = new Map();
  const cartaoPorConteudo = new Map();
  for (const c of listaExistente('cartoes')) {
    if (c?.id != null) cartaoPorConteudo.set(chaveConteudoCartao(c), String(c.id));
  }
  const vistosCartao = new Set();
  for (const item of listas.cartoes) {
    const nome = texto(item?.nome, 120);
    const limite = parseValorBackup(item?.limite);
    const diaFechamento = inteiroEntre(item?.diaFechamento, 1, 31);
    const diaVencimento = inteiroEntre(item?.diaVencimento, 1, 31);
    if (!nome || !(limite > 0) || !diaFechamento || !diaVencimento) {
      previa.cartoes.invalidos++; continue;
    }
    const limpo = { nome, limite: arredondar(limite), diaFechamento, diaVencimento };
    const idOrigem = idOrigemDe(item);
    const conteudo = chaveConteudoCartao(limpo);
    const idNovo = idDeterministicoBackup('cartoes', budgetId, idOrigem || conteudo);
    if (vistosCartao.has(idNovo) || (idOrigem && vistosCartao.has(`origem:${idOrigem}`))) {
      previa.cartoes.duplicados++; continue;
    }
    vistosCartao.add(idNovo);
    if (idOrigem) vistosCartao.add(`origem:${idOrigem}`);
    const existentePorConteudo = cartaoPorConteudo.get(conteudo);
    if (jaExiste('cartoes', idOrigem, idNovo) || existentePorConteudo) {
      previa.cartoes.duplicados++;
      const destino = existentePorConteudo
        || (idsExistentes.cartoes.has(idOrigem) ? idOrigem : idNovo);
      if (idOrigem) mapaCartoes.set(idOrigem, destino);
      continue;
    }
    plano.cartoes.push({ id: idNovo, ...limpo });
    cartaoPorConteudo.set(conteudo, idNovo);
    if (idOrigem) mapaCartoes.set(idOrigem, idNovo);
    previa.cartoes.novos++;
  }
  const mapearCartao = (cartaoId) => {
    if (!cartaoId) return null;
    const chave = String(cartaoId);
    if (mapaCartoes.has(chave)) return mapaCartoes.get(chave);
    if (idsExistentes.cartoes.has(chave)) return chave;
    return null;
  };

  // --- metas
  const metaPorConteudo = new Set(listaExistente('metas').map(chaveConteudoMeta));
  const vistosMeta = new Set();
  for (const item of listas.metas) {
    const nome = texto(item?.nome, 120);
    const alvo = parseValorBackup(item?.alvo);
    const guardado = parseValorBackup(item?.guardado);
    if (!nome || !(alvo > 0) || (Number.isFinite(guardado) && guardado < 0)) {
      previa.metas.invalidos++; continue;
    }
    const limpa = {
      nome,
      alvo: arredondar(alvo),
      guardado: arredondar(Math.max(0, Number.isFinite(guardado) ? guardado : 0)),
      prazo: normalizarDataBackup(item.prazo),
    };
    const idOrigem = idOrigemDe(item);
    const conteudo = chaveConteudoMeta(limpa);
    const idNovo = idDeterministicoBackup('metas', budgetId, idOrigem || conteudo);
    if (vistosMeta.has(idNovo) || (idOrigem && vistosMeta.has(`origem:${idOrigem}`))) {
      previa.metas.duplicados++; continue;
    }
    vistosMeta.add(idNovo);
    if (idOrigem) vistosMeta.add(`origem:${idOrigem}`);
    if (jaExiste('metas', idOrigem, idNovo) || metaPorConteudo.has(conteudo)) {
      previa.metas.duplicados++; continue;
    }
    plano.metas.push({ id: idNovo, ...limpa });
    metaPorConteudo.add(conteudo);
    previa.metas.novos++;
  }

  // --- recorrentes
  const mapaRecorrentes = new Map();
  const chaveRecorrente = (r) => [
    normalizarNome(r?.descricao), tipoValido(r?.tipo, parseValorBackup(r?.valor)) || '',
    arredondar(Math.abs(parseValorBackup(r?.valor) || 0)),
    inteiroEntre(r?.diaLancamento, 1, 31) || normalizarDataBackup(r?.dataInicio) || '',
  ].join('|');
  const recorrentePorConteudo = new Map();
  for (const r of listaExistente('recorrentes')) {
    if (r?.id != null) recorrentePorConteudo.set(chaveRecorrente(r), String(r.id));
  }
  const vistosRecorrente = new Set();
  for (const item of listas.recorrentes) {
    const descricao = texto(item?.descricao || item?.nome, 300);
    const valorBruto = parseValorBackup(item?.valor);
    const tipo = tipoValido(item?.tipo, valorBruto);
    if (!descricao || !tipo || !(Math.abs(valorBruto) > 0)) {
      previa.recorrentes.invalidos++; continue;
    }
    const idOrigem = idOrigemDe(item);
    const conteudo = chaveRecorrente(item);
    const idNovo = idDeterministicoBackup('recorrentes', budgetId, idOrigem || conteudo);
    if (vistosRecorrente.has(idNovo) || (idOrigem && vistosRecorrente.has(`origem:${idOrigem}`))) {
      previa.recorrentes.duplicados++; continue;
    }
    vistosRecorrente.add(idNovo);
    if (idOrigem) vistosRecorrente.add(`origem:${idOrigem}`);
    const existentePorConteudo = recorrentePorConteudo.get(conteudo);
    if (jaExiste('recorrentes', idOrigem, idNovo) || existentePorConteudo) {
      previa.recorrentes.duplicados++;
      const destino = existentePorConteudo
        || (idsExistentes.recorrentes.has(idOrigem) ? idOrigem : idNovo);
      if (idOrigem) mapaRecorrentes.set(idOrigem, destino);
      continue;
    }
    const dados = {
      descricao,
      valor: arredondar(Math.abs(valorBruto)),
      tipo,
      categoriaId: mapearCategoria(item.categoriaId),
      ativa: item.ativa !== false,
      diaLancamento: inteiroEntre(item.diaLancamento, 1, 31)
        || Number((normalizarDataBackup(item.dataInicio) || '').slice(8, 10)) || 1,
      dataInicio: normalizarDataBackup(item.dataInicio),
      parcelasTotal: inteiroEntre(item.parcelasTotal, 1, 60),
      parcelasRestantes: inteiroEntre(item.parcelasRestantes, 0, 60),
      efetivarMesAtual: item.efetivarMesAtual === true,
      formaPagamento: tipo === 'receita' ? null
        : (FORMAS_PAGAMENTO.has(item.formaPagamento) ? item.formaPagamento : null),
      cartaoId: tipo === 'receita' ? null : mapearCartao(item.cartaoId),
      budgetId, userId: uid,
      backupOrigemId: idOrigem || null,
      createdAt: normalizarInstante(item.createdAt) || agoraISO,
      updatedAt: agoraISO,
    };
    plano.recorrentes.push({ id: idNovo, dados });
    recorrentePorConteudo.set(conteudo, idNovo);
    if (idOrigem) mapaRecorrentes.set(idOrigem, idNovo);
    previa.recorrentes.novos++;
  }

  // --- lançamentos
  const fitidsExistentes = new Map(); // importFitId -> Set(data|valor)
  for (const t of listaExistente('transactions')) {
    if (!t?.importFitId) continue;
    const chave = String(t.importFitId);
    if (!fitidsExistentes.has(chave)) fitidsExistentes.set(chave, new Set());
    fitidsExistentes.get(chave).add(
      `${normalizarDataBackup(t.data || t.createdAt) || ''}|${arredondar(Math.abs(parseValorBackup(t.valor) || 0))}`);
  }
  const vistosTx = new Set();
  for (const item of listas.transactions) {
    const descricao = texto(item?.descricao, 300);
    const valorBruto = parseValorBackup(item?.valor ?? item?.amount);
    const tipo = tipoValido(item?.tipo, valorBruto);
    const data = normalizarDataBackup(
      item?.dataEfetivacao || item?.dataLancamento || item?.data || item?.date
      || item?.dataTransacao || item?.createdAt);
    if (!descricao || !tipo || !(Math.abs(valorBruto) > 0) || Math.abs(valorBruto) > 1e9 || !data) {
      previa.transactions.invalidos++; continue;
    }
    const valor = arredondar(Math.abs(valorBruto));
    const idOrigem = idOrigemDe(item);
    // Sem ID de origem, o conteúdo endereça o item (restaurar de novo
    // não duplica); com ID, compras iguais continuam sendo duas.
    const chave = idOrigem || [descricao, valor, tipo, data,
      mapearCategoria(item.categoriaId) || '', item.parcelaAtual || '',
      item.parcelasTotal || '', item.parcelaGrupoId || ''].join('|');
    const idNovo = idDeterministicoBackup('transactions', budgetId, chave);
    if (vistosTx.has(idNovo) || (idOrigem && vistosTx.has(`origem:${idOrigem}`))) {
      previa.transactions.duplicados++; continue;
    }
    vistosTx.add(idNovo);
    if (idOrigem) vistosTx.add(`origem:${idOrigem}`);
    const fitid = texto(item.importFitId || item.fitid, 200);
    const fitidDuplicado = fitid
      && fitidsExistentes.get(fitid)?.has(`${data}|${valor}`);
    if (jaExiste('transactions', idOrigem, idNovo) || fitidDuplicado) {
      previa.transactions.duplicados++; continue;
    }

    const dados = {
      descricao, valor, tipo, data,
      categoriaId: mapearCategoria(item.categoriaId),
      formaPagamento: tipo === 'receita' ? null
        : (FORMAS_PAGAMENTO.has(item.formaPagamento) ? item.formaPagamento : null),
      cartaoId: tipo === 'receita' ? null : mapearCartao(item.cartaoId),
      budgetId, userId: uid,
      backupOrigemId: idOrigem || null,
      createdAt: normalizarInstante(item.createdAt) || `${data}T12:00:00.000Z`,
      updatedAt: agoraISO,
    };
    const vencimento = normalizarDataBackup(item.vencimento || item.dataVencimento);
    if (vencimento) dados.vencimento = vencimento;
    if (typeof item.pago === 'boolean') dados.pago = item.pago;
    const parcelaAtual = inteiroEntre(item.parcelaAtual, 1, 60);
    const parcelasTotal = inteiroEntre(item.parcelasTotal, 1, 60);
    if (parcelasTotal && parcelasTotal > 1) {
      dados.parcelasTotal = parcelasTotal;
      dados.parcelaAtual = parcelaAtual && parcelaAtual <= parcelasTotal ? parcelaAtual : 1;
      if (texto(item.parcelaGrupoId, 200)) {
        // Grupo remapeado para o destino: parcelas do mesmo backup
        // continuam juntas, sem colidir com grupo de outro orçamento.
        dados.parcelaGrupoId = idDeterministicoBackup(
          'parcela-grupo', budgetId, texto(item.parcelaGrupoId, 200));
      }
    }
    if (item.recorrenteId) {
      const chaveRec = String(item.recorrenteId);
      dados.recorrenteId = mapaRecorrentes.get(chaveRec)
        || (idsExistentes.recorrentes.has(chaveRec) ? chaveRec : null);
      if (texto(item.recorrenteNome, 300)) dados.recorrenteNome = texto(item.recorrenteNome, 300);
    }
    if (fitid) dados.importFitId = fitid;
    if (texto(item.anexoNome, 200)) dados.anexoNome = texto(item.anexoNome, 200);
    if (texto(item.anexoTipo, 100)) dados.anexoTipo = texto(item.anexoTipo, 100);
    if (typeof item.anexoDados === 'string' && item.anexoDados) {
      const anexoOk = /^data:(image\/[a-z0-9.+-]+|application\/pdf);base64,/i.test(item.anexoDados)
        && item.anexoDados.length <= LIMITE_ANEXO_CHARS;
      if (anexoOk) dados.anexoDados = item.anexoDados;
      else previa.anexosDescartados++;
    }
    plano.transactions.push({ id: idNovo, dados });
    previa.transactions.novos++;
  }

  previa.totalNovos = colecoes.reduce((s, nome) => s + previa[nome].novos, 0);
  return { ok: true, erros: [], previa, plano, origem };
}

// Texto da prévia para o modal de confirmação (contagens + garantias).
export function textoPreviaRestauracao(preparado, nomeOrcamentoDestino = '') {
  const p = preparado?.previa || {};
  const linha = (rotulo, c) => {
    if (!c || !c.noArquivo) return null;
    const partes = [`${c.novos} novo(s)`];
    if (c.duplicados) partes.push(`${c.duplicados} já existe(m), não duplica`);
    if (c.invalidos) partes.push(`${c.invalidos} inválido(s), fica(m) de fora`);
    return `• ${rotulo}: ${partes.join('; ')}`;
  };
  const linhas = [
    linha('Lançamentos', p.transactions),
    linha('Categorias', p.categories),
    linha('Recorrentes', p.recorrentes),
    linha('Metas', p.metas),
    linha('Cartões', p.cartoes),
  ].filter(Boolean);
  const destino = nomeOrcamentoDestino ? `“${nomeOrcamentoDestino}”` : 'atual';
  const avisos = [
    `Tudo entra no orçamento ${destino}. Nada é apagado nem sobrescrito.`,
    'Membros e dono de outro orçamento não são importados; quem já participa continua igual.',
  ];
  if (p.orcamentosIgnorados) {
    avisos.push('A lista de orçamentos do arquivo antigo é ignorada: nenhum orçamento novo é criado.');
  }
  if (p.anexosDescartados) {
    avisos.push(`${p.anexosDescartados} anexo(s) grande(s) demais fica(m) de fora; o lançamento entra sem ele(s).`);
  }
  if (preparado?.origem?.orcamentoId
      && preparado.plano?.budgetId
      && String(preparado.origem.orcamentoId) !== String(preparado.plano.budgetId)) {
    avisos.push('Este backup veio de outro orçamento: os dados entram neste, sem trazer as pessoas de lá.');
  }
  return [...linhas, '', ...avisos].join('\n');
}

/**
 * Executa o plano com o gravador injetado:
 * gravador.gravarColecao(nome, itens[{id,dados}]) -> Promise
 * gravador.salvarMetas(metasNovas) / salvarCartoes(cartoesNovos)
 * Para no primeiro erro e devolve o que já gravou: restaurar de novo
 * continua de onde parou, sem duplicar (IDs determinísticos).
 */
export async function executarRestauracao(plano, gravador) {
  const gravados = { categories: 0, recorrentes: 0, transactions: 0, metas: 0, cartoes: 0 };
  const etapas = [
    ['categories', () => gravador.gravarColecao('categories', plano.categories)],
    ['recorrentes', () => gravador.gravarColecao('recorrentes', plano.recorrentes)],
    ['transactions', () => gravador.gravarColecao('transactions', plano.transactions)],
    ['metas', () => (plano.metas.length ? gravador.salvarMetas(plano.metas) : null)],
    ['cartoes', () => (plano.cartoes.length ? gravador.salvarCartoes(plano.cartoes) : null)],
  ];
  for (const [nome, gravar] of etapas) {
    const itens = plano[nome] || [];
    if (!itens.length) continue;
    try {
      await gravar();
      gravados[nome] = itens.length;
    } catch (erro) {
      return { ok: false, gravados, etapaQueFalhou: nome, erro };
    }
  }
  return { ok: true, gravados, erro: null };
}
