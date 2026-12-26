// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { parseComprovante, mostrarPreviaFoto, extrairItensNota, extrairLoja, descricaoValida, faixasImagem } from '../src/features/importacao/fotoComprovante.js';

const NFCE_LEROY = `LEROY MERLIN COMPANHIA BRASILEIRA DE BRICOLAGEM LT
AL EUVALDO LUZ, S/N
CNPJ:01438784006480 IE:144931080
Documento Auxiliar da Nota Fiscal
de Consumidor Eletronica
Detalhe da Venda
ITEM CODIGO DESCRICAO QTD. UN. VL.UNIT(R$) VL.TOTAL(R$)
001 03276000591696 Jogo Bits PH2 Dexter Pro
1,000 UN x 24,36 (4,99) 24,36
Desconto sobre item 001 -1,46
QTD. TOTAL DE ITENS 1
VALOR TOTAL R$ 24.36
DESCONTO R$ 1.46
VALOR A PAGAR R$ 22.90
FORMA DE PAGAMENTO VALOR PAGO
PIX 22.90
NFC-e n. 32019 Serie 304 Emissao 22/12/2026 20:44:43`;

const PIX = `Pix em andamento
Pix realizado!
25/12/2026 13:37
Daniele Carli Oliveira Guimaraes
Banco: 260 - NU PAGAMENTOS - IP
Valor
R$ 360,00
Data e horário da transação
sexta-feira, 25 de dezembro de 2026, 13:37:41`;

describe('despesa por foto de comprovante', () => {
  it('lê valor, data, descrição e tipo de comprovante Pix', () => {
    expect(parseComprovante(PIX)).toMatchObject({
      descricao: 'Daniele Carli Oliveira Guimaraes',
      valor: 360, data: '2026-12-25', tipo: 'despesa', itens: [],
    });
  });

  it('pix recebido vira receita; total de nota é o valor', () => {
    const r = parseComprovante('Pix recebido\nJoao Teste\nTotal R$ 1.234,56\n01/12/2026');
    expect(r.tipo).toBe('receita');
    expect(r.valor).toBe(1234.56);
    expect(r.data).toBe('2026-12-01');
  });

  it('nota fiscal: item com quantidade, loja limpa e valor a pagar (com desconto)', () => {
    const r = parseComprovante(NFCE_LEROY);
    expect(r.loja).toBe('Leroy Merlin');
    expect(extrairLoja(NFCE_LEROY)).toBe('Leroy Merlin');
    expect(r.itens).toEqual([{
      descricao: 'Jogo Bits PH2 Dexter Pro', quantidade: 1, unidade: 'UN',
      valorUnitario: 24.36, valorTotal: 24.36,
    }]);
    expect(r.descricao).toBe('1x Jogo Bits PH2 Dexter Pro — Leroy Merlin');
    expect(r.valor).toBe(22.9); // valor a pagar, não 24,36 do item
    expect(r.data).toBe('2026-12-22');
    expect(r.tipo).toBe('despesa');
  });

  it('nota com vários itens e quantidade fracionada', () => {
    const itens = extrairItensNota(`MERCADO TESTE LTDA
ITEM CODIGO DESCRICAO QTD UN VL.UNIT VL.TOTAL
001 7891234567890 Arroz Tipo 1 5kg
2,000 UN x 21,90 43,80
002 7891234567891 Banana Prata
0,500 KG x 8,00 4,00
003 Cafe Torrado 500g 3,000 UN x 15,00 45,00
QTD. TOTAL DE ITENS 3
VALOR A PAGAR R$ 92,80`);
    expect(itens.map((i) => [i.descricao, i.quantidade, i.unidade])).toEqual([
      ['Arroz Tipo 1 5kg', 2, 'UN'],
      ['Banana Prata', 0.5, 'KG'],
      ['Cafe Torrado 500g', 3, 'UN'],
    ]);
    const r = parseComprovante(`MERCADO TESTE LTDA
ITEM CODIGO DESCRICAO QTD UN VL.UNIT VL.TOTAL
001 7891234567890 Arroz Tipo 1 5kg
2,000 UN x 21,90 43,80
002 7891234567891 Banana Prata
0,500 KG x 8,00 4,00
VALOR A PAGAR R$ 47,80
Emissao 20/12/2026`);
    expect(r.descricao).toBe('2x Arroz Tipo 1 5kg; 0,5 kg Banana Prata — Mercado Teste');
    expect(r.valor).toBe(47.8);
  });

  it('prévia da nota mostra itens e loja', () => {
    const overlay = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(NFCE_LEROY), onConfirmar: async () => ({}) });
    expect(overlay.querySelector('#foto-itens').textContent).toContain('Leroy Merlin');
    expect(overlay.querySelector('#foto-itens').textContent).toContain('1x Jogo Bits PH2 Dexter Pro');
    expect(overlay.querySelector('#foto-descricao').value).toBe('1x Jogo Bits PH2 Dexter Pro — Leroy Merlin');
    expect(overlay.querySelector('#foto-valor').value).toBe('22,9');
    overlay.remove();
  });

  it('prévia editável só salva após confirmar; cancelar não salva', async () => {
    const onConfirmar = vi.fn(async () => ({ mensagem: 'Salvo' }));
    const overlay = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(PIX), onConfirmar });
    expect(overlay.textContent).toContain('nada é salvo até você confirmar');
    expect(overlay.querySelector('#foto-valor').value).toBe('360');
    overlay.querySelector('#foto-valor').value = '365,50';
    expect(onConfirmar).not.toHaveBeenCalled();
    overlay.querySelector('#foto-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    expect(onConfirmar.mock.calls[0][0]).toMatchObject({ valor: 365.5, tipo: 'despesa', data: '2026-12-25' });
    overlay.remove();

    const overlay2 = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(PIX), onConfirmar });
    overlay2.querySelector('#foto-cancelar').click();
    expect(document.getElementById('foto-comprovante-overlay')).toBeNull();
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });

  it('botão no menu + (fora de Configurações) e salvamento pelo fluxo com notificações', () => {
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).not.toContain('btn-foto-comprovante');
    const fab = fs.readFileSync('src/js/ui/FAB.js', 'utf8');
    expect(fab).toContain('fab-foto-pdf');
    expect(fab).toContain('Adicionar foto/PDF');
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('addTransactionWithNotifications');
    expect(src).not.toContain('firestore.rules');
  });

  it('comprovante Bradesco: descrição é quem recebeu, nunca "P bradesco"', () => {
    const r = parseComprovante(`P bradesco
Comprovante de transferência
Pix
25/12/2026 - 15:52:16
Valor: R$ 125,00
Dados de quem recebeu
Nome
Silvana Katia Ribeiro Carvalho
CPF/CNPJ
***.625.575-**
Instituição
BCO BRADESCO S.A.`);
    expect(r.descricao).toBe('Silvana Katia Ribeiro Carvalho');
    expect(r.valor).toBe(125);
    expect(r.data).toBe('2026-12-25');
    expect(r.tipo).toBe('despesa');
    const semNome = parseComprovante('P bradesco\nComprovante de transferência\nPix\nValor: R$ 125,00\n25/12/2026');
    expect(semNome.descricao).toBe('Transferência Pix');
  });

  it('comprovante C6 alto: descrição é quem recebeu, linha pontilhada não vira lixo', () => {
    const r = parseComprovante(`POE eeeeeeeaeaoaoaoaoaooooooooooooooooooo
C6 BANK
Pix em andamento
Pix realizado!
25/12/2026 13:39
R
MARIA TESTE SILVA
Banco: 237 - BCO TESTE S.A.
Agência: ****7
Conta: ******2-4
Código de autenticação
01MAQ146G8P4KEYC0RM6KQN8DR
ID da Transação
E31872495202612251638157720m4ePk
Valor
R$ 1.530,00
Data e horário da transação
sexta-feira, 25 de dezembro de 2026, 13:39:13
Conta de origem
JOAO PAGADOR TESTE
Banco: 336 - Banco C6 S.A.`);
    expect(r.descricao).toBe('Maria Teste Silva');
    expect(r.valor).toBe(1530);
    expect(r.data).toBe('2026-12-25');
    expect(r.tipo).toBe('despesa');
  });

  it('lixo de OCR sem nome confiável cai para Transferência Pix, nunca repete letra', () => {
    const r = parseComprovante('POE eeeeeeeaeaoaoaoaoaooooooooooooooooooo\nPix realizado!\nValor R$ 10,00\n25/12/2026');
    expect(r.descricao).toBe('Transferência Pix');
    expect(descricaoValida('POE eeeeeeeaeaoaoaoaoaooooooooooooooooooo')).toBe(false);
    expect(descricaoValida('Maria Teste Silva')).toBe(true);
    expect(descricaoValida('01MAQ146G8P4KEYC0RM6KQN8DR')).toBe(false);
  });

  it('imagem alta e estreita é lida em faixas com sobreposição', () => {
    const faixas = faixasImagem(363, 1280);
    expect(faixas.length).toBeGreaterThan(1);
    expect(faixas[0].y).toBe(0);
    expect(faixas[faixas.length - 1].y + faixas[faixas.length - 1].altura).toBe(1280);
    expect(faixasImagem(1200, 900)).toEqual([{ y: 0, altura: 900 }]);
  });

  it('prévia usa folha com tema claro/escuro, sem fundo escuro inline', () => {
    const overlay = mostrarPreviaFoto({ fotoUrl: '', dados: parseComprovante(PIX), onConfirmar: async () => ({}) });
    expect(overlay.className).toContain('servo-sheet-overlay');
    expect(overlay.querySelector('.servo-sheet')).not.toBeNull();
    expect(overlay.querySelector('#foto-cancelar').className).toContain('sheet-cancel');
    expect(overlay.querySelector('#foto-confirmar').className).toContain('sheet-save');
    expect(overlay.innerHTML).not.toContain('card-bg');
    overlay.remove();
    const css = fs.readFileSync('src/css/styles.css', 'utf8');
    expect(css).toContain('html[data-theme="light"] .servo-sheet{background:linear-gradient(165deg,#ffffff,#eef5fe);color:#0a2144');
    expect(css).toContain('html[data-theme="light"] .servo-sheet .sheet-cancel{background:#fff;color:#0a3d91');
    expect(css).toContain('.servo-sheet .sheet-save{flex:2');
    const extrato = fs.readFileSync('src/features/importacao/extratoImport.js', 'utf8');
    expect(extrato).toContain('servo-sheet-overlay');
    expect(extrato).not.toContain('card-bg');
  });
});
