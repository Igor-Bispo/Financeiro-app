// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { fotoDaAreaTransferencia } from '../src/features/importacao/fotoComprovante.js';

describe('colar foto copiada do WhatsApp no iPhone (sem Atalho)', () => {
  it('lê a imagem da área de transferência e vira arquivo', async () => {
    const clipboard = {
      read: async () => [{
        types: ['text/plain', 'image/png'],
        getType: async (t) => new Blob(['png-bytes'], { type: t }),
      }],
    };
    const file = await fotoDaAreaTransferencia(clipboard);
    expect(file.type).toBe('image/png');
    expect(file.name).toBe('comprovante-colado.png');
    expect(file.size).toBeGreaterThan(0);
  });

  it('sem foto copiada, explica o passo no WhatsApp', async () => {
    const clipboard = { read: async () => [{ types: ['text/plain'], getType: async () => new Blob(['x']) }] };
    await expect(fotoDaAreaTransferencia(clipboard)).rejects.toThrow(/Compartilhar/);
    await expect(fotoDaAreaTransferencia(null)).rejects.toThrow(/Adicionar por foto/);
    const negado = { read: async () => { throw new Error('denied'); } };
    await expect(fotoDaAreaTransferencia(negado)).rejects.toThrow(/Copie a foto no WhatsApp/);
  });

  it('menu + tem o botão de colar, fora de Configurações, sem mandar criar Atalho', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).not.toContain('btn-foto-colada');
    const fab = fs.readFileSync('src/js/ui/FAB.js', 'utf8');
    expect(fab).toContain('fab-colar-whatsapp');
    expect(fab).toContain('Colar do WhatsApp');
    expect(fab).toContain('abrirDespesaPorFotoColada');
    expect(settings).not.toContain('crie uma vez o Atalho');
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('clipboard.read()');
    expect(src).toContain('processarFotoComprovante(file, budget)');
  });
});

describe('JPEG e PDF no comprovante', () => {
  it('aceita JPEG colado e reconhece PDF', async () => {
    const { ehPDF } = await import('../src/features/importacao/fotoComprovante.js');
    const clipboard = { read: async () => [{ types: ['image/jpeg'], getType: async (t) => new Blob(['jpg'], { type: t }) }] };
    const file = await fotoDaAreaTransferencia(clipboard);
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('comprovante-colado.jpg');
    expect(ehPDF({ type: 'application/pdf', name: 'x' })).toBe(true);
    expect(ehPDF({ type: '', name: 'comprovante.PDF' })).toBe(true);
    expect(ehPDF(file)).toBe(false);
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('application/pdf');
    expect(src).toContain('image/jpeg');
    expect(src).toContain('pdfParaImagem');
    const fab = fs.readFileSync('src/js/ui/FAB.js', 'utf8');
    expect(fab).toContain('Adicionar foto/PDF');
  });
});

describe('prévia pergunta a categoria', () => {
  it('mostra categorias do tipo e devolve a escolhida', async () => {
    const { mostrarPreviaFoto } = await import('../src/features/importacao/fotoComprovante.js');
    let salvo = null;
    const overlay = mostrarPreviaFoto({
      dados: { descricao: 'Mercado', valor: 50, data: '2026-12-25', tipo: 'despesa' },
      categorias: [
        { id: 'c1', nome: 'Alimentação', tipo: 'despesa' },
        { id: 'c2', nome: 'Salário', tipo: 'receita' },
      ],
      onConfirmar: async (tx) => { salvo = tx; return { mensagem: 'ok' }; },
    });
    const sel = overlay.querySelector('#foto-categoria');
    expect(overlay.textContent).toContain('Categoria — qual é?');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['Sem categoria', 'Alimentação']);
    sel.value = 'c1';
    overlay.querySelector('#foto-confirmar').click();
    await new Promise((r) => setTimeout(r, 50));
    expect(salvo.categoriaId).toBe('c1');
    overlay.remove();
  });
});
