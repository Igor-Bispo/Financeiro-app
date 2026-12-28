// Adicionar despesa/receita por foto de comprovante (Pix, nota, recibo).
// A leitura (OCR) roda no próprio aparelho; nada é enviado para servidor
// nosso e nada é salvo antes da prévia editável e da confirmação.
// Salva pelo fluxo normal (addTransactionWithNotifications), sem tocar
// compartilhamento, notificações ou regra de segurança.
import { parseValor, dataISO, marcarDuplicadas } from './extratoImport.js';
import { sugerirCategoria } from '../melhorias/melhorias.js';
import { conferirComprovante, iaAtiva } from '../ia-local/iaLocal.js';
import { gerarParcelasCartao, resumoValorParcelas } from '../busca-metas/buscaMetas.js';
import { formaPagamentoHtml, atualizarFormaPagamento, ligarFormaPagamento, dadosFormaPagamento } from '../cartoes/formaPagamento.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MESES = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Nota fiscal (NFC-e/cupom): o total certo é o "valor a pagar/pago"
// (já com desconto), não o valor do item nem o "valor total" bruto.
// Na NFC-e os valores vêm sem "R$" e às vezes com ponto decimal (22.90).
function valorRotuladoNota(linhas) {
  const rotulos = [
    /valor a pagar|total a pagar|valor pago|total pago/,
    /valor total(?! de itens)|total geral|total da nota|total r\$/,
  ];
  for (const rotulo of rotulos) {
    for (let i = 0; i < linhas.length; i++) {
      if (!rotulo.test(semAcento(linhas[i]))) continue;
      if (/qtd|quantidade|itens|saldo|limite/.test(semAcento(linhas[i]))) continue;
      for (const trecho of [linhas[i], linhas[i + 1] || '', linhas[i + 2] || '']) {
        const nums = [...String(trecho).matchAll(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2}|\d+,\d{2})\b/g)];
        // Último número da linha é o total (antes pode vir desconto/troco).
        const ultimo = nums[nums.length - 1];
        if (ultimo) {
          const v = parseValor(ultimo[1]);
          if (isFinite(v) && v > 0) return Math.round(v * 100) / 100;
        }
        if (trecho !== linhas[i] && /\d/.test(trecho)) break;
      }
    }
  }
  return null;
}

export function extrairValor(texto) {
  const linhas = String(texto || '').split(/\r?\n/);
  const daNota = valorRotuladoNota(linhas);
  if (daNota) return daNota;
  const candidatos = [];
  linhas.forEach((linha, i) => {
    if (/saldo|limite|dispon[ií]vel/i.test(linha)) return; // saldo/limite não é valor da transação
    const rotulo = /(valor|total|quantia|montante)/i.test(linha);
    const alvo = rotulo && !/R\$/i.test(linha) ? `${linha} ${linhas[i + 1] || ''}` : linha;
    for (const m of alvo.matchAll(/R\$\s*([\d.]+,\d{2})/g)) {
      const v = parseValor(m[1]);
      if (isFinite(v) && v > 0) candidatos.push({ v, peso: rotulo ? 3 : 1 });
    }
  });
  if (!candidatos.length) {
    for (const m of String(texto || '').matchAll(/\b([\d.]+,\d{2})\b/g)) {
      const v = parseValor(m[1]);
      if (isFinite(v) && v > 0 && v < 1000000) candidatos.push({ v, peso: 0 });
    }
  }
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b.peso - a.peso || b.v - a.v);
  return Math.round(candidatos[0].v * 100) / 100;
}

export function extrairData(texto) {
  const t = String(texto || '');
  let m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return dataISO(`${m[1]}/${m[2]}/${m[3]}`);
  m = semAcento(t).match(/\b(\d{1,2}) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})\b/);
  if (m) return `${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return dataISO(new Date());
}

const tituloLoja = (s) => {
  const limpa = String(s || '').replace(/\s+/g, ' ').trim();
  if (limpa !== limpa.toUpperCase()) return limpa;
  return limpa.toLowerCase().replace(/(^|\s)([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase());
};

// Loja = primeira linha da nota, sem razão social comprida
// ("LEROY MERLIN COMPANHIA BRASILEIRA DE BRICOLAGEM LT" -> "Leroy Merlin").
export function extrairLoja(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const l of linhas.slice(0, 6)) {
    const n = semAcento(l);
    if (/cnpj|documento auxiliar|nota fiscal|detalhe da venda|pix|comprovante/.test(n)) continue;
    if ((l.match(/[A-Za-zÀ-ÿ]/g) || []).length < 3) continue;
    const corte = l.split(/\b(COMPANHIA|LTDA|LT|EIRELI|MEI|S\.?A\.?|COMERCIO|INDUSTRIA|DISTRIBUIDORA)\b/i)[0]
      .replace(/[\s\-–—,]+$/, '').trim();
    if (corte.length >= 3) return tituloLoja(corte.slice(0, 50));
  }
  return '';
}

const fmtQtd = (q) => {
  const n = Math.round(Number(q) * 1000) / 1000;
  return String(n).replace('.', ',');
};

// Itens da NFC-e/cupom: tabela "ITEM CODIGO DESCRICAO QTD UN VL.UNIT VL.TOTAL".
// O item vem em duas linhas: código+descrição, depois "1,000 UN x 24,36 ... 24,36".
// Também aceita item numa linha só e cupom sem cabeçalho da tabela.
export function extrairItensNota(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const fim = /qtd\.? total|quantidade total|valor total|desconto r\$|valor a pagar|forma de pagamento|total de itens/;
  const cab = linhas.findIndex((l) => /descricao/.test(semAcento(l)) && /(qtd|item|codigo|un\.?|valor|vl)/.test(semAcento(l)));
  const inicio = cab >= 0 ? cab + 1 : 0;
  const itens = [];
  let atual = null;
  const fechar = () => { if (atual?.descricao) itens.push(atual); atual = null; };

  for (let i = inicio; i < linhas.length; i++) {
    const l = linhas[i];
    const n = semAcento(l);
    if (cab >= 0 && fim.test(n)) break;
    if (/^desconto sobre/.test(n) || /^-{3,}/.test(l)) continue;

    // Linha de quantidade/preço do item anterior: "1,000 UN x 24,36 (4,99) 24,36"
    const mq = l.match(/^(\d+(?:[.,]\d+)?)\s*(UN|UND|KG|G|L|ML|PC|PCT|CX|M|MT)?\s*[xX]\s*([\d.,]+)(?:\s*\([\d.,]+\))?(?:\s+([\d.,]+))?\s*$/i);
    if (mq && atual) {
      atual.quantidade = parseValor(mq[1]);
      atual.unidade = (mq[2] || 'UN').toUpperCase();
      atual.valorUnitario = parseValor(mq[3]);
      atual.valorTotal = mq[4] ? parseValor(mq[4]) : Math.round(atual.quantidade * atual.valorUnitario * 100) / 100;
      fechar();
      continue;
    }

    // Início de item: "001 03276000591696 Jogo Bits PH2 Dexter Pro"
    // ou "001 Jogo Bits PH2 Dexter Pro" (sem código de barras).
    const mi = l.match(/^(\d{1,3})\s+(?:\d{6,}\s+)?(.+)$/);
    if (mi && cab >= 0 && /[A-Za-zÀ-ÿ]{2,}/.test(mi[2]) && !fim.test(n)) {
      fechar();
      let desc = mi[2].trim();
      // Item numa linha só: "... DESCRICAO 2,000 UN x 10,00 20,00"
      const mesma = desc.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(UN|UND|KG|G|L|ML|PC|PCT|CX|M|MT)?\s*[xX]\s*([\d.,]+)(?:\s+([\d.,]+))?\s*$/i);
      atual = { descricao: (mesma ? mesma[1] : desc).replace(/[\s\-–—,]+$/, '').trim(), quantidade: null, unidade: 'UN', valorUnitario: null, valorTotal: null };
      if (mesma) {
        atual.quantidade = parseValor(mesma[2]);
        atual.unidade = (mesma[3] || 'UN').toUpperCase();
        atual.valorUnitario = parseValor(mesma[4]);
        atual.valorTotal = mesma[5] ? parseValor(mesma[5]) : Math.round(atual.quantidade * atual.valorUnitario * 100) / 100;
        fechar();
      }
      continue;
    }

    // Continuação da descrição quebrada em duas linhas.
    if (atual && !atual.quantidade && /[A-Za-zÀ-ÿ]{2,}/.test(l) && !/\d+[.,]\d{2}/.test(l)) {
      atual.descricao = `${atual.descricao} ${l}`.trim();
    }
  }
  fechar();
  // PDF de nota pode ter itens em várias páginas: teto alto só contra lixo de OCR.
  return itens.filter((it) => it.descricao.length >= 2).slice(0, 100);
}

const BANCOS = /^(bradesco|itau|itaú|santander|nubank|caixa|banco do brasil|bb|inter|c6|picpay|mercado pago|sicoob|sicredi|original|pan|neon|next|will bank|banco|pagbank|stone|getnet|cielo|rede)$/i;

// Linha pontilhada/separador de comprovante alto vira sequência de e/o no
// OCR. Descrição de verdade tem palavras: sem repetição absurda de letra,
// sem token gigante sem espaço, sem código longo e com vogais em proporção
// de palavra. Lixo nunca vai para a prévia.
export function descricaoValida(s) {
  const limpa = String(s || '').replace(/\s+/g, ' ').trim();
  const letras = (limpa.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  if (letras < 3 || limpa.length > 90) return false;
  if (/(.)\1{4,}/i.test(limpa)) return false; // eeeee / ooooo
  const tokens = limpa.split(' ');
  if (tokens.some((t) => t.replace(/[^A-Za-zÀ-ÿ0-9]/g, '').length > 26)) return false;
  if (/[A-Za-z0-9]{18,}/.test(limpa.replace(/\s/g, '')) && tokens.length < 3) return false;
  const vogais = (semAcento(limpa).match(/[aeiou]/g) || []).length;
  if (letras >= 8 && (vogais / letras > 0.72 || vogais / letras < 0.14)) return false;
  const digitos = (limpa.match(/\d/g) || []).length;
  if (digitos > letras) return false;
  return true;
}

const nomePessoa = (l) => {
  const limpa = String(l || '').replace(/^nome[:\s]*/i, '').replace(/^[^A-Za-zÀ-ÿ]+/, '').trim();
  if (limpa.split(/\s+/).length < 2) return '';
  if (!/^[A-Za-zÀ-ÿ' ]+$/.test(limpa) || BANCOS.test(limpa)) return '';
  if (!descricaoValida(limpa)) return '';
  return tituloLoja(limpa).slice(0, 80);
};

export function extrairDescricao(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const t = semAcento(texto);
  const ehPix = /\bpix\b|comprovante de transferencia|transferencia/.test(t);
  const recebido = /(pix recebido|valor recebido|recebido de|credito recebido|deposito recebido)/.test(t);
  // Comprovante Pix: quem recebeu é a descrição útil (nome, sem documento/telefone).
  const idxRecebedor = linhas.findIndex((l) => /dados de quem recebeu|quem recebeu|recebedor|favorecido|destinatario/.test(semAcento(l)));
  if (idxRecebedor >= 0) {
    for (const l of linhas.slice(idxRecebedor + 1, idxRecebedor + 5)) {
      if (/^(nome|cpf|cnpj|instituicao|chave|banco|agencia|conta)$/i.test(semAcento(l))) continue;
      const nome = nomePessoa(l);
      if (nome) return nome;
    }
  }
  // Layout C6 e parecidos, sem rótulo de recebedor: o nome de quem recebeu
  // vem em maiúsculas perto do topo, seguido de Banco/Agência/Conta, sempre
  // ANTES de "Conta de origem" (o nome da origem é quem pagou, nunca entra).
  const idxOrigem = linhas.findIndex((l) => /conta de origem|dados de quem pagou|quem pagou|pagador|remetente/.test(semAcento(l)));
  const limite = idxOrigem >= 0 ? idxOrigem : linhas.length;
  if (ehPix) {
    for (let i = 0; i < limite; i++) {
      const nome = nomePessoa(linhas[i]);
      if (!nome) continue;
      const depois = linhas.slice(i + 1, i + 4).map(semAcento).join(' ');
      if (/banco|agencia|conta|instituicao|cpf|cnpj/.test(depois)) return nome;
    }
  }
  const ruido = /^(pix|comprovante|valor|data|banco|agencia|conta|codigo|chave|cpf|cnpj|central|sac|ouvidoria|em caso|conta de origem|fazer login|escolha|dados|nome|instituicao|tipo|numero|telefone|id da transacao|autenticacao)/i;
  const idx = linhas.findIndex((l) => /pix (realizado|enviado|recebido|em andamento)/i.test(semAcento(l)));
  const candidatas = [];
  if (idx >= 0) candidatas.push(...linhas.slice(idx + 1, Math.min(idx + 6, limite)));
  candidatas.push(...linhas.slice(0, limite));
  for (const l of candidatas) {
    // Tira letra solta do OCR no começo ("P bradesco" -> "bradesco", que é banco e cai fora).
    const limpa = l.replace(/^[^A-Za-zÀ-ÿ]+/, '').replace(/^[A-Za-zÀ-ÿ]\s+(?=[A-Za-zÀ-ÿ]{3,})/, '').trim();
    if (limpa.length < 3 || limpa.length > 70) continue;
    if (ruido.test(semAcento(limpa))) continue;
    if (BANCOS.test(limpa)) continue;
    if (/R\$|\d{2}\/\d{2}\/\d{4}|@|https?:|^\d+$/.test(limpa)) continue;
    if (!descricaoValida(limpa)) continue;
    if (ehPix && limpa.split(/\s+/).length < 2) continue;
    return limpa.slice(0, 80);
  }
  if (ehPix) return recebido ? 'Pix recebido' : 'Transferência Pix';
  return 'Comprovante (foto)';
}

export function parseComprovante(texto) {
  const t = semAcento(texto);
  const receita = /(pix recebido|valor recebido|recebido de|credito recebido|deposito recebido|voce recebeu|recebeu um pix|transferencia recebida|entrada de)/.test(t);
  const itens = extrairItensNota(texto);
  const loja = itens.length ? extrairLoja(texto) : '';
  // Nota fiscal: descrição é o que foi comprado (com quantidade), não o topo.
  // Ex.: "1x Jogo Bits PH2 Dexter Pro — Leroy Merlin".
  let descricao = extrairDescricao(texto);
  if (itens.length) {
    const lista = itens.map((it) => `${it.quantidade ? `${fmtQtd(it.quantidade)}${it.unidade && it.unidade !== 'UN' ? ` ${it.unidade.toLowerCase()}` : 'x'} ` : ''}${it.descricao}`).join('; ');
    descricao = (loja ? `${lista} — ${loja}` : lista).slice(0, 160);
  }
  return {
    descricao,
    valor: extrairValor(texto),
    data: extrairData(texto),
    tipo: receita ? 'receita' : 'despesa',
    formaPagamento: /\bpix\b/.test(t) && !receita ? 'pix' : '',
    loja,
    itens,
  };
}

// Comprovante alto e estreito (print de Pix) reduzido inteiro vira texto
// miúdo e linha pontilhada vira letra repetida. Lê em faixas horizontais
// com sobreposição, cada uma ampliada; foto normal segue numa leitura só.
export function faixasImagem(largura, altura) {
  const w = Math.max(1, largura || 1);
  const h = Math.max(1, altura || 1);
  if (h / w <= 2.1) return [{ y: 0, altura: h }];
  const faixa = Math.round(w * 1.5);
  const passo = Math.round(faixa * 0.85);
  const faixas = [];
  for (let y = 0; y < h; y += passo) {
    faixas.push({ y, altura: Math.min(faixa, h - y) });
    if (y + faixa >= h) break;
  }
  return faixas;
}

async function prepararImagensOCR(file) {
  try {
    const bmp = await createImageBitmap(file);
    const faixas = faixasImagem(bmp.width, bmp.height);
    const larguraAlvo = Math.min(1800, Math.max(bmp.width, 1600));
    const escala = larguraAlvo / Math.max(bmp.width, 1);
    if (faixas.length === 1 && escala <= 1 && bmp.width >= 1200) return [file];
    const imagens = [];
    for (const f of faixas) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * escala);
      canvas.height = Math.round(f.altura * escala);
      const ctx = canvas.getContext('2d');
      ctx.filter = 'grayscale(1) contrast(1.25) brightness(1.05)';
      ctx.drawImage(bmp, 0, f.y, bmp.width, f.altura, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) imagens.push(blob);
    }
    return imagens.length ? imagens : [file];
  } catch {
    return [file];
  }
}

// OCR de uma ou várias imagens (foto única ou páginas escaneadas de PDF)
// com um worker só: baixar/iniciar o Tesseract por página seria lento no celular.
// Devolve um texto por arquivo, na mesma ordem.
async function lerImagensOCR(arquivos, progresso) {
  // Tesseract.js sob demanda (só baixa quando a pessoa usa a foto/PDF).
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('sem internet para baixar o leitor de foto'));
      document.head.appendChild(s);
    });
  }
  const worker = await window.Tesseract.createWorker('por', 1, {
    logger: (m) => { if (m.status === 'recognizing text') progresso?.(Math.round((m.progress || 0) * 100)); },
  });
  try {
    // Nota fiscal é bloco de linhas: PSM 6 lê linha a linha (item, qtd, total)
    // melhor que o modo automático, que costuma pegar só o topo da nota.
    await worker.setParameters({ tessedit_pageseg_mode: '6' }).catch(() => {});
    const textos = [];
    for (const file of arquivos) {
      const imagens = await prepararImagensOCR(file);
      const partes = [];
      for (const img of imagens) {
        const { data } = await worker.recognize(img);
        if (data?.text) partes.push(data.text);
      }
      // Faixas se sobrepõem: tira linha repetida em sequência na emenda.
      const linhas = partes.join('\n').split(/\r?\n/);
      textos.push(linhas.filter((l, i) => !l.trim() || semAcento(l.trim()) !== semAcento((linhas[i - 1] || '').trim())).join('\n'));
    }
    return textos;
  } finally {
    await worker.terminate().catch(() => {});
  }
}

async function lerFotoOCR(file, progresso) {
  return (await lerImagensOCR([file], progresso))[0] || '';
}

export function mostrarPreviaFoto({ fotoUrl, dados, categorias = [], duplicada = false, motivo = '', aviso = '', onConfirmar } = {}) {
  document.getElementById('foto-comprovante-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'foto-comprovante-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Prévia da despesa por foto');
  overlay.className = 'servo-sheet-overlay';
  overlay.innerHTML = `
    <div class="servo-sheet">
      <h2>Confira antes de salvar</h2>
      <p class="sheet-sub">Li a foto e preenchi abaixo. Corrija o que precisar — nada é salvo até você confirmar.</p>
      ${fotoUrl ? `<img src="${esc(fotoUrl)}" alt="Foto do comprovante" class="sheet-foto" />` : ''}
      ${aviso ? `<p id="foto-aviso" role="alert" class="sheet-alerta"><strong>Atenção:</strong> ${esc(aviso)}</p>` : ''}
      ${duplicada ? `<p class="sheet-alerta"><strong>Atenção:</strong> já existe lançamento igual no orçamento (${esc(motivo)}). Salve só se for outra compra mesmo.</p>` : ''}
      ${dados?.itens?.length ? `<div id="foto-itens" class="sheet-itens">
        <strong>${esc(dados.loja ? `Itens da nota — ${dados.loja}` : 'Itens da nota')}</strong>
        <ul style="margin:6px 0 0;padding-left:18px;">${dados.itens.map((it) => `<li>${esc(`${it.quantidade ? `${fmtQtd(it.quantidade)}${it.unidade && it.unidade !== 'UN' ? ` ${it.unidade.toLowerCase()}` : 'x'} ` : ''}${it.descricao}`)}${it.valorTotal ? ` — R$ ${esc(it.valorTotal.toFixed(2).replace('.', ','))}` : ''}</li>`).join('')}</ul>
      </div>` : ''}
      <label>Descrição<input id="foto-descricao" type="text" value="${esc(dados?.descricao || '')}" /></label>
      <div class="sheet-row">
        <label>Valor (R$)<input id="foto-valor" type="text" inputmode="decimal" value="${dados?.valor ? String(dados.valor).replace('.', ',') : ''}" placeholder="0,00" /></label>
        <label>Data<input id="foto-data" type="date" value="${esc(dados?.data || '')}" /></label>
      </div>
      <label style="margin-top:8px;">Tipo
        <select id="foto-tipo">
          <option value="despesa" ${dados?.tipo !== 'receita' ? 'selected' : ''}>Despesa (saiu)</option>
          <option value="receita" ${dados?.tipo === 'receita' ? 'selected' : ''}>Receita (entrou)</option>
        </select>
      </label>
      <label>Categoria — qual é?
        <select id="foto-categoria"></select>
      </label>
      ${formaPagamentoHtml({ prefixo: 'foto-fp', forma: dados?.formaPagamento || '', cartaoId: dados?.cartaoId || '' })}
      <fieldset class="sheet-como">
        <legend>Como salvar?</legend>
        <div class="sheet-segmento" role="radiogroup" aria-label="Como salvar">
          <label><input type="radio" name="foto-como-salvar" value="avista" checked /><span>À vista</span></label>
          <label><input type="radio" name="foto-como-salvar" value="parcelada" /><span>Parcelada</span></label>
          <label><input type="radio" name="foto-como-salvar" value="recorrente" /><span>Recorrente</span></label>
        </div>
        <div id="foto-parcelada" hidden>
          <div class="sheet-row">
            <label>Quantas vezes?
              <select id="foto-parcelas">${Array.from({length:23},(_,i)=>`<option value="${i+2}"${i+2===3?' selected':''}>${i+2}x</option>`).join('')}</select>
            </label>
            <label>O valor lido é
              <select id="foto-tipo-valor">
                <option value="total" selected>o total da compra</option>
                <option value="parcela">cada parcela</option>
              </select>
            </label>
          </div>
          <p id="foto-parcelada-info" class="sheet-info"></p>
        </div>
        <div id="foto-recorrente" hidden>
          <label class="recorrente-toggle">
            <span>♻️ Recorrente ativa<small>Repete todo mês, sem quantidade e sem data para acabar. Desative quando quiser na aba Compromissos.</small></span>
            <input type="checkbox" id="foto-recorrente-ativa" checked role="switch" aria-label="Recorrente ativa todo mês" />
            <span class="recorrente-switch" aria-hidden="true"></span>
          </label>
          <label class="sheet-check"><input id="foto-recorrente-efetivar" type="checkbox" checked /> Lançar também neste mês, na data acima</label>
          <p id="foto-recorrente-info" class="sheet-info"></p>
        </div>
      </fieldset>
      <p id="foto-status" role="status" class="sheet-status"></p>
      <div class="sheet-actions">
        <button id="foto-cancelar" type="button" class="sheet-cancel">Cancelar</button>
        <button id="foto-confirmar" type="button" class="sheet-save">Salvar no orçamento</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('focusin', (e) => { setTimeout(() => e.target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 250); });
  const selTipo = overlay.querySelector('#foto-tipo');
  const selCategoria = overlay.querySelector('#foto-categoria');
  const pintarCategorias = () => {
    const lista = (categorias || []).filter((c) => !c.tipo || c.tipo === selTipo.value);
    selCategoria.innerHTML = '<option value="">Sem categoria</option>' + lista.map((c) => `<option value="${esc(c.id)}">${esc(c.nome || 'Categoria')}</option>`).join('');
  };
  pintarCategorias();
  // Categoria automática: já vem sugerida pela descrição/histórico;
  // a pessoa pode trocar antes de salvar.
  const aplicarSugestaoFoto = () => {
    const sugestao = sugerirCategoria(
      overlay.querySelector('#foto-descricao')?.value, categorias,
      (typeof window !== 'undefined' && window.appState?.transactions) || [], selTipo.value);
    if (sugestao && [...selCategoria.options].some((o) => o.value === sugestao.categoriaId)) {
      selCategoria.value = sugestao.categoriaId;
    }
  };
  aplicarSugestaoFoto();
  // IA local confere o comprovante lido: valor de saldo/limite,
  // duplicada provável e categoria aprendida. Só avisa na prévia.
  if (iaAtiva()) {
    try {
      const conf = conferirComprovante({
        descricao: overlay.querySelector('#foto-descricao')?.value,
        valor: parseValor(overlay.querySelector('#foto-valor')?.value),
        tipo: selTipo.value,
      }, (typeof window !== 'undefined' && window.appState?.transactions) || [], categorias);
      if (!selCategoria.value && conf.categoria &&
          [...selCategoria.options].some((o) => o.value === conf.categoria.categoriaId)) {
        selCategoria.value = conf.categoria.categoriaId;
      }
      if (conf.avisos.length) {
        const avisoEl = document.createElement('p');
        avisoEl.id = 'foto-ia-avisos';
        avisoEl.setAttribute('role', 'alert');
        avisoEl.style.cssText = 'margin:10px 0;font-size:14px;border-left:4px solid #d97706;padding-left:10px;line-height:1.45';
        avisoEl.textContent = `🤖 IA local: ${conf.avisos.join(' ')}`;
        overlay.querySelector('#foto-status')?.before(avisoEl);
      }
    } catch {}
  }
  selTipo.addEventListener('change', () => { pintarCategorias(); aplicarSugestaoFoto(); atualizarComoSalvar(); });
  // Como salvar: à vista, parcelada ou recorrente, sem perder o que foi lido/editado.
  const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtData = (iso) => { const [a,m,d] = String(iso||'').split('-'); return d ? `${d}/${m}/${a}` : ''; };
  const comoSalvar = () => overlay.querySelector('input[name="foto-como-salvar"]:checked')?.value || 'avista';
  const atualizarComoSalvar = () => {
    const modo = comoSalvar();
    atualizarFormaPagamento(overlay, { prefixo: 'foto-fp', tipo: selTipo.value, modo });
    overlay.querySelector('#foto-parcelada').hidden = modo !== 'parcelada';
    overlay.querySelector('#foto-recorrente').hidden = modo !== 'recorrente';
    const valor = Math.abs(parseValor(overlay.querySelector('#foto-valor').value)) || 0;
    const data = overlay.querySelector('#foto-data').value;
    if (modo === 'parcelada') {
      const n = parseInt(overlay.querySelector('#foto-parcelas').value, 10) || 2;
      const resumo = resumoValorParcelas(valor, n, overlay.querySelector('#foto-tipo-valor').value);
      const parcelas = gerarParcelasCartao({ descricao: 'x', valor: resumo.valorTotal, data }, n);
      overlay.querySelector('#foto-parcelada-info').textContent = valor > 0
        ? `${n}x de R$ ${fmtBRL(resumo.valorParcela)} — total R$ ${fmtBRL(resumo.valorTotal)}. Uma por mês, de ${fmtData(parcelas[0]?.data)} a ${fmtData(parcelas[parcelas.length-1]?.data)}.`
        : 'Confira o valor para ver as parcelas.';
    }
    if (modo === 'recorrente') {
      overlay.querySelector('#foto-recorrente-info').textContent = valor > 0
        ? `R$ ${fmtBRL(valor)} todo mês a partir de ${fmtData(data)}, sem data para acabar. Aparece na aba Compromissos, onde dá para desativar.`
        : 'Confira o valor mensal.';
    }
  };
  overlay.querySelectorAll('input[name="foto-como-salvar"]').forEach((r) => r.addEventListener('change', () => {
    if (r.value === 'recorrente' && r.checked) {
      const toggle = overlay.querySelector('#foto-recorrente-ativa');
      if (toggle) toggle.checked = true;
    }
    atualizarComoSalvar();
  }));
  overlay.querySelector('#foto-recorrente-ativa')?.addEventListener('change', (e) => {
    if (!e.target.checked) {
      const avista = overlay.querySelector('input[name="foto-como-salvar"][value="avista"]');
      if (avista) avista.checked = true;
    }
    atualizarComoSalvar();
  });
  ligarFormaPagamento(overlay, { prefixo: 'foto-fp', tipoAtual: () => selTipo.value, modoAtual: comoSalvar });
  ['#foto-valor', '#foto-data', '#foto-parcelas', '#foto-tipo-valor']
    .forEach((sel) => overlay.querySelector(sel)?.addEventListener('input', atualizarComoSalvar));
  atualizarComoSalvar();
  const status = overlay.querySelector('#foto-status');
  const confirmar = overlay.querySelector('#foto-confirmar');
  overlay.querySelector('#foto-cancelar').addEventListener('click', () => overlay.remove());
  let salvandoFoto = false;
  confirmar.addEventListener('click', async () => {
    if (salvandoFoto) return;
    const descricao = overlay.querySelector('#foto-descricao').value.trim();
    const valor = Math.abs(parseValor(overlay.querySelector('#foto-valor').value));
    const data = overlay.querySelector('#foto-data').value;
    const tipo = overlay.querySelector('#foto-tipo').value;
    const categoriaId = overlay.querySelector('#foto-categoria').value || null;
    if (!descricao) { status.textContent = 'Escreva uma descrição.'; return; }
    if (!isFinite(valor) || valor <= 0) { status.textContent = 'Confira o valor: precisa ser maior que zero.'; return; }
    if (!data) { status.textContent = 'Escolha a data.'; return; }
    salvandoFoto = true;
    confirmar.disabled = true;
    confirmar.textContent = 'Salvando…';
    overlay.querySelector('#foto-cancelar').disabled = true;
    try {
      const modo = comoSalvar();
      const r = await onConfirmar({
        descricao, valor: Math.round(valor * 100) / 100, data, tipo, categoriaId,
        ...dadosFormaPagamento(overlay.querySelector('#foto-fp-forma')?.value,
          overlay.querySelector('#foto-fp-cartao')?.value, tipo, comoSalvar()),
        comoSalvar: modo,
        parcelas: modo === 'parcelada' ? (parseInt(overlay.querySelector('#foto-parcelas').value, 10) || 2) : 1,
        tipoValorParcelas: overlay.querySelector('#foto-tipo-valor').value,
        recorrenteMeses: null,
        efetivarMesAtual: overlay.querySelector('#foto-recorrente-efetivar').checked,
      });
      overlay.remove();
      try { window.Snackbar?.show?.(r?.toast || `${tipo === 'receita' ? 'Receita' : 'Despesa'} salva com sucesso`, 'success'); } catch {}
    } catch (e) {
      salvandoFoto = false;
      status.textContent = `Não consegui salvar: ${e?.message || e}`;
      confirmar.disabled = false;
      confirmar.textContent = 'Salvar no orçamento';
      overlay.querySelector('#foto-cancelar').disabled = false;
    }
  });
  return overlay;
}

export async function abrirDespesaPorFoto() {
  const budget = window.appState?.currentBudget;
  const user = window.appState?.currentUser;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento antes de adicionar por foto.');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp,image/heic,image/*,application/pdf,.pdf,.jpg,.jpeg';
  input.style.display = 'none';
  document.body.appendChild(input);
  const file = await new Promise((resolve) => {
    input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
    input.click();
  });
  input.remove();
  if (!file) return null;
  return processarFotoComprovante(file, budget);
}

// iPhone sem Atalho: a pessoa copia a foto no WhatsApp (abrir a foto ->
// Compartilhar -> Copiar) e cola aqui. O Safari lê a imagem da área de
// transferência com o toque no botão (ele pode pedir confirmação de colar).
export async function fotoDaAreaTransferencia(clipboard = globalThis.navigator?.clipboard) {
  if (!clipboard?.read) {
    throw new Error('Este navegador não deixa colar foto. Use “Adicionar por foto” e escolha a imagem salva.');
  }
  let itens;
  try {
    itens = await clipboard.read();
  } catch {
    throw new Error('Não consegui colar. Copie a foto no WhatsApp de novo e toque em colar, aceitando o aviso do iPhone.');
  }
  for (const item of itens || []) {
    const tipo = (item.types || []).find((t) => t.startsWith('image/') || t === 'application/pdf');
    if (!tipo) continue;
    const blob = await item.getType(tipo);
    const ext = tipo.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
    return new File([blob], `comprovante-colado.${ext}`, { type: tipo });
  }
  throw new Error('Não achei foto copiada. No WhatsApp, abra a foto, toque em Compartilhar e depois em Copiar. Volte aqui e toque em colar.');
}

export async function abrirDespesaPorFotoColada() {
  const budget = window.appState?.currentBudget;
  const user = window.appState?.currentUser;
  if (!user || !budget) throw new Error('Entre e selecione um orçamento antes de colar a foto.');
  const file = await fotoDaAreaTransferencia();
  return processarFotoComprovante(file, budget);
}

// Núcleo comum: foto escolhida no aparelho, colada da área de transferência,
// compartilhada do WhatsApp (share target) ou vinda do Atalho do iPhone.
// Prévia sempre antes de salvar.
export const ehPDF = (file) => file?.type === 'application/pdf' || /\.pdf$/i.test(file?.name || '');

// PDF de comprovante multipágina: lê todas as páginas até um limite
// razoável para o celular. Página com texto embutido usa esse texto (mais
// fiel que OCR); página escaneada é desenhada e passa pelo mesmo OCR da
// foto. Os textos são combinados num comprovante só — uma prévia, um
// lançamento — sem repetir página/cabeçalho duplicado.
export const LIMITE_PAGINAS_PDF = 10;

const linhaNorm = (l) => semAcento(l).replace(/\s+/g, ' ').trim();
const ehCabecalhoTabela = (l) => /descricao/.test(linhaNorm(l))
  && /(qtd|item|codigo|un\.?|valor|vl)/.test(linhaNorm(l));

// Junta os textos das páginas na ordem, tirando o que se repete entre elas:
// página inteira duplicada, cabeçalho da nota repetido no topo da página
// seguinte, cabeçalho da tabela de itens, número de página e bloco inicial
// que já apareceu igual (sobreposição). Linha repetida solta no meio (ex.:
// dois itens com mesmo preço) é mantida — pode ser item de verdade.
export function combinarTextosPaginas(textosPaginas = []) {
  const paginas = (textosPaginas || []).map((t) => String(t || '')
    .split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/^(pagina|pag\.?)\s*\d+(\s+de\s+\d+)?$/.test(linhaNorm(l))));
  const cabecalho = new Set((paginas[0] || []).slice(0, 8).map(linhaNorm));
  const paginasVistas = new Set();
  const saida = [];
  const saidaNorm = [];
  let viuCabecalhoTabela = false;
  paginas.forEach((original, idx) => {
    const chave = original.map(linhaNorm).join('\n');
    if (!chave || paginasVistas.has(chave)) return;
    paginasVistas.add(chave);
    let linhas = original;
    if (idx > 0) {
      let inicio = 0;
      while (inicio < Math.min(linhas.length, 8) && cabecalho.has(linhaNorm(linhas[inicio]))) inicio++;
      linhas = linhas.slice(inicio);
      // Sobreposição: começo da página igual a um bloco já lido não entra de novo.
      const normas = linhas.map(linhaNorm);
      let maior = 0;
      for (let i = 0; i < saidaNorm.length && normas.length; i++) {
        if (saidaNorm[i] !== normas[0]) continue;
        let n = 0;
        while (n < normas.length && saidaNorm[i + n] === normas[n]) n++;
        if (n > maior) maior = n;
        if (maior === normas.length) break;
      }
      if (maior >= 3 || (maior > 0 && maior === linhas.length)) linhas = linhas.slice(maior);
    }
    for (const linha of linhas) {
      const norma = linhaNorm(linha);
      if (ehCabecalhoTabela(linha)) {
        if (viuCabecalhoTabela) continue;
        viuCabecalhoTabela = true;
      }
      if (norma && norma === saidaNorm[saidaNorm.length - 1]) continue;
      saida.push(linha);
      saidaNorm.push(norma);
    }
  });
  return saida.join('\n');
}

// Texto embutido da página (pdf.js): itens na ordem de leitura, quebra de
// linha pelo hasEOL ou pela mudança de altura (transform[5]).
export async function extrairTextoPaginaPdf(pagina) {
  if (!pagina?.getTextContent) return '';
  const conteudo = await pagina.getTextContent();
  let texto = '';
  let ultimoY = null;
  for (const item of conteudo?.items || []) {
    if (typeof item?.str !== 'string' || !item.str) continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    if (texto && !texto.endsWith('\n')) {
      texto += (y !== null && ultimoY !== null && Math.abs(y - ultimoY) > 2) ? '\n' : ' ';
    }
    texto += item.str;
    if (item.hasEOL) texto += '\n';
    if (y !== null) ultimoY = y;
  }
  return texto.trim();
}

// Só confia no texto embutido se ele tiver conteúdo de comprovante; página
// escaneada costuma não ter texto ou ter só rodapé/número de página, e aí
// quem lê é o OCR.
export function textoPaginaPdfUtil(texto) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  const uteis = (limpo.match(/[A-Za-zÀ-ÿ0-9]/g) || []).length;
  if (uteis >= 30) return true;
  return uteis >= 12 && /(r\$|valor|total|pix|pagamento)/.test(semAcento(limpo));
}

async function carregarPdfJs() {
  try {
    const pdfjs = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs';
    return pdfjs;
  } catch {
    throw new Error('sem internet para baixar o leitor de PDF');
  }
}

async function abrirPdf(file, carregarPdf) {
  const pdfjs = await carregarPdf();
  try {
    const dados = new Uint8Array(await file.arrayBuffer());
    return await pdfjs.getDocument({ data: dados }).promise;
  } catch {
    throw new Error('Não consegui abrir o PDF. Ele pode estar protegido por senha ou danificado.');
  }
}

async function renderizarPaginaPdf(pagina, numero = 1) {
  const viewport = pagina.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(Math.round(viewport.width), 1800);
  canvas.height = Math.round(viewport.height * (canvas.width / viewport.width));
  await pagina.render({
    canvasContext: canvas.getContext('2d'),
    viewport: pagina.getViewport({ scale: 2 * (canvas.width / viewport.width) }),
  }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Não consegui abrir o PDF.');
  return new File([blob], `comprovante-pdf-pagina-${numero}.jpg`, { type: 'image/jpeg' });
}

// Compatível com o fluxo antigo: 1ª página como imagem JPEG.
export async function pdfParaImagem(file, { carregarPdf = carregarPdfJs, renderizarPagina = renderizarPaginaPdf } = {}) {
  const pdf = await abrirPdf(file, carregarPdf);
  try {
    return await renderizarPagina(await pdf.getPage(1), 1);
  } finally {
    try { await pdf.destroy?.(); } catch { /* já fechado */ }
  }
}

// Lê o PDF inteiro (até LIMITE_PAGINAS_PDF) e devolve o texto combinado,
// a imagem da 1ª página para a prévia e o aviso quando algo ficou de fora
// (páginas além do limite ou página que não deu para ler). As dependências
// são injetáveis para teste sem baixar pdf.js/Tesseract.
export async function lerPdfComprovante(file, {
  carregarPdf = carregarPdfJs,
  ocrImagens = lerImagensOCR,
  renderizarPagina = renderizarPaginaPdf,
} = {}) {
  const pdf = await abrirPdf(file, carregarPdf);
  const totalPaginas = Math.max(1, pdf.numPages || 1);
  const paginasLidas = Math.min(totalPaginas, LIMITE_PAGINAS_PDF);
  const avisos = [];
  if (totalPaginas > LIMITE_PAGINAS_PDF) {
    avisos.push(`Este PDF tem ${totalPaginas} páginas e li só as primeiras ${LIMITE_PAGINAS_PDF}. Confira a prévia — se o valor estiver numa página depois disso, preencha ou corrija antes de salvar.`);
  }
  const textos = Array(paginasLidas).fill('');
  const paraOCR = [];
  let imagemPrevia = null;
  try {
    for (let numero = 1; numero <= paginasLidas; numero++) {
      let pagina;
      try {
        pagina = await pdf.getPage(numero);
      } catch {
        avisos.push(`Não consegui ler a página ${numero} do PDF.`);
        continue;
      }
      try {
        let texto = '';
        try { texto = await extrairTextoPaginaPdf(pagina); } catch { texto = ''; }
        if (textoPaginaPdfUtil(texto)) textos[numero - 1] = texto;
        // Desenha a 1ª página para a prévia e qualquer página sem texto
        // embutido útil para o OCR. Se só a prévia falhar e o texto veio,
        // segue sem imagem em vez de perder a leitura.
        if (numero === 1 || !textos[numero - 1]) {
          try {
            const imagem = await renderizarPagina(pagina, numero);
            if (!imagemPrevia) imagemPrevia = imagem;
            if (!textos[numero - 1]) paraOCR.push({ numero, imagem });
          } catch {
            if (!textos[numero - 1]) avisos.push(`Não consegui ler a página ${numero} do PDF.`);
          }
        }
      } finally {
        try { pagina.cleanup?.(); } catch { /* página já liberada */ }
      }
    }
  } finally {
    try { await pdf.destroy?.(); } catch { /* já fechado */ }
  }
  if (paraOCR.length) {
    try {
      const textosOCR = await ocrImagens(paraOCR.map((p) => p.imagem));
      paraOCR.forEach((p, i) => { textos[p.numero - 1] = textosOCR?.[i] || ''; });
    } catch {
      avisos.push('Não consegui ler as páginas escaneadas do PDF agora — confira ou preencha os dados na prévia.');
    }
  }
  return {
    texto: combinarTextosPaginas(textos),
    imagemPrevia,
    totalPaginas,
    paginasLidas,
    truncado: totalPaginas > LIMITE_PAGINAS_PDF,
    aviso: avisos.join(' '),
  };
}

export async function processarFotoComprovante(file, budget = window.appState?.currentBudget, depsPdf) {
  if (!file || !budget) throw new Error('Entre e selecione um orçamento antes de adicionar por foto.');
  let fotoUrl = '';
  let dados = { descricao: '', valor: null, data: dataISO(new Date()), tipo: 'despesa' };
  let avisoLeitura = '';
  if (ehPDF(file)) {
    // PDF: texto/OCR de todas as páginas (até o limite) combinados num
    // comprovante só; a prévia mostra a 1ª página e avisa se truncou.
    const pdf = await lerPdfComprovante(file, depsPdf);
    if (pdf.imagemPrevia) fotoUrl = URL.createObjectURL(pdf.imagemPrevia);
    if (pdf.texto) dados = parseComprovante(pdf.texto);
    avisoLeitura = [pdf.aviso, !dados.valor ? 'Não consegui ler o valor do PDF — preencha na prévia.' : '']
      .filter(Boolean).join(' ');
  } else {
    fotoUrl = URL.createObjectURL(file);
    try {
      const texto = await lerFotoOCR(file);
      dados = parseComprovante(texto);
      if (!dados.valor) avisoLeitura = 'Não consegui ler o valor da foto — preencha na prévia.';
    } catch {
      avisoLeitura = 'Não consegui ler a foto agora — preencha os dados na prévia.';
    }
  }

  let duplicada = false; let motivo = '';
  try {
    if (dados.valor) {
      const { list } = await import('@data/repositories/transactionsRepo.js');
      const existentes = await list({ budgetId: budget.id });
      const [item] = marcarDuplicadas([{ ...dados, fitid: null }], existentes);
      duplicada = !!item?.duplicada; motivo = item?.motivo || '';
    }
  } catch { /* aviso de duplicada é complementar */ }

  let categorias = window.appState?.categories || [];
  if (!categorias.length) {
    try {
      const repo = await import('@data/repositories/categoriesRepo.js');
      categorias = await repo.list({ budgetId: budget.id });
    } catch { categorias = []; }
  }
  const overlay = mostrarPreviaFoto({
    fotoUrl, dados, categorias, duplicada, motivo, aviso: avisoLeitura,
    onConfirmar: async (tx) => {
      const { addTransactionWithNotifications } = await import('@features/transactions/service.js');
      const base = {
        descricao: tx.descricao, valor: tx.valor, tipo: tx.tipo,
        categoriaId: tx.categoriaId || null, data: tx.data, origemImportacao: 'foto', importFitId: null,
        formaPagamento: tx.formaPagamento || null, cartaoId: tx.cartaoId || null,
      };
      const nome = tx.tipo === 'receita' ? 'Receita' : 'Despesa';
      if (tx.comoSalvar === 'parcelada' && tx.parcelas > 1) {
        const resumo = resumoValorParcelas(tx.valor, tx.parcelas, tx.tipoValorParcelas);
        const { addTransactionsWithNotifications } = await import('@features/transactions/service.js');
        await addTransactionsWithNotifications(
          gerarParcelasCartao({ ...base, valor: resumo.valorTotal }, tx.parcelas),
          { silencioso: true },
        );
        try { window.forceUIUpdate?.(); } catch {}
        return { mensagem: `Salvo parcelado em ${tx.parcelas}x.`, toast: `${nome} parcelada em ${tx.parcelas}x salva com sucesso` };
      }
      if (tx.comoSalvar === 'recorrente') {
        const { addRecorrente } = await import('@features/recorrentes/service.js');
        const user = window.appState?.currentUser;
        const recorrenteId = await addRecorrente(user.uid, budget.id, {
          descricao: tx.descricao, valor: tx.valor,
          valorTotal: tx.valor,
          categoriaId: tx.categoriaId || null, tipo: tx.tipo, dataInicio: tx.data,
          diaLancamento: Number(String(tx.data).split('-')[2]) || 1,
          parcelasRestantes: null, parcelasTotal: null,
          ativa: true, efetivarMesAtual: !!tx.efetivarMesAtual,
          formaPagamento: tx.formaPagamento || null, cartaoId: tx.cartaoId || null,
        });
        if (tx.efetivarMesAtual) {
          await addTransactionWithNotifications(
            { ...base, recorrenteId, recorrenteNome: tx.descricao },
            { silencioso: true },
          );
        }
        try { window.forceUIUpdate?.(); } catch {}
        return { mensagem: 'Recorrente salva. Veja na aba Compromissos.', toast: `${nome} recorrente salva com sucesso` };
      }
      await addTransactionWithNotifications(base, { silencioso: true });
      try { window.forceUIUpdate?.(); } catch {}
      return { mensagem: 'Salvo no orçamento aberto.' };
    },
  });
  return overlay;
}

// --- Foto compartilhada (WhatsApp -> Servo Finanças, sem custo) ---
// Android/desktop: share_target do manifest faz POST /compartilhar-foto e o
// service worker guarda a imagem neste cache. iPhone: o Safari não tem share
// target; o Atalho (Shortcuts) abre o app com #foto=<base64>. Nos dois casos
// a foto fica guardada no aparelho até a pessoa entrar e confirmar na prévia.
export const FOTO_CACHE = 'servo-financas-foto-compartilhada';
export const FOTO_CACHE_KEY = '/foto-compartilhada-pendente';

export function base64ParaBlob(base64, tipo = 'image/jpeg') {
  const limpo = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

export function fotoDoHash(hash) {
  const m = String(hash || '').match(/^#foto=(.+)$/s);
  if (!m) return null;
  let dados = m[1];
  try { dados = decodeURIComponent(dados); } catch { /* base64 puro */ }
  const tipo = dados.match(/^data:([^;]+);base64,/)?.[1] || 'image/jpeg';
  return base64ParaBlob(dados, tipo);
}

async function guardarFotoPendente(blob) {
  const cache = await caches.open(FOTO_CACHE);
  await cache.put(FOTO_CACHE_KEY, new Response(blob, {
    headers: { 'Content-Type': blob.type || 'image/jpeg', 'X-Servo-Foto-Em': String(Date.now()) },
  }));
}

async function lerFotoPendente() {
  if (!('caches' in window)) return null;
  const cache = await caches.open(FOTO_CACHE);
  const resp = await cache.match(FOTO_CACHE_KEY);
  if (!resp) return null;
  const em = Number(resp.headers.get('X-Servo-Foto-Em') || 0);
  if (em && Date.now() - em > 24 * 60 * 60 * 1000) { await cache.delete(FOTO_CACHE_KEY); return null; }
  return resp;
}

// Chamado na abertura do app: se chegou foto compartilhada, espera o login e
// o orçamento carregarem e abre a prévia. Sem foto pendente, não faz nada.
export async function consumirFotoCompartilhada() {
  if (window.__servoFotoConsumindo) return null;
  window.__servoFotoConsumindo = true;
  try {
    const hash = window.__servoFotoHash || (location.hash.startsWith('#foto=') ? location.hash : '');
    if (hash) {
      try { await guardarFotoPendente(fotoDoHash(hash)); } catch { /* segue sem guardar */ }
      window.__servoFotoHash = '';
      try { history.replaceState(null, '', `${location.pathname}${location.search}#/dashboard`); } catch {}
    }
    if (new URLSearchParams(location.search).has('foto-compartilhada')) {
      try { history.replaceState(null, '', `${location.pathname}#/dashboard`); } catch {}
    }
    const pendente = await lerFotoPendente().catch(() => null);
    if (!pendente) return null;
    // Espera entrar e o orçamento abrir (a foto continua guardada se demorar).
    for (let i = 0; i < 120; i++) {
      if (window.appState?.currentUser && window.appState?.currentBudget) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const budget = window.appState?.currentBudget;
    if (!window.appState?.currentUser || !budget) return null;
    const blob = await pendente.blob();
    const cache = await caches.open(FOTO_CACHE);
    await cache.delete(FOTO_CACHE_KEY);
    const file = new File([blob], 'comprovante-compartilhado.jpg', { type: blob.type || 'image/jpeg' });
    return await processarFotoComprovante(file, budget);
  } finally {
    window.__servoFotoConsumindo = false;
  }
}
