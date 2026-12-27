// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { mostrarPreviaFoto } from '../src/features/importacao/fotoComprovante.js';
import { gerarParcelasCartao, resumoValorParcelas } from '../src/features/busca-metas/buscaMetas.js';

const dados = { descricao: 'Loja Teste', valor: 900, data: '2026-12-25', tipo: 'despesa' };
const abrir = (onConfirmar) => mostrarPreviaFoto({ fotoUrl: '', dados, categorias: [], onConfirmar });
const escolher = (overlay, valor) => {
  const radio = overlay.querySelector(`input[name="foto-como-salvar"][value="${valor}"]`);
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('foto/PDF: como salvar (à vista, parcelada, recorrente)', () => {
  it('mostra as três opções, à vista marcada e painéis escondidos', () => {
    const overlay = abrir(async () => ({}));
    expect(overlay.textContent).toContain('Como salvar?');
    expect(overlay.querySelector('input[name="foto-como-salvar"]:checked').value).toBe('avista');
    expect(overlay.querySelector('#foto-parcelada').hidden).toBe(true);
    expect(overlay.querySelector('#foto-recorrente').hidden).toBe(true);
    overlay.remove();
  });

  it('parcelada: prévia ao vivo e payload com vezes/tipo de valor, sem perder dados', async () => {
    const onConfirmar = vi.fn(async () => ({ mensagem: 'ok' }));
    const overlay = abrir(onConfirmar);
    escolher(overlay, 'parcelada');
    expect(overlay.querySelector('#foto-parcelada').hidden).toBe(false);
    overlay.querySelector('#foto-parcelas').value = '3';
    overlay.querySelector('#foto-parcelas').dispatchEvent(new Event('input', { bubbles: true }));
    const info = overlay.querySelector('#foto-parcelada-info').textContent;
    expect(info).toContain('3x de R$ 300,00');
    expect(info).toContain('total R$ 900,00');
    expect(info).toContain('25/12/2026');
    expect(info).toContain('25/02/2027');
    expect(overlay.querySelector('#foto-descricao').value).toBe('Loja Teste');
    overlay.querySelector('#foto-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(onConfirmar.mock.calls[0][0]).toMatchObject({
      descricao: 'Loja Teste', valor: 900, comoSalvar: 'parcelada', parcelas: 3, tipoValorParcelas: 'total',
    });
    overlay.remove();
  });

  it('recorrente: interruptor ligado, sem quantidade, efetivar e payload', async () => {
    const onConfirmar = vi.fn(async () => ({ mensagem: 'ok' }));
    const overlay = abrir(onConfirmar);
    escolher(overlay, 'recorrente');
    expect(overlay.querySelector('#foto-recorrente').hidden).toBe(false);
    expect(overlay.querySelector('#foto-recorrente-ativa').checked).toBe(true);
    expect(overlay.querySelector('#foto-recorrente-meses')).toBeNull();
    expect(overlay.querySelector('#foto-recorrente-info').textContent).toContain('sem data para acabar');
    overlay.querySelector('#foto-confirmar').click();
    overlay.querySelector('#foto-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(onConfirmar.mock.calls[0][0]).toMatchObject({
      comoSalvar: 'recorrente', recorrenteMeses: null, efetivarMesAtual: true,
    });
    overlay.remove();
  });

  it('à vista continua lançamento único', async () => {
    const onConfirmar = vi.fn(async () => ({ mensagem: 'ok' }));
    const overlay = abrir(onConfirmar);
    overlay.querySelector('#foto-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(onConfirmar.mock.calls[0][0]).toMatchObject({ comoSalvar: 'avista', parcelas: 1 });
    overlay.remove();
  });

  it('cálculo: valor de cada parcela vira total e uma parcela por mês', () => {
    const resumo = resumoValorParcelas(300, 3, 'parcela');
    expect(resumo.valorTotal).toBe(900);
    const parcelas = gerarParcelasCartao({ descricao: 'Loja', valor: resumo.valorTotal, data: '2026-12-25', categoriaId: 'c1' }, 3);
    expect(parcelas.map((p) => p.data)).toEqual(['2026-12-25', '2027-01-25', '2027-02-25']);
    expect(parcelas.every((p) => p.categoriaId === 'c1' && p.valor === 300)).toBe(true);
  });

  it('salvamento reutiliza parcelas e recorrente existentes, com toast específico', () => {
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('gerarParcelasCartao');
    expect(src).toContain("import('@features/recorrentes/service.js')");
    expect(src).toContain('parcelada em ${tx.parcelas}x salva com sucesso');
    expect(src).toContain('recorrente salva com sucesso');
  });
});
