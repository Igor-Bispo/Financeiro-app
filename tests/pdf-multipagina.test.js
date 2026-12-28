// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  LIMITE_PAGINAS_PDF,
  combinarTextosPaginas,
  extrairTextoPaginaPdf,
  textoPaginaPdfUtil,
  lerPdfComprovante,
  pdfParaImagem,
  parseComprovante,
  processarFotoComprovante,
} from '../src/features/importacao/fotoComprovante.js';

const arquivoPdf = () => ({
  name: 'comprovante.pdf',
  type: 'application/pdf',
  arrayBuffer: async () => new ArrayBuffer(8),
});

// pdf.js falso: cada página tem texto embutido (string) ou é escaneada (null,
// sem texto -> OCR). O OCR falso devolve o texto por número da página, que
// vai no nome da imagem renderizada.
function depsPdf(paginas, ocrPorPagina = {}) {
  const pdf = {
    numPages: paginas.length,
    getPage: vi.fn(async (numero) => ({
      getTextContent: async () => ({
        items: paginas[numero - 1]
          ? paginas[numero - 1].split('\n').map((str) => ({ str, hasEOL: true }))
          : [],
      }),
      cleanup: vi.fn(),
    })),
    destroy: vi.fn(async () => {}),
  };
  const renderizarPagina = vi.fn(async (_pagina, numero) => (
    new File([`img-${numero}`], `pagina-${numero}.jpg`, { type: 'image/jpeg' })
  ));
  const ocrImagens = vi.fn(async (imagens) => imagens.map((img) => {
    const numero = Number(img.name.match(/pagina-(\d+)/)[1]);
    return ocrPorPagina[numero] || '';
  }));
  const deps = {
    carregarPdf: async () => ({ getDocument: () => ({ promise: Promise.resolve(pdf) }) }),
    renderizarPagina,
    ocrImagens,
  };
  return { deps, pdf, renderizarPagina, ocrImagens };
}

const CABECALHO_NOTA = `MERCADO TESTE LTDA
CNPJ:12345678000199
Documento Auxiliar da Nota Fiscal
Detalhe da Venda
ITEM CODIGO DESCRICAO QTD UN VL.UNIT VL.TOTAL`;

afterEach(() => {
  document.getElementById('foto-comprovante-overlay')?.remove();
  delete window.Tesseract;
  delete window.appState;
  vi.restoreAllMocks();
});

describe('PDF multipágina no comprovante', () => {
  it('nota em 2 páginas: itens das duas, total da 2ª, cabeçalho repetido fora', async () => {
    const p1 = `${CABECALHO_NOTA}
001 7891234567890 Arroz Tipo 1 5kg
2,000 UN x 21,90 43,80
Pagina 1 de 2`;
    const p2 = `${CABECALHO_NOTA}
002 7891234567891 Banana Prata
0,500 KG x 8,00 4,00
VALOR A PAGAR R$ 47,80
Emissao 20/12/2026
Pagina 2 de 2`;
    const { deps, renderizarPagina, ocrImagens } = depsPdf([p1, p2]);
    const r = await lerPdfComprovante(arquivoPdf(), deps);

    expect(r).toMatchObject({ totalPaginas: 2, paginasLidas: 2, truncado: false, aviso: '' });
    expect(r.imagemPrevia.name).toBe('pagina-1.jpg');
    // Texto embutido basta: OCR não roda e só a 1ª página é desenhada (prévia).
    expect(ocrImagens).not.toHaveBeenCalled();
    expect(renderizarPagina.mock.calls.map((c) => c[1])).toEqual([1]);
    expect(r.texto.match(/MERCADO TESTE/g)).toHaveLength(1);
    expect(r.texto).not.toContain('Pagina 1 de 2');

    const dados = parseComprovante(r.texto);
    expect(dados.itens.map((i) => i.descricao)).toEqual(['Arroz Tipo 1 5kg', 'Banana Prata']);
    expect(dados.valor).toBe(47.8);
    expect(dados.data).toBe('2026-12-20');
    expect(dados.descricao).toContain('Arroz Tipo 1 5kg');
    expect(dados.descricao).toContain('Banana Prata');
  });

  it('página escaneada vai para OCR e combina com o texto das outras', async () => {
    const p1 = 'Comprovante de transferência Pix realizado em 25/12/2026';
    const ocrP2 = 'Dados de quem recebeu\nNome\nSilvana Katia Ribeiro Carvalho\nValor\nR$ 125,00';
    const { deps, renderizarPagina, ocrImagens } = depsPdf([p1, null], { 2: ocrP2 });
    const r = await lerPdfComprovante(arquivoPdf(), deps);

    expect(renderizarPagina.mock.calls.map((c) => c[1])).toEqual([1, 2]);
    expect(ocrImagens).toHaveBeenCalledTimes(1);
    expect(ocrImagens.mock.calls[0][0].map((f) => f.name)).toEqual(['pagina-2.jpg']);
    const dados = parseComprovante(r.texto);
    expect(dados).toMatchObject({ descricao: 'Silvana Katia Ribeiro Carvalho', valor: 125, data: '2026-12-25' });
  });

  it('limite de 10 páginas: lê só as primeiras e avisa', async () => {
    const paginas = Array.from({ length: 12 }, (_, i) => (
      `Comprovante pagina ${i + 1} com conteudo suficiente para leitura do documento`
    ));
    const { deps, pdf } = depsPdf(paginas);
    const r = await lerPdfComprovante(arquivoPdf(), deps);

    expect(LIMITE_PAGINAS_PDF).toBe(10);
    expect(r).toMatchObject({ totalPaginas: 12, paginasLidas: 10, truncado: true });
    expect(r.aviso).toContain('12 páginas');
    expect(r.aviso).toContain('primeiras 10');
    expect(pdf.getPage.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.texto).toContain('pagina 10');
    expect(r.texto).not.toContain('pagina 11');
    expect(r.texto).not.toContain('pagina 12');
  });

  it('página duplicada não duplica o comprovante nem os itens', () => {
    const nota = `${CABECALHO_NOTA}
001 7891234567890 Arroz Tipo 1 5kg
1,000 UN x 21,90 21,90
VALOR A PAGAR R$ 21,90`;
    const combinado = combinarTextosPaginas([nota, nota]);
    expect(combinado).toBe(nota);
    expect(parseComprovante(combinado).itens).toHaveLength(1);

    // Sobreposição: página seguinte repete o bloco inicial e continua.
    const sobreposto = combinarTextosPaginas([
      'Pix realizado\nValor\nR$ 125,00',
      'Pix realizado\nValor\nR$ 125,00\nDados de quem recebeu\nNome\nSilvana Katia Ribeiro Carvalho',
    ]);
    expect(sobreposto.match(/R\$ 125,00/g)).toHaveLength(1);
    expect(sobreposto).toContain('Silvana Katia Ribeiro Carvalho');
  });

  it('texto embutido: quebra de linha e critério para cair no OCR', async () => {
    const pagina = {
      getTextContent: async () => ({
        items: [
          { str: 'Valor', transform: [1, 0, 0, 1, 10, 700] },
          { str: 'R$ 125,00', transform: [1, 0, 0, 1, 60, 700], hasEOL: true },
          { str: '25/12/2026', transform: [1, 0, 0, 1, 10, 680] },
        ],
      }),
    };
    expect(await extrairTextoPaginaPdf(pagina)).toBe('Valor R$ 125,00\n25/12/2026');
    expect(textoPaginaPdfUtil('')).toBe(false);
    expect(textoPaginaPdfUtil('Pagina 1')).toBe(false);
    expect(textoPaginaPdfUtil('VALOR A PAGAR R$ 47,80')).toBe(true);
    expect(textoPaginaPdfUtil('Comprovante de transferência Pix realizado com sucesso')).toBe(true);
  });

  it('OCR que falha não perde o texto já lido e avisa', async () => {
    const { deps } = depsPdf(['Comprovante Pix realizado em 25/12/2026 com valor detalhado', null]);
    deps.ocrImagens = vi.fn(async () => { throw new Error('sem internet'); });
    const r = await lerPdfComprovante(arquivoPdf(), deps);
    expect(r.texto).toContain('Comprovante Pix');
    expect(r.aviso).toContain('páginas escaneadas');
    expect(r.imagemPrevia).not.toBeNull();
  });

  it('PDF protegido e leitor sem baixar dão erro claro', async () => {
    await expect(lerPdfComprovante(arquivoPdf(), {
      carregarPdf: async () => ({ getDocument: () => ({ promise: Promise.reject(new Error('password')) }) }),
    })).rejects.toThrow(/protegido por senha/);
    await expect(lerPdfComprovante(arquivoPdf(), {
      carregarPdf: async () => { throw new Error('sem internet para baixar o leitor de PDF'); },
    })).rejects.toThrow(/sem internet/);
  });

  it('pdfParaImagem continua devolvendo a 1ª página', async () => {
    const { deps, renderizarPagina } = depsPdf(['pagina um com texto suficiente aqui', 'pagina dois']);
    const img = await pdfParaImagem(arquivoPdf(), deps);
    expect(img.name).toBe('pagina-1.jpg');
    expect(renderizarPagina.mock.calls.map((c) => c[1])).toEqual([1]);
  });

  it('processar: PDF truncado abre uma prévia só, com aviso e valor da página lida', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:previa-pdf');
    window.appState = {
      categories: [{ id: 'c1', nome: 'Mercado', tipo: 'despesa' }],
      transactions: [],
    };
    const paginas = [
      'Comprovante de transferência Pix realizado em 25/12/2026',
      'Dados de quem recebeu\nNome\nSilvana Katia Ribeiro Carvalho\nValor\nR$ 125,00',
      ...Array.from({ length: 10 }, (_, i) => `Pagina extra ${i + 3} com conteudo suficiente para leitura`),
    ];
    const { deps } = depsPdf(paginas);
    // Orçamento sem id: a checagem de duplicada falha e é ignorada (sem Firestore no teste).
    const overlay = await processarFotoComprovante(arquivoPdf(), {}, deps);

    expect(document.querySelectorAll('#foto-comprovante-overlay')).toHaveLength(1);
    expect(overlay.querySelector('#foto-aviso').textContent).toContain('li só as primeiras 10');
    expect(overlay.querySelector('#foto-descricao').value).toBe('Silvana Katia Ribeiro Carvalho');
    expect(overlay.querySelector('#foto-valor').value).toBe('125');
    expect(overlay.querySelector('#foto-data').value).toBe('2026-12-25');
    expect(overlay.querySelector('img.sheet-foto')).not.toBeNull();
  });

  it('fluxo de foto continua igual: OCR da imagem e prévia editável', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:previa-foto');
    window.appState = {
      categories: [{ id: 'c1', nome: 'Mercado', tipo: 'despesa' }],
      transactions: [],
    };
    const recognize = vi.fn(async () => ({
      data: { text: 'Pix realizado!\n25/12/2026\nDaniele Carli Oliveira Guimaraes\nBanco: 260 - NU PAGAMENTOS\nValor\nR$ 360,00' },
    }));
    window.Tesseract = {
      createWorker: vi.fn(async () => ({
        setParameters: vi.fn(async () => {}),
        recognize,
        terminate: vi.fn(async () => {}),
      })),
    };
    const foto = new File(['jpg'], 'comprovante.jpg', { type: 'image/jpeg' });
    const overlay = await processarFotoComprovante(foto, {});

    expect(window.Tesseract.createWorker).toHaveBeenCalledTimes(1);
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(overlay.querySelector('#foto-aviso')).toBeNull();
    expect(overlay.querySelector('#foto-descricao').value).toBe('Daniele Carli Oliveira Guimaraes');
    expect(overlay.querySelector('#foto-valor').value).toBe('360');
  });
});
